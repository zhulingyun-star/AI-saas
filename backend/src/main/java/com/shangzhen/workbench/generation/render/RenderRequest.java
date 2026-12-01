package com.shangzhen.workbench.generation.render;

import java.util.List;

/** 出片请求（由 creation 经 RenderFacade 提交）。prompt 为已合成的出片提示词；referenceAssetIds 为商品参考图素材 id。 */
public record RenderRequest(String clientId,String creationId,String storyboardId,String productId,Integer versionNo,String costEstimateId,
    String name,String prompt,int durationSec,String ratio,String resolution,List<String> referenceAssetIds,String subtitles,String createdBy) {}
