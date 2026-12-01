package com.shangzhen.workbench.product;

import com.shangzhen.workbench.common.AccessGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.List;
import java.util.Map;

/** 契约 §3 商品解析档案：{base} = spus/{id} 或 products/{id}，形态一致。 */
@RestController
@RequestMapping("/api/clients/{client}/{kind:spus|products}/{id}/dossier")
public class DossierController {
    private final AccessGuard guard; private final DossierService dossiers;
    public DossierController(AccessGuard guard,DossierService dossiers){this.guard=guard;this.dossiers=dossiers;}
    public record DraftBody(Object dimensions,Integer baseVersion) {}
    public record ApproveBody(Boolean confirmAll) {}
    private static String type(String kind){return "spus".equals(kind)?DossierService.SPU:DossierService.SKU;}

    @GetMapping Map<String,Object> get(Principal u,@PathVariable String client,@PathVariable String kind,@PathVariable String id,
        @RequestParam(required=false) Integer version,@RequestParam(defaultValue="false") boolean effective){
        guard.check(client,u.getName());return dossiers.get(client,type(kind),id,version,effective);
    }
    @PostMapping("/analyze") ResponseEntity<Map<String,Object>> analyze(Principal u,@PathVariable String client,@PathVariable String kind,@PathVariable String id){
        guard.check(client,u.getName());return ResponseEntity.accepted().body(Map.of("taskId",dossiers.startAnalysis(client,type(kind),id)));
    }
    @PutMapping("/draft") Map<String,Object> draft(Principal u,@PathVariable String client,@PathVariable String kind,@PathVariable String id,@RequestBody DraftBody body){
        guard.check(client,u.getName());return dossiers.saveDraft(client,type(kind),id,body.dimensions(),body.baseVersion());
    }
    @PostMapping("/approve") Map<String,Object> approve(Principal u,@PathVariable String client,@PathVariable String kind,@PathVariable String id,@RequestBody(required=false) ApproveBody body){
        guard.check(client,u.getName());return dossiers.approve(client,type(kind),id,body!=null&&Boolean.TRUE.equals(body.confirmAll()),u.getName());
    }
    @GetMapping("/versions") List<Map<String,Object>> versions(Principal u,@PathVariable String client,@PathVariable String kind,@PathVariable String id){
        guard.check(client,u.getName());return dossiers.versions(client,type(kind),id);
    }
}
