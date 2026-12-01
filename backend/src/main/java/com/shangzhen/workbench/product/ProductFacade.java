package com.shangzhen.workbench.product;

import com.shangzhen.workbench.common.ApiException;
import org.springframework.stereotype.Component;
import java.util.*;

/** product 模块对外门面：创作等模块只通过它读取生效档案与 SKU 摘要。 */
@Component
public class ProductFacade {
    private final DossierService dossiers; private final ProductService products;
    public ProductFacade(DossierService dossiers,ProductService products){this.dossiers=dossiers;this.products=products;}

    public Optional<DossierService.Effective> effectiveDossier(String client,String skuId){
        products.sku(client,skuId);return dossiers.effectiveOfSku(skuId);
    }
    /** SKU 与其 SPU 均无已审核档案 → 409 PRODUCT_NOT_APPROVED。 */
    public DossierService.Effective requireApproved(String client,String skuId){
        return effectiveDossier(client,skuId).orElseThrow(()->new ApiException(org.springframework.http.HttpStatus.CONFLICT,"PRODUCT_NOT_APPROVED","商品尚无已审核的解析档案，请先完成解析并审核",Map.of("productId",skuId)));
    }
    /** 生效档案的维度快照（创作固化引用）。 */
    public List<Map<String,Object>> dossierDimensions(DossierService.Effective e){return dossiers.dimensions(e);}
    public Map<String,Object> skuSummary(String client,String skuId){return products.skuSummary(client,skuId);}
}
