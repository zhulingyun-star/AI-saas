package com.shangzhen.workbench.reference;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.asset.AssetFacade;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import com.shangzhen.workbench.generation.task.TaskService;
import com.shangzhen.workbench.generation.task.TaskType;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.io.IOException;
import java.util.*;

/** 参考片解析：版本化的解析记录 + 异步任务（REFERENCE_ANALYZE）。 */
@Service
public class ReferenceAnalysisService {
    static final long MAX_BYTES=100L*1024*1024;
    private final JdbcTemplate db; private final ObjectMapper json; private final TaskService tasks; private final AssetFacade assets; private final ReferenceDownloader downloader;
    public ReferenceAnalysisService(JdbcTemplate db,ObjectMapper json,TaskService tasks,AssetFacade assets,ReferenceDownloader downloader){
        this.db=db;this.json=json;this.tasks=tasks;this.assets=assets;this.downloader=downloader;
    }

    private void requireVideo(String client,String asset){
        var f=assets.find(client,asset).orElseThrow(()->ApiException.notFound("参考视频不存在"));
        if(f.mime()==null||!f.mime().startsWith("video/")) throw ApiException.validation("请选择视频素材作为参考片");
    }
    private record Latest(String id,int version,String status,String taskId) {}
    private Optional<Latest> latest(String client,String asset){
        return db.query("SELECT id,version,status,task_id FROM reference_analyses WHERE client_id=? AND asset_id=? ORDER BY version DESC LIMIT 1",(r,n)->new Latest(r.getString(1),r.getInt(2),r.getString(3),r.getString(4)),client,asset).stream().findFirst();
    }

    /** 幂等：已有 READY 且未 force，或正在解析，直接返回现有；否则新建版本并入队。 */
    public Map<String,Object> analyze(String client,String asset,boolean force){
        requireVideo(client,asset);
        var cur=latest(client,asset);
        if(cur.isPresent()){
            var l=cur.get();
            boolean active=l.status().equals("QUEUED")||l.status().equals("RUNNING");
            if(active||(l.status().equals("READY")&&!force)) return Map.of("taskId",Objects.toString(l.taskId(),""),"analysisId",l.id());
        }
        String id=Store.id();int version=cur.map(l->l.version()+1).orElse(1);var now=Store.now();
        db.update("INSERT INTO reference_analyses(id,client_id,asset_id,version,status,created_at,updated_at) VALUES(?,?,?,?,'QUEUED',?,?)",id,client,asset,version,now,now);
        String taskId=tasks.enqueue(client,TaskType.REFERENCE_ANALYZE,null,Map.of("analysisId",id,"assetId",asset,"force",force));
        db.update("UPDATE reference_analyses SET task_id=? WHERE id=?",taskId,id);
        return Map.of("taskId",taskId,"analysisId",id);
    }

    public Map<String,Object> latestView(String client,String asset){
        assets.find(client,asset).orElseThrow(()->ApiException.notFound("参考视频不存在"));
        return db.query("SELECT * FROM reference_analyses WHERE client_id=? AND asset_id=? ORDER BY version DESC LIMIT 1",(r,n)->{
            var m=new LinkedHashMap<String,Object>();
            m.put("id",r.getString("id"));m.put("assetId",r.getString("asset_id"));m.put("version",r.getInt("version"));m.put("status",r.getString("status"));
            m.put("structure",parse(r.getString("structure_json")));m.put("style",parse(r.getString("style_json")));m.put("error",r.getString("error"));
            m.put("createdAt",Iso.time(r.getTimestamp("created_at")));
            return (Map<String,Object>)m;
        },client,asset).stream().findFirst().orElseThrow(()->ApiException.notFound("尚无解析结果"));
    }
    private Object parse(String s){if(s==null) return null;try{return json.readValue(s,new TypeReference<Map<String,Object>>(){});}catch(Exception e){return null;}}

    /** 链接导入：下载 → 入资产库（参考片，生产资料/全部素材）→ 自动触发解析。 */
    public Map<String,Object> importByUrl(String client,String user,String url,String name){
        if(url==null||url.isBlank()||url.length()>2000) throw ApiException.validation("请提供有效链接");
        String id;
        try{
            var dl=downloader.fetch(url);
            try(var in=dl.in()){
                id=assets.store(client,user,name==null||name.isBlank()?dl.name():name,"REFERENCE",dl.mime(),in,MAX_BYTES);
            }
        }catch(IllegalArgumentException e){throw ApiException.validation(e.getMessage());}
        catch(IOException e){throw new ApiException(HttpStatus.BAD_GATEWAY,"UPSTREAM_FAILED","参考片下载失败");}
        var out=new LinkedHashMap<>(assets.view(client,id));
        out.put("analysis",analyze(client,id,false));
        return out;
    }

    // ---- 供任务处理器使用 ----
    Optional<Map<String,Object>> row(String analysisId){
        return db.queryForList("SELECT client_id,asset_id,status FROM reference_analyses WHERE id=?",analysisId).stream().findFirst();
    }
    void mark(String id,String status,Map<String,Object> structure,Map<String,Object> style,String error,String analyzer){
        try{
            db.update("UPDATE reference_analyses SET status=?,structure_json=?,style_json=?,error=?,analyzer=?,updated_at=? WHERE id=?",status,
                structure==null?null:json.writeValueAsString(structure),style==null?null:json.writeValueAsString(style),error==null?null:error.substring(0,Math.min(500,error.length())),analyzer,Store.now(),id);
        }catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException(e);}
    }
}
