package com.shangzhen.workbench.generation.render;

import com.shangzhen.workbench.common.AccessGuard;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

/** 契约 §7：成片列表。文件、审片、评审沿用 /jobs/{id}/file|verdict|reviews。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class RenderController {
    private final JdbcTemplate db; private final AccessGuard guard;
    public RenderController(JdbcTemplate db,AccessGuard guard){this.db=db;this.guard=guard;}

    @GetMapping("/outputs") Map<String,Object> outputs(@PathVariable String client,Principal u,@RequestParam(required=false) String creationId,
            @RequestParam(required=false) String productId,@RequestParam(defaultValue="1") int page,@RequestParam(defaultValue="24") int pageSize){
        guard.check(client,u.getName());
        page=Math.max(1,page); pageSize=Math.max(1,Math.min(100,pageSize));
        var where=new StringBuilder(" WHERE client_id=? AND output_name IS NOT NULL"); var args=new ArrayList<Object>(List.of(client));
        if(creationId!=null&&!creationId.isBlank()){where.append(" AND creation_id=?");args.add(creationId);}
        if(productId!=null&&!productId.isBlank()){where.append(" AND product_id=?");args.add(productId);}
        Integer total=db.queryForObject("SELECT COUNT(*) FROM jobs"+where,Integer.class,args.toArray());
        var q=new ArrayList<>(args); q.add(pageSize); q.add((page-1)*pageSize);
        var items=db.queryForList("SELECT * FROM jobs"+where+" ORDER BY created_at DESC, id LIMIT ? OFFSET ?",q.toArray()).stream().map(RenderService::view).toList();
        var body=new LinkedHashMap<String,Object>();
        body.put("items",items);body.put("total",total==null?0:total);body.put("page",page);body.put("pageSize",pageSize);
        return body;
    }
}
