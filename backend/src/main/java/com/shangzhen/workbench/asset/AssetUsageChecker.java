package com.shangzhen.workbench.asset;

/** 素材引用检查 SPI：各模块（创作、项目…）以 Bean 形式提供，任一返回 true 即视为被引用（ASSET_IN_USE）。 */
public interface AssetUsageChecker {
    boolean inUse(String clientId,String assetId);
}
