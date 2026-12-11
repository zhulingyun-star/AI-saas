package com.shangzhen.workbench;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

/** 资产库（成片）和投放数据：列表、详情、成片命名、手填 / 改 / 删投放记录、CSV 表格导入、单条成片的投放表现。说明见 backend/API.md「资产库与投放数据」「投流数据回流（V14）」。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class VideoLibraryController {
    @org.springframework.beans.factory.annotation.Autowired MediaService media;
    private final Store s;private final VideoLibraryService library;private final PerformanceService perf;private final NamingService naming;private final AnalyticsService analytics;
    public VideoLibraryController(Store s,VideoLibraryService library,PerformanceService perf,NamingService naming,AnalyticsService analytics){this.s=s;this.library=library;this.perf=perf;this.naming=naming;this.analytics=analytics;}
    public record PerfInput(@NotBlank @Size(max=10) String dateFrom,@Size(max=10) String dateTo,Long impressions,Long clicks,Double retain3s,Double finishRate,
        Long productClicks,Long orders,Double gpm,Double roi,Double negativeRate,@Size(max=300) String note,@Min(0) Integer revision,
        Double cost,Double gmv,Double refundGmv,Long refundOrders,Double refundRate1h,Double coupon) {
        PerformanceService.Values values(){return new PerformanceService.Values(dateFrom,dateTo,impressions,clicks,retain3s,finishRate,productClicks,orders,gpm,roi,negativeRate,note,cost,gmv,refundGmv,refundOrders,refundRate1h,coupon);}
    }
    public record ImportBody(@Size(max=200) String fileName,@NotNull @Size(max=PerformanceService.MAX_TEXT) String text,@Size(max=20) Map<@Size(max=20) String,Integer> mapping,
        @Size(max=PerformanceService.MAX_ROWS) Map<@Size(max=10) String,@Size(max=36) String> assign,boolean confirmed,
        @Size(max=36) String accountId,@Size(max=10) String rangeFrom,@Size(max=10) String rangeTo) {
        PerformanceService.ImportInput input(){return new PerformanceService.ImportInput(fileName,text,mapping,assign,accountId,rangeFrom,rangeTo);}
    }
    public record NamingInput(@Size(max=20) String productShort,@Size(max=10) String form,Integer version,@Min(0) int revision) {}

    @GetMapping("/video-library") Map<String,Object> list(Principal u,@PathVariable String client){
        s.access(client,u.getName());Map<String,Object> out=library.library(client);
        // 资产库卡片要的导出状态（V21 job_export_states）和成片文件大小
        Map<String,String> states=new HashMap<>();Map<String,String> files=new HashMap<>();
        s.db.query("SELECT job_id,state FROM job_export_states WHERE client_id=?",rs->{states.put(rs.getString(1),rs.getString(2));},client);
        s.db.query("SELECT id,output_name FROM jobs WHERE client_id=? AND output_name IS NOT NULL",rs->{files.put(rs.getString(1),rs.getString(2));},client);
        // 资产库左栏「系列 / 商品」：商品档案里的品类（鞋子 / 上衣 / 裤子），按货号和商品主图 id 都能查到
        Map<String,String> catBySku=new HashMap<>(),catByAnchor=new HashMap<>();
        java.util.regex.Pattern cat=java.util.regex.Pattern.compile("\"category\"\\s*:\\s*\"([^\"]{1,20})\"");
        s.db.query("SELECT group_id,spec_json FROM product_profiles WHERE client_id=? AND spec_json IS NOT NULL",rs->{
            var m=cat.matcher(Objects.toString(rs.getString(2),""));String g=rs.getString(1);
            if(m.find()&&g!=null&&g.startsWith("sku:")) catBySku.put(g.substring(4),m.group(1));},client);
        s.db.query("SELECT id,sku FROM assets WHERE client_id=? AND kind='PRODUCT'",rs->{String c=catBySku.get(rs.getString(2));if(c!=null) catByAnchor.put(rs.getString(1),c);},client);
        out.put("productCategories",catBySku);
        for(Object o:(List<?>)out.get("videos")) if(o instanceof Map<?,?> raw){
            @SuppressWarnings("unchecked") Map<String,Object> v=(Map<String,Object>)raw;String id=String.valueOf(v.get("id"));
            if(v.get("product") instanceof Map<?,?> pr&&pr.get("anchorId")!=null) v.put("category",catByAnchor.get(String.valueOf(pr.get("anchorId"))));
            v.put("exportState",states.getOrDefault(id,"NONE"));
            long size=0;try{String f=files.get(id);if(f!=null) size=java.nio.file.Files.size(media.resolve(f));}catch(Exception ignored){}
            v.put("sizeBytes",size);
        }
        return out;
    }
    public record ExportMark(@NotNull @Size(max=200) List<@Size(max=36) String> jobIds,@Size(max=10) String state) {}
    /** 批量导出后把成片标成已导出（或归档）；state 只能是 EXPORTED / ARCHIVED / NONE */
    @PostMapping("/video-exports") Map<String,Object> markExported(Principal u,@PathVariable String client,@Valid @RequestBody ExportMark b){
        s.access(client,u.getName());
        String state=b.state()==null||b.state().isBlank()?"EXPORTED":b.state();
        if(!Set.of("EXPORTED","ARCHIVED","NONE").contains(state)) throw Store.bad("导出状态无效");
        int n=0;
        for(String id:b.jobIds()){
            if(s.db.queryForObject("SELECT COUNT(*) FROM jobs WHERE client_id=? AND id=?",Integer.class,client,id)==0) continue;
            s.db.update("DELETE FROM job_export_states WHERE job_id=?",id);
            if(!state.equals("NONE")) s.db.update("INSERT INTO job_export_states(job_id,client_id,state,updated_by,updated_at) VALUES(?,?,?,?,?)",id,client,state,u.getName(),Store.now());
            n++;
        }
        return Map.of("updated",n);
    }
    @GetMapping("/video-library/{job}") Map<String,Object> detail(Principal u,@PathVariable String client,@PathVariable String job){s.access(client,u.getName());return library.detail(client,job);}
    @PutMapping("/jobs/{job}/naming") Map<String,Object> naming(Principal u,@PathVariable String client,@PathVariable String job,@Valid @RequestBody NamingInput b){
        s.access(client,u.getName());
        naming.update(client,u.getName(),job,b.productShort(),b.form(),b.version(),b.revision());
        return library.detail(client,job);
    }
    @GetMapping("/jobs/{job}/campaign-stats") Map<String,Object> campaignStats(Principal u,@PathVariable String client,@PathVariable String job){
        s.access(client,u.getName());return analytics.jobStats(client,job);
    }
    @PostMapping("/jobs/{job}/performance") Map<String,Object> create(Principal u,@PathVariable String client,@PathVariable String job,@Valid @RequestBody PerfInput b){
        s.access(client,u.getName());return perf.create(client,u.getName(),job,b.values());
    }
    @PutMapping("/jobs/{job}/performance/{id}") Map<String,Object> update(Principal u,@PathVariable String client,@PathVariable String job,@PathVariable String id,@Valid @RequestBody PerfInput b){
        s.access(client,u.getName());
        if(b.revision()==null) throw Store.bad("缺少 revision");
        return perf.update(client,u.getName(),job,id,b.revision(),b.values());
    }
    @DeleteMapping("/jobs/{job}/performance/{id}") Map<String,Object> delete(Principal u,@PathVariable String client,@PathVariable String job,@PathVariable String id,@RequestParam int revision){
        s.access(client,u.getName());return perf.delete(client,u.getName(),job,id,revision);
    }
    @PostMapping("/performance-imports/preview") Map<String,Object> preview(Principal u,@PathVariable String client,@Valid @RequestBody ImportBody b){
        s.access(client,u.getName());return perf.preview(client,b.input());
    }
    @PostMapping("/performance-imports") Map<String,Object> importRows(Principal u,@PathVariable String client,@Valid @RequestBody ImportBody b){
        s.access(client,u.getName());
        if(!b.confirmed()) throw Store.bad("先看过预览再确认导入");
        return perf.importRows(client,u.getName(),b.input());
    }
    @GetMapping("/performance-imports") List<Map<String,Object>> imports(Principal u,@PathVariable String client){s.access(client,u.getName());return perf.imports(client);}
}
