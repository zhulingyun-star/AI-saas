package com.shangzhen.workbench.product;

/** 创作等模块实现：告知 SKU 是否被创作引用（用于删除前 PRODUCT_IN_USE 校验）。 */
public interface ProductUsage {
    boolean skuInUse(String clientId,String skuId);
}
