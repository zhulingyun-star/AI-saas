package com.shangzhen.workbench.generation.ai;

import com.shangzhen.workbench.common.AccessGuard;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

/** 契约 §7 模型调用记录：列表与人工填写供应商实际费用。 */
@RestController
@RequestMapping("/api/clients/{client}/usage")
public class UsageController {
    private final JdbcTemplate db; private final AccessGuard guard;
    public UsageController(JdbcTemplate db,AccessGuard guard){this.db=db;this.guard=guard;}
    public record ActualCost(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.DecimalMin("0") BigDecimal actualCost) {}

    @GetMapping Map<String,Object> list(@PathVariable String client,Principal u,@RequestParam(required=false) String from,
            @RequestParam(required=false) String to,@RequestParam(required=false) String creationId){
        guard.check(client,u.getName());
        var sql=new StringBuilder("SELECT * FROM usage_records WHERE client_id=?"); var args=new ArrayList<Object>(List.of(client));
        if(from!=null&&!from.isBlank()){sql.append(" AND created_at>=?");args.add(start(from));}
        if(to!=null&&!to.isBlank()){sql.append(" AND created_at<?");args.add(end(to));}
        if(creationId!=null&&!creationId.isBlank()){sql.append(" AND creation_id=?");args.add(creationId);}
        sql.append(" ORDER BY created_at DESC, id");
        BigDecimal[] est={BigDecimal.ZERO}; BigDecimal[] actual={null};
        var items=db.query(sql.toString(),(r,n)->{
            BigDecimal e=r.getBigDecimal("est_cost"),a=r.getBigDecimal("actual_cost");
            est[0]=est[0].add(e); if(a!=null) actual[0]=actual[0]==null?a:actual[0].add(a);
            var m=new LinkedHashMap<String,Object>();
            m.put("id",r.getString("id"));m.put("model",r.getString("model"));m.put("purpose",r.getString("purpose"));
            m.put("estCost",Iso.money(e));m.put("actualCost",a==null?null:Iso.money(a));m.put("creationId",r.getString("creation_id"));
            m.put("createdAt",Iso.time(r.getTimestamp("created_at")));
            return m;
        },args.toArray());
        var body=new LinkedHashMap<String,Object>();
        body.put("items",items);body.put("totalEst",Iso.money(est[0]));body.put("totalActual",actual[0]==null?null:Iso.money(actual[0]));
        return body;
    }
    @PutMapping("/{id}/actual-cost") Map<String,Object> actual(@PathVariable String client,@PathVariable String id,Principal u,@jakarta.validation.Valid @RequestBody ActualCost in){
        guard.check(client,u.getName());
        int n=db.update("UPDATE usage_records SET actual_cost=? WHERE id=? AND client_id=?",in.actualCost(),id,client);
        if(n==0) throw ApiException.notFound("调用记录不存在");
        return Map.of("id",id,"actualCost",Iso.money(in.actualCost()));
    }
    private static LocalDateTime start(String s){
        try{return s.length()<=10?LocalDate.parse(s).atStartOfDay():java.time.OffsetDateTime.parse(s).toLocalDateTime();}
        catch(DateTimeParseException e){throw ApiException.validation("时间格式不正确，应为 yyyy-MM-dd 或 ISO-8601");}
    }
    /** 日期型 to 视为包含当天。 */
    private static LocalDateTime end(String s){
        LocalDateTime t=start(s); return s.length()<=10?t.plusDays(1):t;
    }
}
