package com.shangzhen.workbench.team;

import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.AccessGuard;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.security.Principal;
import java.util.*;

/** 契约 §2：品牌方设置（费用免确认阈值、月预算提醒、默认平台/比例/时长）。无记录时返回默认值，revision=0。 */
@RestController
@RequestMapping("/api/clients/{client}/settings")
public class ClientSettingsController {
    public record SettingsInput(@NotNull @DecimalMin("0") BigDecimal autoConfirmUnder,@DecimalMin("0") BigDecimal monthlyBudget,
        @NotBlank @Size(max=40) String defaultPlatform,@NotBlank @Size(max=20) String defaultRatio,
        @Min(1) @Max(600) int defaultDurationSec,@Min(0) int revision) {}
    private final JdbcTemplate db; private final AccessGuard guard;
    public ClientSettingsController(JdbcTemplate db,AccessGuard guard){this.db=db;this.guard=guard;}

    @GetMapping Map<String,Object> get(@PathVariable String client,Principal u){
        guard.check(client,u.getName());
        return read(client);
    }
    @PutMapping Map<String,Object> put(@PathVariable String client,Principal u,@Valid @RequestBody SettingsInput in){
        guard.check(client,u.getName());
        var now=Store.now();
        int n;
        if(in.revision()==0){
            if(db.queryForObject("SELECT COUNT(*) FROM client_settings WHERE client_id=?",Integer.class,client)>0) throw conflict();
            n=db.update("INSERT INTO client_settings(client_id,auto_confirm_under,monthly_budget,default_platform,default_ratio,default_duration,revision,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                client,in.autoConfirmUnder(),in.monthlyBudget(),in.defaultPlatform(),in.defaultRatio(),in.defaultDurationSec(),1,now);
        }else{
            n=db.update("UPDATE client_settings SET auto_confirm_under=?,monthly_budget=?,default_platform=?,default_ratio=?,default_duration=?,revision=revision+1,updated_at=? WHERE client_id=? AND revision=?",
                in.autoConfirmUnder(),in.monthlyBudget(),in.defaultPlatform(),in.defaultRatio(),in.defaultDurationSec(),now,client,in.revision());
        }
        if(n!=1) throw conflict();
        return read(client);
    }
    private static ApiException conflict(){return ApiException.conflict("REVISION_CONFLICT","设置已被其他操作修改，请刷新后重试");}
    private Map<String,Object> read(String client){
        return db.query("SELECT * FROM client_settings WHERE client_id=?",(r,n)->view(r.getBigDecimal("auto_confirm_under"),r.getBigDecimal("monthly_budget"),
            r.getString("default_platform"),r.getString("default_ratio"),r.getInt("default_duration"),r.getInt("revision")),client)
            .stream().findFirst().orElseGet(()->view(BigDecimal.ZERO,null,"DOUYIN","9:16",15,0));
    }
    private static Map<String,Object> view(BigDecimal auto,BigDecimal budget,String platform,String ratio,int duration,int revision){
        var m=new LinkedHashMap<String,Object>();
        m.put("autoConfirmUnder",Iso.money(auto));m.put("monthlyBudget",budget==null?null:Iso.money(budget));
        m.put("defaultPlatform",platform);m.put("defaultRatio",ratio);m.put("defaultDurationSec",duration);m.put("revision",revision);
        return m;
    }
}
