package com.shangzhen.workbench.generation.video;

import java.util.List;

/** 视频供应商 SPI：出片只依赖它，便于测试替换。默认实现 {@link VideoApiProvider} 沿用 VideoApiClient。 */
public interface VideoProvider {
    record Request(String prompt,int seconds,List<String> references,String resolution,String ratio) {}
    /** status 取值（小写）：queued/pending/in_progress/processing/completed/failed/cancelled，其余视为未知。 */
    record Status(String status,int progress,String error) {}
    String model();
    /** 参考图是否可用 data URI 内联；否则需先发布为 HTTPS 链接。 */
    boolean acceptsInlineImages();
    String defaultResolution();
    /** 提交任务，返回供应商任务编号。 */
    String submit(Request request);
    Status status(String externalId);
    byte[] download(String externalId);
}
