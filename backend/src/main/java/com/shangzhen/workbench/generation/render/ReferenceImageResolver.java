package com.shangzhen.workbench.generation.render;

import java.util.List;

/** 把参考图素材 id 解析成供应商可用的引用（data URI 或 HTTPS 链接）。 */
public interface ReferenceImageResolver {
    List<String> resolve(String clientId,List<String> assetIds,boolean inline) throws Exception;
}
