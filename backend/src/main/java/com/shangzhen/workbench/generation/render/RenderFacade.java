package com.shangzhen.workbench.generation.render;

import java.util.List;
import java.util.Map;

/** generation 对外的出片入口（其他模块只调用它）。 */
public interface RenderFacade {
    /** 创建 render job 并入队 RENDER 任务；返回 {jobId, taskId}。 */
    Map<String,Object> submit(RenderRequest request);
    /** 读取 job 视图（会把任务的失败/取消同步到 job 行）。 */
    Map<String,Object> get(String clientId,String jobId);
    List<Map<String,Object>> listByCreation(String clientId,String creationId);
}
