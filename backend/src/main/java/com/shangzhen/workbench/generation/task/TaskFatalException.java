package com.shangzhen.workbench.generation.task;

/** 不可重试的任务失败，直接进入 FAILED。 */
public class TaskFatalException extends RuntimeException {
    private final String code;
    public TaskFatalException(String code,String message){super(message);this.code=code;}
    public String code(){return code;}
}
