package com.shangzhen.workbench.generation.task;

import java.util.Map;

/** 任务处理器 SPI：各模块以 @Component 注册并声明自己处理的任务类型。 */
public interface TaskHandler {
    String type();
    /** 执行任务，返回结果（序列化为 result_json，可为 null）。抛出异常按退避重试；抛 {@link TaskFatalException} 则不再重试。 */
    Map<String,Object> run(TaskContext ctx) throws Exception;
}
