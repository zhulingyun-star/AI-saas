package com.shangzhen.workbench.generation.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * 费用估价（仅模型调用费用，非支付）。价目来自 pricing_rules（rule_key=TEXT/IMAGE/VIDEO；指定模型优先，其次 model='*'）。
 * 计量：文本 = (分镜数+1) 次调用（方案+逐镜提示，各版本共用）；图像 = 分镜数 × 版本数；视频 = 总秒数 × 版本数。
 */
@Service
public class CostEstimator {
    public static final String TEXT="TEXT", IMAGE="IMAGE", VIDEO="VIDEO";
    public record Input(int shotCount,int totalDurationSec,int versions,String textModel,String imageModel,String videoModel) {}
    public record Line(String item,BigDecimal units,BigDecimal unitPrice,BigDecimal amount) {}
    public record Estimate(String id,String creationId,String storyboardId,BigDecimal amount,String currency,List<Line> lines,boolean stale) {
        /** 契约 Estimate 视图。 */
        public Map<String,Object> view(){
            var items=lines.stream().map(l->Map.<String,Object>of("item",l.item(),"amount",Iso.money(l.amount()))).toList();
            var m=new LinkedHashMap<String,Object>();
            m.put("id",id);m.put("amount",Iso.money(amount));m.put("currency",currency);m.put("breakdown",items);m.put("stale",stale);
            return m;
        }
    }
    private final JdbcTemplate db; private final ObjectMapper json;
    public CostEstimator(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}

    /** 某类调用的单价；无启用规则返回 0。 */
    public BigDecimal unitPrice(String key,String model){
        List<BigDecimal> rows=db.query("SELECT unit_price FROM pricing_rules WHERE rule_key=? AND enabled=TRUE AND model IN(?,'*') ORDER BY CASE WHEN model='*' THEN 1 ELSE 0 END",(r,n)->r.getBigDecimal(1),key,model==null?"*":model);
        return rows.isEmpty()?BigDecimal.ZERO:rows.get(0);
    }
    /** 纯计算，不落库。 */
    public Estimate calculate(Input in){
        if(in.shotCount()<1||in.totalDurationSec()<1||in.versions()<1) throw ApiException.validation("分镜数、总时长、版本数必须为正数");
        var lines=new ArrayList<Line>();
        lines.add(line("文本生成",BigDecimal.valueOf(in.shotCount()+1L),unitPrice(TEXT,in.textModel())));
        lines.add(line("图像生成",BigDecimal.valueOf((long)in.shotCount()*in.versions()),unitPrice(IMAGE,in.imageModel())));
        lines.add(line("视频生成",BigDecimal.valueOf((long)in.totalDurationSec()*in.versions()),unitPrice(VIDEO,in.videoModel())));
        BigDecimal total=lines.stream().map(Line::amount).reduce(BigDecimal.ZERO,BigDecimal::add);
        return new Estimate(null,null,null,total.setScale(2,RoundingMode.HALF_UP),"CNY",lines,false);
    }
    private static Line line(String item,BigDecimal units,BigDecimal price){return new Line(item,units,price,units.multiply(price));}

    /** 计算并保存；同一创作之前的估价置为过期。 */
    public Estimate create(String client,String creationId,String storyboardId,Input in){
        Estimate e=calculate(in); String id=Store.id();
        markStale(creationId);
        var breakdown=e.lines().stream().map(l->Map.of("item",l.item(),"units",l.units().toPlainString(),"unitPrice",l.unitPrice().toPlainString(),"amount",l.amount().setScale(2,RoundingMode.HALF_UP).toPlainString())).toList();
        db.update("INSERT INTO cost_estimates(id,client_id,creation_id,storyboard_id,amount,currency,breakdown_json,stale,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            id,client,creationId,storyboardId,e.amount(),e.currency(),write(breakdown),false,Store.now());
        return new Estimate(id,creationId,storyboardId,e.amount(),e.currency(),e.lines(),false);
    }
    /** 分镜变更时调用，使该创作所有未过期估价失效（之后确认须 409 ESTIMATE_STALE）。 */
    public int markStale(String creationId){return db.update("UPDATE cost_estimates SET stale=TRUE WHERE creation_id=? AND stale=FALSE",creationId);}
    public Optional<Estimate> current(String creationId){
        return db.query("SELECT * FROM cost_estimates WHERE creation_id=? ORDER BY created_at DESC, id LIMIT 1",(r,n)->{
            var lines=new ArrayList<Line>();
            try{
                for(var item:json.readTree(r.getString("breakdown_json"))) lines.add(new Line(item.get("item").asText(),new BigDecimal(item.get("units").asText()),new BigDecimal(item.get("unitPrice").asText()),new BigDecimal(item.get("amount").asText())));
            }catch(Exception ex){throw new IllegalStateException("估价明细格式错误",ex);}
            return new Estimate(r.getString("id"),r.getString("creation_id"),r.getString("storyboard_id"),r.getBigDecimal("amount"),r.getString("currency"),lines,r.getBoolean("stale"));
        },creationId).stream().findFirst();
    }
    /** 确认校验：估价存在、未过期、金额一致，否则 409 ESTIMATE_STALE。 */
    public Estimate requireConfirmable(String creationId,String estimateId,BigDecimal confirmedAmount){
        Estimate e=current(creationId).orElseThrow(()->ApiException.notFound("估价不存在"));
        if(!e.id().equals(estimateId)||e.stale()||confirmedAmount==null||e.amount().compareTo(confirmedAmount)!=0)
            throw ApiException.conflict("ESTIMATE_STALE","估价已变化，请重新确认费用");
        return e;
    }
    private String write(Object v){try{return json.writeValueAsString(v);}catch(Exception e){throw new IllegalArgumentException(e);}}
}
