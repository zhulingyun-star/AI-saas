package com.shangzhen.workbench.generation.task;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import java.time.LocalDateTime;
import java.util.*;

/** 异步任务的创建、领取、状态流转（乐观更新领取，H2 与 PostgreSQL 通用）。其他模块经此入队。 */
@Service
public class TaskService {
    public static final int DEFAULT_MAX_ATTEMPTS=3;
    private final JdbcTemplate db; private final ObjectMapper json;
    public TaskService(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}

    static final RowMapper<TaskRecord> MAP=(r,n)->new TaskRecord(r.getString("id"),r.getString("client_id"),r.getString("type"),r.getString("status"),
        r.getInt("progress"),r.getString("message"),r.getString("creation_id"),r.getInt("attempts"),r.getInt("max_attempts"),
        r.getTimestamp("next_run_at").toLocalDateTime(),r.getString("error_code"),r.getString("error_message"),r.getString("payload_json"),r.getString("result_json"),
        r.getTimestamp("created_at").toLocalDateTime(),r.getTimestamp("updated_at").toLocalDateTime());

    public String enqueue(String client,String type,String creationId,Map<String,Object> payload){return enqueue(client,type,creationId,payload,DEFAULT_MAX_ATTEMPTS);}
    public String enqueue(String client,String type,String creationId,Map<String,Object> payload,int maxAttempts){
        String id=Store.id(); var now=Store.now();
        db.update("INSERT INTO async_tasks(id,client_id,type,status,progress,creation_id,attempts,max_attempts,next_run_at,payload_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            id,client,type,TaskType.QUEUED,0,creationId,0,Math.max(1,maxAttempts),due(now),write(payload==null?Map.of():payload),now,now);
        return id;
    }
    public Optional<TaskRecord> find(String id){return db.query("SELECT * FROM async_tasks WHERE id=?",MAP,id).stream().findFirst();}
    public TaskRecord get(String client,String id){
        return db.query("SELECT * FROM async_tasks WHERE id=? AND client_id=?",MAP,id,client).stream().findFirst().orElseThrow(()->ApiException.notFound("任务不存在"));
    }
    public List<TaskRecord> list(String client,String creationId,String status,String type){
        var sql=new StringBuilder("SELECT * FROM async_tasks WHERE client_id=?"); var args=new ArrayList<Object>(List.of(client));
        if(creationId!=null&&!creationId.isBlank()){sql.append(" AND creation_id=?");args.add(creationId);}
        if(status!=null&&!status.isBlank()){sql.append(" AND status=?");args.add(status);}
        if(type!=null&&!type.isBlank()){sql.append(" AND type=?");args.add(type);}
        sql.append(" ORDER BY created_at DESC, id");
        return db.query(sql.toString(),MAP,args.toArray());
    }
    /** 领取一个到期的 QUEUED 任务：先查候选，再以 status=QUEUED 为条件乐观更新，抢不到则换下一个。 */
    public Optional<TaskRecord> claim(String worker,LocalDateTime now){
        List<String> ids=db.queryForList("SELECT id FROM async_tasks WHERE status='QUEUED' AND next_run_at<=? ORDER BY next_run_at, created_at, id LIMIT 10",String.class,now);
        for(String id:ids){
            int n=db.update("UPDATE async_tasks SET status='RUNNING',locked_by=?,locked_at=?,attempts=attempts+1,updated_at=? WHERE id=? AND status='QUEUED'",worker,now,now,id);
            if(n==1) return find(id);
        }
        return Optional.empty();
    }
    public void progress(String id,int percent,String message){
        db.update("UPDATE async_tasks SET progress=?,message=?,updated_at=? WHERE id=? AND status='RUNNING'",Math.max(0,Math.min(100,percent)),message,Store.now(),id);
    }
    public boolean isCanceled(String id){return find(id).map(t->TaskType.CANCELED.equals(t.status())).orElse(true);}
    /** 仅 RUNNING 才会被完成覆盖；运行中被取消的任务保持 CANCELED。 */
    public boolean succeed(String id,Map<String,Object> result){
        return db.update("UPDATE async_tasks SET status='SUCCEEDED',progress=100,result_json=?,error_code=NULL,error_message=NULL,locked_by=NULL,updated_at=? WHERE id=? AND status='RUNNING'",
            result==null?null:write(result),Store.now(),id)==1;
    }
    /** 失败：可重试且未超过 max_attempts → 回到 QUEUED 并指数退避；否则 FAILED。返回最终状态（运行中被取消则为 CANCELED）。 */
    public String fail(TaskRecord t,String code,String message,boolean retryable,long baseBackoffMillis){
        var now=Store.now(); String msg=message==null?null:message.substring(0,Math.min(500,message.length()));
        if(retryable&&t.attempts()<t.maxAttempts()){
            long delay=baseBackoffMillis<<Math.min(20,Math.max(0,t.attempts()-1));
            int n=db.update("UPDATE async_tasks SET status='QUEUED',next_run_at=?,error_code=?,error_message=?,locked_by=NULL,updated_at=? WHERE id=? AND status='RUNNING'",due(now.plusNanos(delay*1_000_000L)),code,msg,now,t.id());
            return n==1?TaskType.QUEUED:TaskType.CANCELED;
        }
        int n=db.update("UPDATE async_tasks SET status='FAILED',error_code=?,error_message=?,locked_by=NULL,updated_at=? WHERE id=? AND status='RUNNING'",code,msg,now,t.id());
        return n==1?TaskType.FAILED:TaskType.CANCELED;
    }
    /** 取消 QUEUED / RUNNING 任务；已终结的任务 409 STAGE_INVALID。 */
    public TaskRecord cancel(String client,String id){
        get(client,id);
        int n=db.update("UPDATE async_tasks SET status='CANCELED',locked_by=NULL,message=?,updated_at=? WHERE id=? AND status IN('QUEUED','RUNNING')","已取消",Store.now(),id);
        if(n==0) throw ApiException.conflict("STAGE_INVALID","任务已结束，不能取消");
        return get(client,id);
    }
    /** 手动重试：仅 FAILED / CANCELED；重置进度并给一轮新的尝试额度。 */
    public TaskRecord retry(String client,String id){
        get(client,id); var now=Store.now();
        int n=db.update("UPDATE async_tasks SET status='QUEUED',progress=0,attempts=0,next_run_at=?,error_code=NULL,error_message=NULL,message=NULL,locked_by=NULL,updated_at=? WHERE id=? AND status IN('FAILED','CANCELED')",due(now),now,id);
        if(n==0) throw ApiException.conflict("STAGE_INVALID","只有失败或已取消的任务可以重试");
        return get(client,id);
    }
    Map<String,Object> payload(TaskRecord t){
        if(t.payloadJson()==null) return Map.of();
        try{return json.readValue(t.payloadJson(),new TypeReference<Map<String,Object>>(){});}catch(Exception e){throw new IllegalStateException("任务载荷格式错误",e);}
    }
    /** 到期时间截断到毫秒：避免数据库按微秒四舍五入后略晚于领取时刻而漏领。 */
    private static LocalDateTime due(LocalDateTime t){return t.truncatedTo(java.time.temporal.ChronoUnit.MILLIS);}
    private String write(Object v){try{return json.writeValueAsString(v);}catch(Exception e){throw new IllegalArgumentException("无法序列化任务数据",e);}}

    /** 契约 Task 视图；error 仅在 FAILED / 带错误的 QUEUED（重试中）时给出。 */
    public Map<String,Object> view(TaskRecord t){
        var m=new LinkedHashMap<String,Object>();
        m.put("id",t.id());m.put("type",t.type());m.put("status",t.status());m.put("progress",t.progress());m.put("message",t.message());m.put("creationId",t.creationId());
        m.put("error",t.errorCode()==null?null:Map.of("code",t.errorCode(),"message",Objects.toString(t.errorMessage(),"")));
        m.put("createdAt",Iso.time(t.createdAt()));m.put("updatedAt",Iso.time(t.updatedAt()));
        return m;
    }
}
