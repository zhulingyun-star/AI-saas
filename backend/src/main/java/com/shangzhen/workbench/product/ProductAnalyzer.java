package com.shangzhen.workbench.product;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/** 商品解析 SPI：商品素材/事实 → 档案维度条目。默认实现见 {@link DefaultProductAnalyzer}。 */
public interface ProductAnalyzer {
    record Image(String id,String name,String mime,Path path) {}
    record Input(String clientId,String taskId,String ownerType,String ownerId,String name,Map<String,Object> facts,List<Image> images) {}
    record Item(String text,double confidence) {}
    /** dimensions：维度键 → 条目（默认键见 {@link Dimensions#DEFAULTS}，未知键以键名作标签）。 */
    record Output(String analyzer,Map<String,List<Item>> dimensions) {}
    Output analyze(Input input) throws Exception;
}
