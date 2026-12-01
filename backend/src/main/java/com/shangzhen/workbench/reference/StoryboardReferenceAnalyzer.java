package com.shangzhen.workbench.reference;

import com.shangzhen.workbench.ReferenceStoryboardController;
import com.shangzhen.workbench.ReferenceStoryboardService;
import com.shangzhen.workbench.generation.ai.ModelGateway;
import com.shangzhen.workbench.generation.task.TaskFatalException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.util.*;

/** 默认实现：复用现有分镜解析（ReferenceStoryboardService）。已有完成的拆解直接转换；否则发起一次拆解并等待。 */
@Component
class StoryboardReferenceAnalyzer implements ReferenceAnalyzer {
    private final ReferenceStoryboardService storyboards; private final ModelGateway gateway; private final long pollMs,timeoutMs;
    StoryboardReferenceAnalyzer(ReferenceStoryboardService storyboards,ModelGateway gateway,@Value("${app.reference.poll-ms:1000}") long pollMs,@Value("${app.reference.timeout-ms:900000}") long timeoutMs){
        this.storyboards=storyboards;this.gateway=gateway;this.pollMs=pollMs;this.timeoutMs=timeoutMs;
    }
    public String name(){return "storyboard";}

    public Analysis analyze(Request req) throws Exception {
        Map<String,Object> g=state(req);
        if(!req.force()&&"COMPLETED".equals(g.get("status"))&&g.get("report")!=null) return convert(req.clientId(),req.assetId(),(ReferenceStoryboardService.Report)g.get("report"));
        if(!Boolean.TRUE.equals(g.get("enabled"))) throw new TaskFatalException("REFERENCE_MODEL_UNAVAILABLE","尚未配置读片模型，无法解析参考片");
        String model=Objects.toString(g.get("model"),"unknown");
        // 经 ModelGateway 记录本次调用（clientId 必传）。
        return gateway.invoke(ModelGateway.Meta.text(req.clientId(),model,"REFERENCE_ANALYZE"),()->runAndWait(req,g));
    }
    private Map<String,Object> state(Request req){
        try{return storyboards.get(req.clientId(),req.assetId());}
        catch(org.springframework.web.server.ResponseStatusException e){throw new TaskFatalException("ASSET_NOT_REFERENCE",Objects.toString(e.getReason(),"请选择参考视频"));}
    }
    private Analysis runAndWait(Request req,Map<String,Object> g) throws Exception {
        String status=Objects.toString(g.get("status"),"");
        if(!status.equals("QUEUED")&&!status.equals("RUNNING")){
            try{storyboards.start(req.clientId(),req.assetId(),new ReferenceStoryboardController.Start(((Number)g.get("revision")).intValue(),true,"",false));}
            catch(org.springframework.web.server.ResponseStatusException e){throw new TaskFatalException("REFERENCE_START_FAILED",Objects.toString(e.getReason(),"无法开始解析"));}
        }
        long deadline=System.currentTimeMillis()+timeoutMs;
        while(true){
            if(req.canceled().getAsBoolean()) throw new TaskFatalException("CANCELED","解析已取消");
            Map<String,Object> cur=state(req);String s=Objects.toString(cur.get("status"),"");
            if(s.equals("COMPLETED")&&cur.get("report")!=null) return convert(req.clientId(),req.assetId(),(ReferenceStoryboardService.Report)cur.get("report"));
            if(s.equals("FAILED")) throw new TaskFatalException("REFERENCE_ANALYZE_FAILED",Objects.toString(cur.get("error"),"解析失败"));
            if(cur.get("progress") instanceof Map<?,?> p) req.progress().accept(50,Objects.toString(p.get("phase"),"解析中"));
            if(System.currentTimeMillis()>deadline) throw new IllegalStateException("解析超时");
            Thread.sleep(pollMs);
        }
    }

    /** 旧分镜报告 → 契约 structure/style。 */
    static Analysis convert(String client,String asset,ReferenceStoryboardService.Report r){
        var shots=new ArrayList<Map<String,Object>>();int i=0;
        for(var s:r.shots()){
            var m=new LinkedHashMap<String,Object>();
            m.put("idx",++i);m.put("startSec",s.start());m.put("endSec",s.end());m.put("camera",blankToNull(s.camera()));m.put("aperture",null);m.put("dof",null);
            m.put("summary",blankToNull(s.action()));
            m.put("thumbUrl","/api/clients/"+client+"/assets/"+asset+"/storyboard/thumbnail?at="+s.start());
            shots.add(m);
        }
        var structure=new LinkedHashMap<String,Object>();
        structure.put("shotCount",r.shots().size());structure.put("durationSec",r.duration());structure.put("rhythm",rhythm(r.duration(),r.shots().size()));structure.put("shots",shots);
        var style=new LinkedHashMap<String,Object>();
        style.put("detected",detect(r));style.put("description",Objects.toString(r.summary(),""));
        return new Analysis(structure,style);
    }
    private static String blankToNull(String s){return s==null||s.isBlank()||"待确认".equals(s)?null:s;}
    static String rhythm(double duration,int shots){
        if(shots<=0) return "未知";
        double avg=duration/shots;
        return (avg<1.5?"快节奏":avg<3?"中等节奏":"慢节奏")+"（平均镜头 "+String.format(Locale.ROOT,"%.1f",avg)+" 秒）";
    }
    static String detect(ReferenceStoryboardService.Report r){
        StringBuilder sb=new StringBuilder(Objects.toString(r.summary(),""));
        for(var s:r.shots()) sb.append(' ').append(Objects.toString(s.action(),""));
        String t=sb.toString().toLowerCase(Locale.ROOT);
        if(t.contains("漫画")||t.contains("动漫")||t.contains("卡通")||t.contains("comic")) return "COMIC";
        if(t.contains("3d")||t.contains("三维")||t.contains("渲染")) return "3D";
        if(t.contains("2d")||t.contains("插画")||t.contains("扁平")) return "2D";
        return "REALISTIC";
    }
}
