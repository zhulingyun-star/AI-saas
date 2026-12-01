package com.shangzhen.workbench.asset;

import java.util.Optional;

/** 商品（SPU/SKU）名称解析 SPI：由商品库模块实现；缺省实现只回显 id。避免 asset 依赖 product。 */
public interface AssetLinkResolver {
    record Spu(String id,String name) {}
    record Sku(String id,String name,String skuCode) {}
    Optional<Spu> spu(String clientId,String id);
    Optional<Sku> sku(String clientId,String id);
}
