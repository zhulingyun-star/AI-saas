package com.shangzhen.workbench.generation.task;

/** 契约 §1 taskStatus 与任务类型常量。 */
public final class TaskType {
    private TaskType(){}
    public static final String PRODUCT_ANALYZE="PRODUCT_ANALYZE", REFERENCE_ANALYZE="REFERENCE_ANALYZE", PLAN="PLAN", STORYBOARD="STORYBOARD", RENDER="RENDER";
    public static final String QUEUED="QUEUED", RUNNING="RUNNING", SUCCEEDED="SUCCEEDED", FAILED="FAILED", CANCELED="CANCELED";
}
