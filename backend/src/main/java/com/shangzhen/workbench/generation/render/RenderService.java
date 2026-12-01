package com.shangzhen.workbench.generation.render;

import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import com.shangzhen.workbench.generation.task.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.util.*;

/** render job 的创建与读取。jobs 行是出片结果的展示层，队列与重试由 async_tasks(RENDER) 负责。 */
@Service
public class RenderService implements RenderFacade {
    public static final String PROVIDER="RENDER", PENDING="PENDING", RENDERING="RENDERING", REVIEW="REVIEW", FAILED="FAILED", CANCELED="CANCELED";
    private final JdbcTemplate db; private final TaskService tasks;
    public RenderService(JdbcTemplate db,TaskService tasks){this.db=db;this.tasks=tasks;}

    @Override public Map<String,Object> submit(RenderRequest r){
        if(r.clientId()==null||r.clientId().isBlank()) throw ApiException.validation("缺少品牌方");
        if(r.prompt()==null||r.prompt().isBlank()||r.prompt().length()>5000) throw ApiException.validation("视频提示词须为1至5000字");
        if(r.durationSec()<4||r.durationSec()>30) throw ApiException.validation("视频生成支持4至30秒");
        if(r.referenceAssetIds()==null||r.referenceAssetIds().isEmpty()) throw ApiException.validation("需要至少1张商品参考图");
        String ratio=r.ratio()==null?"9:16":r.ratio();
        if(!Set.of("9:16","16:9").contains(ratio)) throw ApiException.validation("视频画幅无效");
        String jobId=Store.id(); var now=Store.now();
        var payload=new LinkedHashMap<String,Object>();
        payload.put("jobId",jobId);payload.put("prompt",r.prompt());payload.put("durationSec",r.durationSec());payload.put("ratio",ratio);
        payload.put("resolution",r.resolution());payload.put("referenceAssetIds",r.referenceAssetIds());payload.put("subtitles",r.subtitles());
        db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at,created_by,creation_id,storyboard_id,version_no,cost_estimate_id,attempts,product_id) VALUES(?,?,NULL,?,?,?,0,?,?,NULL,0,?,?,?,?,?,?,?,0,?)",
            jobId,r.clientId(),r.name()==null||r.name().isBlank()?"成片":r.name(),PROVIDER,PENDING,"{}","等待出片",now,now,r.createdBy(),r.creationId(),r.storyboardId(),r.versionNo(),r.costEstimateId(),r.productId());
        String taskId=tasks.enqueue(r.clientId(),TaskType.RENDER,r.creationId(),payload);
        db.update("UPDATE jobs SET task_id=? WHERE id=?",taskId,jobId);
        return Map.of("jobId",jobId,"taskId",taskId);
    }

    @Override public Map<String,Object> get(String client,String id){
        var rows=db.queryForList("SELECT * FROM jobs WHERE client_id=? AND id=? AND provider=?",client,id,PROVIDER);
        if(rows.isEmpty()) throw ApiException.notFound("出片任务不存在");
        reconcile(rows.get(0));
        return view(db.queryForList("SELECT * FROM jobs WHERE id=?",id).get(0));
    }
    @Override public List<Map<String,Object>> listByCreation(String client,String creationId){
        var ids=db.queryForList("SELECT id FROM jobs WHERE client_id=? AND creation_id=? AND provider=? ORDER BY created_at, id",String.class,client,creationId,PROVIDER);
        var out=new ArrayList<Map<String,Object>>(); for(String id:ids) out.add(get(client,id)); return out;
    }

    /** 任务重试耗尽/被取消（含经 /tasks 接口取消或重试）时同步 job 行；成功由处理器写入。 */
    void reconcile(Map<String,Object> job){
        Object taskId=job.get("task_id"); String status=String.valueOf(job.get("status"));
        if(taskId==null||REVIEW.equals(status)) return;
        var t=tasks.find(taskId.toString()).orElse(null); if(t==null) return;
        var now=Store.now();
        if(TaskType.CANCELED.equals(t.status())&&!CANCELED.equals(status))
            db.update("UPDATE jobs SET status=?,message=?,updated_at=? WHERE id=?",CANCELED,"已取消",now,job.get("id"));
        else if(TaskType.FAILED.equals(t.status())&&!FAILED.equals(status))
            db.update("UPDATE jobs SET status=?,error_code=?,message=?,attempts=?,updated_at=? WHERE id=?",FAILED,t.errorCode(),Objects.toString(t.errorMessage(),"出片失败"),t.attempts(),now,job.get("id"));
        else if(TaskType.QUEUED.equals(t.status())&&(FAILED.equals(status)||CANCELED.equals(status)))
            db.update("UPDATE jobs SET status=?,error_code=NULL,message=?,updated_at=? WHERE id=?",PENDING,"等待出片",now,job.get("id"));
    }

    static Map<String,Object> view(Map<String,Object> j){
        var m=new LinkedHashMap<String,Object>();
        m.put("id",j.get("id"));m.put("creationId",j.get("creation_id"));m.put("storyboardId",j.get("storyboard_id"));m.put("productId",j.get("product_id"));
        m.put("versionNo",j.get("version_no"));m.put("costEstimateId",j.get("cost_estimate_id"));m.put("name",j.get("name"));
        m.put("status",j.get("status"));m.put("progress",j.get("progress"));m.put("message",j.get("message"));
        m.put("error",j.get("error_code")==null?null:Map.of("code",j.get("error_code"),"message",Objects.toString(j.get("message"),"")));
        m.put("attempts",j.get("attempts"));m.put("taskId",j.get("task_id"));m.put("assetId",j.get("asset_id"));
        m.put("hasOutput",j.get("output_name")!=null);m.put("outputName",j.get("output_name"));
        m.put("createdAt",Iso.time((java.sql.Timestamp)j.get("created_at")));
        m.put("updatedAt",Iso.time((java.sql.Timestamp)j.get("updated_at")));
        return m;
    }
}
