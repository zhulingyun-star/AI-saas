package com.shangzhen.workbench.generation.task;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.util.*;

/** 轮询执行器：领取到期任务，交给对应 TaskHandler；失败指数退避重试，超过 max_attempts 置 FAILED。单实例也可运行。 */
@Component
public class TaskRunner {
    private static final Logger log=LoggerFactory.getLogger(TaskRunner.class);
    private final TaskService tasks; private final Map<String,TaskHandler> handlers=new HashMap<>();
    private final String workerId=UUID.randomUUID().toString();
    private final long backoffMillis;

    public TaskRunner(TaskService tasks,List<TaskHandler> handlerList,@Value("${app.task-runner.backoff-ms:5000}") long backoffMillis){
        this.tasks=tasks; this.backoffMillis=backoffMillis;
        for(TaskHandler h:handlerList){
            if(handlers.put(h.type(),h)!=null) throw new IllegalStateException("重复的任务处理器: "+h.type());
        }
    }

    @Scheduled(fixedDelayString="${app.task-runner.delay-ms:2000}")
    public void tick(){
        try{ while(runOnce()){} }catch(Exception e){log.warn("任务轮询失败: {}",e.toString());}
    }

    /** 领取并执行一个任务；没有可领取的任务返回 false。供调度与测试调用。 */
    public boolean runOnce(){
        Optional<TaskRecord> claimed=tasks.claim(workerId,com.shangzhen.workbench.Store.now());
        if(claimed.isEmpty()) return false;
        TaskRecord task=claimed.get();
        TaskHandler handler=handlers.get(task.type());
        if(handler==null){
            tasks.fail(task,"NO_HANDLER","没有处理该类型任务的处理器："+task.type(),false,backoffMillis);
            return true;
        }
        try{
            Map<String,Object> result=handler.run(new TaskContext(task,tasks));
            tasks.succeed(task.id(),result);
        }catch(TaskFatalException e){
            tasks.fail(task,e.code(),e.getMessage(),false,backoffMillis);
        }catch(Exception e){
            log.warn("任务 {} ({}) 执行失败: {}",task.id(),task.type(),e.toString());
            tasks.fail(task,"TASK_FAILED",e.getMessage()==null?e.getClass().getSimpleName():e.getMessage(),true,backoffMillis);
        }
        return true;
    }
}
