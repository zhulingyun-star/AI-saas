package com.shangzhen.workbench.generation.task;

import java.util.Map;

/** 传给处理器的执行上下文。 */
public final class TaskContext {
    private final TaskRecord task; private final TaskService tasks;
    TaskContext(TaskRecord task,TaskService tasks){this.task=task;this.tasks=tasks;}
    public TaskRecord task(){return task;}
    public Map<String,Object> payload(){return tasks.payload(task);}
    public void progress(int percent,String message){tasks.progress(task.id(),percent,message);}
    /** 处理器应在长流程中周期性检查，取消后停止工作。 */
    public boolean canceled(){return tasks.isCanceled(task.id());}
}
