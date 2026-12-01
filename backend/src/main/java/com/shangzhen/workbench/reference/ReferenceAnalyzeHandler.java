package com.shangzhen.workbench.reference;

import com.shangzhen.workbench.generation.task.*;
import org.springframework.stereotype.Component;
import java.util.Map;

/** REFERENCE_ANALYZE 任务：调用 ReferenceAnalyzer 并落库。可重试错误重试到上限后置 FAILED。 */
@Component
class ReferenceAnalyzeHandler implements TaskHandler {
    private final ReferenceAnalysisService service; private final ReferenceAnalyzer analyzer;
    ReferenceAnalyzeHandler(ReferenceAnalysisService service,ReferenceAnalyzer analyzer){this.service=service;this.analyzer=analyzer;}
    public String type(){return TaskType.REFERENCE_ANALYZE;}
    public Map<String,Object> run(TaskContext ctx) throws Exception {
        Map<String,Object> p=ctx.payload();String analysisId=String.valueOf(p.get("analysisId"));
        var row=service.row(analysisId).orElseThrow(()->new TaskFatalException("NOT_FOUND","解析记录不存在"));
        service.mark(analysisId,"RUNNING",null,null,null,analyzer.name());
        try{
            var a=analyzer.analyze(new ReferenceAnalyzer.Request((String)row.get("client_id"),(String)row.get("asset_id"),Boolean.TRUE.equals(p.get("force")),ctx::canceled,(pct,msg)->ctx.progress(pct,msg)));
            service.mark(analysisId,"READY",a.structure(),a.style(),null,analyzer.name());
            return Map.of("analysisId",analysisId);
        }catch(TaskFatalException e){
            service.mark(analysisId,"FAILED",null,null,e.getMessage(),analyzer.name());throw e;
        }catch(Exception e){
            if(ctx.task().attempts()>=ctx.task().maxAttempts()) service.mark(analysisId,"FAILED",null,null,e.getMessage()==null?e.getClass().getSimpleName():e.getMessage(),analyzer.name());
            throw e;
        }
    }
}
