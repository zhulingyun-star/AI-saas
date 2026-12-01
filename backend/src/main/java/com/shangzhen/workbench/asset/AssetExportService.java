package com.shangzhen.workbench.asset;

import com.fasterxml.jackson.core.type.TypeReference;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 导出：单个直下并记录；批量 zip 在 asset 内自带批次表异步执行（batchId 即 taskId）。 */
@Service
public class AssetExportService {
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(AssetExportService.class);
    private final AssetService assets; private final Map<String,AssetExporter> exporters=new HashMap<>();
    private final ExecutorService executor=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"asset-export");t.setDaemon(true);return t;});
    public AssetExportService(AssetService assets,List<AssetExporter> list){this.assets=assets;for(AssetExporter e:list) exporters.put(e.format(),e);}
    @PostConstruct void recover(){assets.db().update("UPDATE asset_export_batches SET status='FAILED',updated_at=? WHERE status IN('QUEUED','RUNNING')",Store.now());}
    @PreDestroy void close(){executor.shutdownNow();}

    private AssetExporter exporter(String format){
        String f=format==null||format.isBlank()?"FILE":format;
        AssetExporter e=exporters.get(f);
        if(e==null) throw ApiException.validation("format 取值无效");
        return e;
    }

    /** 单个导出：返回文件流，同时记录导出状态与时间。 */
    public ResponseEntity<Resource> exportOne(String client,String user,String id,String format) throws IOException {
        AssetExporter ex=exporter(format);
        var row=assets.row(client,id);
        Path p=assets.resolve(row.storageName());
        if(!"JIANYING".equals(ex.format())&&!Files.isRegularFile(p)) throw ApiException.notFound("素材文件不存在");
        var result=ex.export(List.of(new AssetExporter.Source(row.id(),row.name(),row.mime(),p)),false,assets.root());
        assets.markExported(client,user,row,ex.format(),null,Store.now());
        return download(result.file(),result.filename(),result.mime());
    }

    /** 批量导出：校验后创建批次并异步执行；JIANYING 立即 501。 */
    public Map<String,Object> startBatch(String client,String user,List<String> ids,String format){
        AssetExporter ex=exporter(format);
        if(ex.format().equals("JIANYING")) throw ApiException.reserved("剪映工程导出暂未开放");
        if(ids==null||ids.isEmpty()||ids.size()>200) throw ApiException.validation("ids 数量需为 1–200");
        String batch=Store.id();var now=Store.now();
        assets.db().update("INSERT INTO asset_export_batches(id,client_id,format,status,progress,ids_json,created_by,created_at,updated_at) VALUES(?,?,?,'QUEUED',0,?,?,?,?)",
            batch,client,ex.format(),write(new ArrayList<>(new LinkedHashSet<>(ids))),user,now,now);
        executor.submit(()->{try{runBatch(batch);}catch(Exception e){log.warn("素材导出批次 "+batch+" 失败",e);fail(batch);}});
        return Map.of("taskId",batch);
    }

    /** 执行批次（public 供测试同步调用）。部分失败记入 failed，至少一个成功即 SUCCEEDED。 */
    public void runBatch(String batch) throws IOException {
        var db=assets.db();
        var b=db.queryForMap("SELECT client_id,format,ids_json,created_by FROM asset_export_batches WHERE id=?",batch);
        if(db.update("UPDATE asset_export_batches SET status='RUNNING',updated_at=? WHERE id=? AND status='QUEUED'",Store.now(),batch)==0) return;
        String client=(String)b.get("client_id"),user=(String)b.get("created_by");
        List<String> ids=read((String)b.get("ids_json"));
        var sources=new ArrayList<AssetExporter.Source>();var okRows=new ArrayList<AssetService.Row>();var failed=new ArrayList<Map<String,Object>>();
        int done=0;
        for(String id:ids){
            try{
                var row=assets.row(client,id);Path p=assets.resolve(row.storageName());
                if(!Files.isRegularFile(p)){failed.add(Map.of("id",id,"code","FILE_MISSING"));}
                else{sources.add(new AssetExporter.Source(row.id(),row.name(),row.mime(),p));okRows.add(row);}
            }catch(ApiException e){failed.add(Map.of("id",id,"code",e.code()));}
            db.update("UPDATE asset_export_batches SET progress=?,updated_at=? WHERE id=?",(++done)*80/ids.size(),Store.now(),batch);
        }
        if(sources.isEmpty()){db.update("UPDATE asset_export_batches SET status='FAILED',progress=100,failed_json=?,updated_at=? WHERE id=?",write(failed),Store.now(),batch);return;}
        try{
            var ex=exporter((String)b.get("format"));
            var result=ex.export(sources,true,assets.root());
            String zipName="export-"+batch+".zip";
            Files.move(result.file(),assets.resolve(zipName),StandardCopyOption.REPLACE_EXISTING);
            var at=Store.now();
            for(var r:okRows) assets.markExported(client,user,r,ex.format(),batch,at);
            db.update("UPDATE asset_export_batches SET status='SUCCEEDED',progress=100,zip_name=?,failed_json=?,updated_at=? WHERE id=?",zipName,write(failed),Store.now(),batch);
        }catch(Exception e){log.warn("素材导出批次 "+batch+" 失败",e);fail(batch);}
    }
    private void fail(String batch){assets.db().update("UPDATE asset_export_batches SET status='FAILED',updated_at=? WHERE id=? AND status<>'SUCCEEDED'",Store.now(),batch);}

    public Map<String,Object> batchStatus(String client,String batch){
        var rows=assets.db().queryForList("SELECT status,progress,failed_json,zip_name FROM asset_export_batches WHERE id=? AND client_id=?",batch,client);
        if(rows.isEmpty()) throw ApiException.notFound("导出任务不存在");
        var r=rows.get(0);var m=new LinkedHashMap<String,Object>();
        m.put("status",r.get("status"));m.put("progress",r.get("progress"));
        m.put("downloadUrl",r.get("zip_name")==null?null:"/api/clients/"+client+"/assets/export/"+batch+"/download");
        m.put("failed",r.get("failed_json")==null?List.of():readFailed((String)r.get("failed_json")));
        return m;
    }
    public ResponseEntity<Resource> batchFile(String client,String batch) throws IOException {
        var rows=assets.db().queryForList("SELECT zip_name FROM asset_export_batches WHERE id=? AND client_id=? AND status='SUCCEEDED'",batch,client);
        if(rows.isEmpty()||rows.get(0).get("zip_name")==null) throw ApiException.notFound("导出文件尚未生成");
        Path p=assets.resolve((String)rows.get(0).get("zip_name"));
        if(!Files.isRegularFile(p)) throw ApiException.notFound("导出文件已过期");
        return download(p,"assets.zip","application/zip");
    }

    static ResponseEntity<Resource> download(Path p,String name,String mime) throws IOException {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(mime)).contentLength(Files.size(p))
            .header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(name,java.nio.charset.StandardCharsets.UTF_8).build().toString())
            .header(HttpHeaders.CACHE_CONTROL,"private, no-store").body(new FileSystemResource(p));
    }
    private String write(Object o){try{return assets.json().writeValueAsString(o);}catch(Exception e){throw new IllegalStateException(e);}}
    private List<String> read(String s){try{return assets.json().readValue(s,new TypeReference<List<String>>(){});}catch(Exception e){throw new IllegalStateException(e);}}
    private List<Map<String,Object>> readFailed(String s){try{return assets.json().readValue(s,new TypeReference<List<Map<String,Object>>>(){});}catch(Exception e){return List.of();}}
}
