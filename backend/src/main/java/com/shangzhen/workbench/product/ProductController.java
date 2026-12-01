package com.shangzhen.workbench.product;

import com.shangzhen.workbench.common.AccessGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.security.Principal;
import java.util.Map;

/** 契约 §3：SPU 与 SKU(/products) 接口。旧 /product-library、/product-groups、/product-folders 仍由根包旧控制器提供。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class ProductController {
    private final AccessGuard guard; private final ProductService products; private final ProductImportService importer;
    public ProductController(AccessGuard guard,ProductService products,ProductImportService importer){this.guard=guard;this.products=products;this.importer=importer;}
    public record FolderMove(String folderId) {}

    @GetMapping("/spus") Map<String,Object> listSpus(Principal u,@PathVariable String client,@RequestParam(required=false) String q,@RequestParam(required=false) String folderId,
        @RequestParam(required=false) String shop,@RequestParam(required=false) String dossierStatus,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="24") int pageSize){
        guard.check(client,u.getName());return products.listSpus(client,q,folderId,shop,dossierStatus,page,pageSize);
    }
    @PostMapping("/spus") ResponseEntity<Map<String,Object>> createSpu(Principal u,@PathVariable String client,@RequestBody ProductService.SpuInput body){
        guard.check(client,u.getName());return ResponseEntity.status(201).body(products.createSpu(client,body));
    }
    @GetMapping("/spus/{id}") Map<String,Object> spu(Principal u,@PathVariable String client,@PathVariable String id){guard.check(client,u.getName());return products.spuDetail(client,id);}
    @PutMapping("/spus/{id}") Map<String,Object> updateSpu(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody ProductService.SpuUpdate body){
        guard.check(client,u.getName());return products.updateSpu(client,id,body);
    }
    @DeleteMapping("/spus/{id}") ResponseEntity<Void> deleteSpu(Principal u,@PathVariable String client,@PathVariable String id){
        guard.check(client,u.getName());products.deleteSpu(client,id);return ResponseEntity.noContent().build();
    }
    @PutMapping("/spus/{id}/folder") Map<String,Object> move(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody FolderMove body){
        guard.check(client,u.getName());return products.moveSpu(client,id,body.folderId());
    }
    @GetMapping("/spus/{id}/assets") Map<String,Object> spuAssets(Principal u,@PathVariable String client,@PathVariable String id,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="24") int pageSize){
        guard.check(client,u.getName());return products.assets(client,DossierService.SPU,id,page,pageSize);
    }

    @GetMapping("/products") Map<String,Object> listSkus(Principal u,@PathVariable String client,@RequestParam(required=false) String q,@RequestParam(required=false) String spuId,@RequestParam(required=false) String folderId,
        @RequestParam(required=false) String shop,@RequestParam(required=false) String dossierStatus,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="24") int pageSize){
        guard.check(client,u.getName());return products.listSkus(client,q,spuId,folderId,shop,dossierStatus,page,pageSize);
    }
    public record SkuCreate(String spuId,String skuCode,String name,String specLabel,Map<String,Object> facts) {}
    @PostMapping("/products") ResponseEntity<Map<String,Object>> createSku(Principal u,@PathVariable String client,@RequestBody SkuCreate body){
        guard.check(client,u.getName());
        if(body.spuId()==null||body.spuId().isBlank()) throw com.shangzhen.workbench.common.ApiException.validation("缺少 spuId");
        return ResponseEntity.status(201).body(products.createSku(client,body.spuId(),new ProductService.SkuInput(body.skuCode(),body.name(),body.specLabel(),body.facts())));
    }
    @GetMapping("/products/{id}") Map<String,Object> sku(Principal u,@PathVariable String client,@PathVariable String id){guard.check(client,u.getName());return products.skuDetail(client,id);}
    @PutMapping("/products/{id}") Map<String,Object> updateSku(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody ProductService.SkuUpdate body){
        guard.check(client,u.getName());return products.updateSku(client,id,body);
    }
    @DeleteMapping("/products/{id}") ResponseEntity<Void> deleteSku(Principal u,@PathVariable String client,@PathVariable String id){
        guard.check(client,u.getName());products.deleteSku(client,id);return ResponseEntity.noContent().build();
    }
    @GetMapping("/products/{id}/assets") Map<String,Object> skuAssets(Principal u,@PathVariable String client,@PathVariable String id,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="24") int pageSize){
        guard.check(client,u.getName());return products.assets(client,DossierService.SKU,id,page,pageSize);
    }
    @PostMapping(value="/products/import",consumes="multipart/form-data") ResponseEntity<Map<String,Object>> importProducts(Principal u,@PathVariable String client,
        @RequestParam("table") MultipartFile table,@RequestParam(value="assets",required=false) MultipartFile assets) throws IOException {
        guard.check(client,u.getName());return ResponseEntity.accepted().body(Map.of("taskId",importer.start(client,u.getName(),table,assets)));
    }
}
