package com.shangzhen.workbench.reference;

import java.util.Map;
import java.util.function.BiConsumer;
import java.util.function.BooleanSupplier;

/** 参考片多维解析 SPI：视频 → 结构(分镜数/时长/节奏/运镜/光圈景深) + 画风描述。 */
public interface ReferenceAnalyzer {
    /** progress 回调（0-100, 说明）；canceled 返回 true 时应尽快中止。 */
    record Request(String clientId,String assetId,boolean force,BooleanSupplier canceled,BiConsumer<Integer,String> progress) {}
    /** structure/style 的形态见契约 §5 ReferenceAnalysis。 */
    record Analysis(Map<String,Object> structure,Map<String,Object> style) {}
    String name();
    Analysis analyze(Request request) throws Exception;
}
