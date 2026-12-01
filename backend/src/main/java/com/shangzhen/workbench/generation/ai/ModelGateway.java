package com.shangzhen.workbench.generation.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.util.*;

/**
 * 模型网关：所有模型调用（文本/图像/视频/解析）经此执行并写 usage_records（估算费用来自价目表，实际费用人工补录）。
 * 记录失败不影响业务调用；日志与记录均不含提示词全文。
 */
@Component
public class ModelGateway {
    private static final Logger log=LoggerFactory.getLogger(ModelGateway.class);
    @FunctionalInterface public interface Call<T> { T run() throws Exception; }
    /** kind: TEXT/IMAGE/VIDEO；units 为计量数量（文本=调用次数，图像=张数，视频=秒数）。 */
    public record Meta(String clientId,String creationId,String taskId,String model,String purpose,String kind,BigDecimal units) {
        public static Meta text(String clientId,String model,String purpose){return new Meta(clientId,null,null,model,purpose,CostEstimator.TEXT,BigDecimal.ONE);}
        public Meta forCreation(String creationId,String taskId){return new Meta(clientId,creationId,taskId,model,purpose,kind,units);}
    }
    private final JdbcTemplate db; private final ObjectMapper json; private final CostEstimator costs;
    public ModelGateway(JdbcTemplate db,ObjectMapper json,CostEstimator costs){this.db=db;this.json=json;this.costs=costs;}

    public <T> T invoke(Meta meta,Call<T> call) throws Exception {
        long start=System.nanoTime();
        try{
            T result=call.run();
            record(meta,true,(System.nanoTime()-start)/1_000_000,null);
            return result;
        }catch(Exception e){
            record(meta,false,(System.nanoTime()-start)/1_000_000,e.getClass().getSimpleName());
            throw e;
        }
    }
    /** 返回新建记录 id；失败调用估算费用记 0。 */
    String record(Meta m,boolean ok,long millis,String error){
        String id=Store.id();
        try{
            BigDecimal units=m.units()==null?BigDecimal.ONE:m.units();
            BigDecimal est=ok?costs.unitPrice(m.kind(),m.model()).multiply(units):BigDecimal.ZERO;
            var usage=new LinkedHashMap<String,Object>();
            usage.put("kind",m.kind());usage.put("units",units.toPlainString());usage.put("ok",ok);usage.put("millis",millis);
            if(error!=null) usage.put("error",error);
            db.update("INSERT INTO usage_records(id,client_id,creation_id,task_id,model,purpose,usage_json,est_cost,actual_cost,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                id,m.clientId(),m.creationId(),m.taskId(),m.model(),m.purpose(),json.writeValueAsString(usage),est,null,Store.now());
        }catch(Exception e){log.warn("模型调用记录写入失败: {}",e.toString());}
        return id;
    }
}
