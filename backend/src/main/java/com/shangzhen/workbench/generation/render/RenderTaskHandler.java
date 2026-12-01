package com.shangzhen.workbench.generation.render;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.generation.ai.CostEstimator;
import com.shangzhen.workbench.generation.ai.ModelGateway;
import com.shangzhen.workbench.generation.task.*;
import com.shangzhen.workbench.generation.video.VideoProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/**
 * RENDER 任务处理器：提交供应商 → 轮询 → 下载成片 → 登记为素材 → job 进入 REVIEW。
 * 供应商任务编号一经保存就不再重复提交：重试只会继续查询；供应商报告失败后清除编号，手动重试才会重新提交。
 * 轮询在处理器内阻塞执行（间隔 app.video.poll-delay），期间检查取消。
 */
@Component
public class RenderTaskHandler implements TaskHandler {
    private static final Logger log=LoggerFactory.getLogger(RenderTaskHandler.class);
    private static final Set<String> WAITING=Set.of("queued","pending","in_progress","processing","running");
    private static final Set<String> VENDOR_FAILED=Set.of("failed","cancelled","canceled");
    private final JdbcTemplate db; private final ObjectMapper json; private final ModelGateway gateway; private final VideoProvider video;
    private final ReferenceImageResolver resolver; private final Path root; private final long pollMillis, maxWaitMillis;

    public RenderTaskHandler(JdbcTemplate db,ObjectMapper json,ModelGateway gateway,VideoProvider video,ReferenceImageResolver resolver,
            @Value("${app.storage}") String root,@Value("${app.video.poll-delay:10000}") long pollMillis,@Value("${app.render.max-wait-ms:1800000}") long maxWaitMillis){
        this.db=db;this.json=json;this.gateway=gateway;this.video=video;this.resolver=resolver;
        this.root=Path.of(root).toAbsolutePath().normalize();this.pollMillis=pollMillis;this.maxWaitMillis=maxWaitMillis;
    }
    @Override public String type(){return TaskType.RENDER;}

    @Override public Map<String,Object> run(TaskContext ctx) throws Exception {
        var p=ctx.payload(); String jobId=String.valueOf(p.get("jobId")); var t=ctx.task();
        var rows=db.queryForList("SELECT external_task_id,status FROM jobs WHERE id=? AND client_id=?",jobId,t.clientId());
        if(rows.isEmpty()) throw new TaskFatalException("JOB_NOT_FOUND","出片记录不存在");
        try{
            if(ctx.canceled()) return Map.of("canceled",true);
            update(jobId,RenderService.RENDERING,null,5,"准备出片",true);
            String external=(String)rows.get(0).get("external_task_id");
            if(external==null||external.isBlank()){
                external=submit(ctx,jobId,p);
                update(jobId,RenderService.RENDERING,null,10,"供应商已受理任务，等待生成；不会重复提交",false);
                ctx.progress(10,"供应商已受理");
            }
            return poll(ctx,jobId,external,p);
        }catch(TaskFatalException e){
            failJob(jobId,e.code(),e.getMessage()); throw e;
        }catch(Exception e){
            log.warn("出片任务 {} 出错: {}",t.id(),e.getClass().getSimpleName());
            if(t.attempts()>=t.maxAttempts()) failJob(jobId,"RENDER_FAILED","出片多次失败："+e.getClass().getSimpleName());
            else update(jobId,RenderService.RENDERING,null,null,"暂时无法查询供应商任务状态，将自动重试；不会重复提交",false);
            throw e;
        }
    }

    private String submit(TaskContext ctx,String jobId,Map<String,Object> p) throws Exception {
        var t=ctx.task(); int seconds=((Number)p.get("durationSec")).intValue();
        String resolution=p.get("resolution") instanceof String s&&!s.isBlank()?s:video.defaultResolution();
        List<String> refs;
        try{
            @SuppressWarnings("unchecked") List<String> ids=(List<String>)p.get("referenceAssetIds");
            refs=resolver.resolve(t.clientId(),ids,video.acceptsInlineImages());
        }catch(ApiException|java.io.IOException e){
            throw new TaskFatalException("REFERENCE_INVALID","商品参考图准备失败；未向视频供应商提交："+e.getMessage());
        }catch(IllegalStateException e){
            throw new TaskFatalException("REFERENCE_INVALID","商品参考图发布失败；请核对OSS配置，未向视频供应商提交");
        }
        var req=new VideoProvider.Request(String.valueOf(p.get("prompt")),seconds,refs,resolution,String.valueOf(p.get("ratio")));
        var meta=new ModelGateway.Meta(t.clientId(),t.creationId(),t.id(),video.model(),"RENDER",CostEstimator.VIDEO,BigDecimal.valueOf(seconds));
        String external;
        try{
            external=gateway.invoke(meta,()->video.submit(req));
        }catch(ResponseStatusException e){
            if(e.getStatusCode().is4xxClientError()) throw new TaskFatalException("RENDER_REJECTED",Objects.toString(e.getReason(),"出片参数不对")+"；未向视频供应商提交");
            throw uncertain();
        }catch(RestClientResponseException e){
            if(e.getResponseBodyAsString().contains("model_not_found")) throw new TaskFatalException("RENDER_REJECTED","视频接口现在没有可用的「"+video.model()+"」模型，没有生成视频");
            if(e.getStatusCode().is4xxClientError()) throw new TaskFatalException("RENDER_REJECTED","供应商明确拒绝了请求（HTTP "+e.getStatusCode().value()+"）；未生成视频");
            throw uncertain();
        }catch(Exception e){
            throw uncertain();
        }
        db.update("UPDATE jobs SET external_task_id=? WHERE id=?",external,jobId);
        return external;
    }
    private static TaskFatalException uncertain(){return new TaskFatalException("RENDER_SUBMIT_UNCERTAIN","供应商提交结果不确定；请先核对供应商控制台，再决定是否手动重试，系统不会自动重复提交");}

    private Map<String,Object> poll(TaskContext ctx,String jobId,String external,Map<String,Object> p) throws Exception {
        long deadline=System.currentTimeMillis()+maxWaitMillis;
        while(true){
            if(ctx.canceled()){update(jobId,RenderService.CANCELED,null,null,"已取消",false);return Map.of("canceled",true);}
            var st=video.status(external);
            String s=st.status()==null?"":st.status();
            if(s.equals("completed")) return finish(ctx,jobId,external,p);
            if(VENDOR_FAILED.contains(s)){
                db.update("UPDATE jobs SET external_task_id=NULL WHERE id=?",jobId);
                throw new TaskFatalException("RENDER_PROVIDER_FAILED","视频生成失败；请检查供应商任务详情。系统未降级为纯文字生成");
            }
            int pct=Math.min(95,Math.max(10,st.progress()));
            update(jobId,RenderService.RENDERING,null,pct,WAITING.contains(s)?"视频正在生成（供应商任务已保存）":"供应商返回未知状态，继续等待；不会重新提交",false);
            ctx.progress(pct,"视频正在生成");
            if(System.currentTimeMillis()>deadline) throw new TaskFatalException("RENDER_TIMEOUT","等待供应商生成超时；供应商任务已保存，可稍后手动重试以继续查询");
            Thread.sleep(pollMillis);
        }
    }

    private Map<String,Object> finish(TaskContext ctx,String jobId,String external,Map<String,Object> p) throws Exception {
        var t=ctx.task();
        byte[] bytes=video.download(external);
        String out=jobId+".mp4";
        Files.createDirectories(root);
        Files.write(root.resolve(out),bytes,StandardOpenOption.CREATE,StandardOpenOption.TRUNCATE_EXISTING);
        if(p.get("subtitles") instanceof String srt&&!srt.isBlank()) Files.writeString(root.resolve(jobId+".srt"),srt,StandardCharsets.UTF_8);
        var job=db.queryForList("SELECT name,creation_id,product_id FROM jobs WHERE id=?",jobId).get(0);
        String assetId=Store.id();
        var meta=new LinkedHashMap<String,Object>();
        meta.put("library","PLATFORM");meta.put("section","OUTPUT");meta.put("jobId",jobId);meta.put("creationId",job.get("creation_id"));meta.put("productId",job.get("product_id"));
        db.update("INSERT INTO assets(id,client_id,name,kind,sku,tags,mime,size_bytes,storage_name,metadata,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            assetId,t.clientId(),job.get("name"),"VIDEO","","","video/mp4",bytes.length,out,json.writeValueAsString(meta),Store.now());
        db.update("UPDATE jobs SET status=?,progress=100,message=?,output_name=?,asset_id=?,error_code=NULL,updated_at=? WHERE id=?",
            RenderService.REVIEW,"视频已生成，请人工审片",out,assetId,Store.now(),jobId);
        return Map.of("jobId",jobId,"assetId",assetId,"outputName",out);
    }

    private void failJob(String jobId,String code,String message){
        db.update("UPDATE jobs SET status=?,error_code=?,message=?,updated_at=? WHERE id=?",RenderService.FAILED,code,message,Store.now(),jobId);
    }
    private void update(String jobId,String status,String errorCode,Integer progress,String message,boolean clearError){
        if(progress==null) db.update("UPDATE jobs SET status=?,message=?,updated_at=?"+(clearError?",error_code=NULL":"")+" WHERE id=?",status,message,Store.now(),jobId);
        else db.update("UPDATE jobs SET status=?,progress=?,message=?,updated_at=?"+(clearError?",error_code=NULL":"")+" WHERE id=?",status,progress,message,Store.now(),jobId);
    }
}
