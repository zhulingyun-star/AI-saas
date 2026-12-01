package com.shangzhen.workbench.product;

import com.shangzhen.workbench.generation.task.TaskContext;
import com.shangzhen.workbench.generation.task.TaskFatalException;
import com.shangzhen.workbench.generation.task.TaskHandler;
import com.shangzhen.workbench.generation.task.TaskType;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.nio.file.Path;
import java.util.Map;

/** PRODUCT_ANALYZE 任务：调用 ProductAnalyzer 生成档案草稿；最终失败时把档案标记为 FAILED。 */
@Component
public class ProductAnalyzeHandler implements TaskHandler {
    private final ProductAnalyzer analyzer; private final ProductService products; private final DossierService dossiers; private final Path storage;
    public ProductAnalyzeHandler(ProductAnalyzer analyzer,ProductService products,DossierService dossiers,@Value("${app.storage}") String storage){
        this.analyzer=analyzer;this.products=products;this.dossiers=dossiers;this.storage=Path.of(storage).toAbsolutePath().normalize();
    }
    @Override public String type(){return TaskType.PRODUCT_ANALYZE;}
    @Override public Map<String,Object> run(TaskContext ctx) throws Exception {
        var t=ctx.task(); var payload=ctx.payload();
        String type=String.valueOf(payload.get("ownerType")),id=String.valueOf(payload.get("ownerId"));
        try{
            ctx.progress(10,"准备商品资料");
            var input=products.analysisInput(t.clientId(),type,id,t.id(),storage);
            var out=analyzer.analyze(input);
            if(ctx.canceled()) return Map.of("canceled",true);
            int version=dossiers.saveAnalysisDraft(t.clientId(),type,id,out.analyzer(),Dimensions.fromOutput(out.dimensions()));
            return Map.of("ownerType",type,"ownerId",id,"draftVersion",version);
        }catch(Exception e){
            boolean last=e instanceof TaskFatalException||t.attempts()>=t.maxAttempts();
            if(last&&!ctx.canceled()) dossiers.markFailed(t.clientId(),type,id);
            throw e;
        }
    }
}
