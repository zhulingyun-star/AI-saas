package com.shangzhen.workbench.reference;

import com.shangzhen.workbench.common.AccessGuard;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.Map;

/** 契约 §5：参考片解析。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class ReferenceController {
    private final AccessGuard guard; private final ReferenceAnalysisService service;
    public ReferenceController(AccessGuard guard,ReferenceAnalysisService service){this.guard=guard;this.service=service;}
    @PostMapping("/references/{assetId}/analyze") @ResponseStatus(HttpStatus.ACCEPTED) Map<String,Object> analyze(Principal u,@PathVariable String client,@PathVariable String assetId,@RequestParam(defaultValue="false") boolean force){
        guard.check(client,u.getName());return service.analyze(client,assetId,force);
    }
    @GetMapping("/references/{assetId}/analysis") Map<String,Object> analysis(Principal u,@PathVariable String client,@PathVariable String assetId){
        guard.check(client,u.getName());return service.latestView(client,assetId);
    }
    public record ImportInput(String url,String name) {}
    @PostMapping("/references") @ResponseStatus(HttpStatus.CREATED) Map<String,Object> importUrl(Principal u,@PathVariable String client,@RequestBody ImportInput b){
        guard.check(client,u.getName());return service.importByUrl(client,u.getName(),b.url(),b.name());
    }
}
