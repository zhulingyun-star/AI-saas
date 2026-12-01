package com.shangzhen.workbench.asset;

import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.util.Optional;

@Configuration
class AssetConfig {
    /** 默认：不认识商品名，只保留 id（名称留空）。商品库模块提供实现后自动替换。 */
    @Bean @ConditionalOnMissingBean(AssetLinkResolver.class)
    AssetLinkResolver defaultAssetLinkResolver(){
        return new AssetLinkResolver(){
            public Optional<Spu> spu(String c,String id){return Optional.of(new Spu(id,null));}
            public Optional<Sku> sku(String c,String id){return Optional.of(new Sku(id,null,null));}
        };
    }
}
