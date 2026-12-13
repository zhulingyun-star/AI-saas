package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Seedance 2.5 按价路由：每次出片按「清晰度 × 时长 × 有无参考视频」用网关实时价目表（/api/pricing，缓存 10 分钟）
 * 给每个通道算价，从便宜到贵排；失败就换下一档（由 JobWorker 静默处理）。
 * 价目表只给价格，通道能做什么（清晰度、时长、能否带参考视频、提交名要不要带清晰度后缀）写在 {@link #CHANNELS}。
 * 只用用户记录过的通道（2026-12-13 截图）：m1 / m3 / m6 / T3 / T4 / T5。
 */
@Component
public class VideoPricing {
    /** fixed：只能出这几个时长（null = min~max 任意整秒）；billRefVideo：带参考视频时计费秒数要加上参考视频总时长；suffix：提交名带 -480p/-720p 后缀 */
    record Channel(String name,Set<String> resolutions,int min,int max,Set<Integer> fixed,boolean videoRefs,boolean billRefVideo,boolean suffix) {
        boolean fits(String resolution,int seconds,int refVideoSeconds){
            return resolutions.contains(resolution)&&seconds>=min&&seconds<=max&&(fixed==null||fixed.contains(seconds))&&(refVideoSeconds==0||videoRefs);
        }
        String submitName(String resolution){return suffix?name+"-"+resolution:name;}
    }
    static final Set<String> STD=Set.of("480p","720p","1080p");
    static final List<Channel> CHANNELS=List.of(
        new Channel("seedance-2.5-m1",STD,4,30,null,true,true,true),
        new Channel("seedance-2.5-m3",STD,4,30,null,true,false,true),
        new Channel("seedance-2.5-m6",STD,4,30,null,true,true,true),
        new Channel("T3-seedance-2.5",Set.of("720p"),10,30,Set.of(10,15,20,25,30),false,false,true),
        new Channel("T4-seedance-2.5",STD,4,30,null,false,false,true),
        new Channel("T5-seedance-2.5",Set.of("720p"),4,30,null,true,false,false));
    /** 价目表拿不到、也没有缓存时的顺序（按 2026-12-13 的价格大致从便宜到贵） */
    static final List<String> FALLBACK=List.of("seedance-2.5-m1","seedance-2.5-m6","seedance-2.5-m3","T3-seedance-2.5","T4-seedance-2.5","T5-seedance-2.5");

    public record Quote(String channel,String submitName,double price) {}

    private final ObjectMapper json;private final String root,key;private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private volatile JsonNode cache;private volatile long cachedAt;

    public VideoPricing(ObjectMapper json,@Value("${app.video.base-url:}") String base,@Value("${app.video.api-key:}") String key) {
        this.json=json;this.root=base.replaceAll("/+$","").replaceAll("/v1$","");this.key=key;
    }

    /** 能做这条片的通道，从便宜到贵。price 为 NaN 表示没拿到价（排在最后，按 FALLBACK 顺序）。 */
    public List<Quote> rank(String resolution,int seconds,int refVideoSeconds){
        JsonNode table=table();
        List<Quote> out=new ArrayList<>();
        for(Channel c:CHANNELS){
            if(!c.fits(resolution,seconds,refVideoSeconds))continue;
            out.add(new Quote(c.name(),c.submitName(resolution),table==null?Double.NaN:price(table,c,resolution,seconds,refVideoSeconds)));
        }
        out.sort(Comparator.comparingDouble((Quote q)->Double.isNaN(q.price())?Double.MAX_VALUE:q.price()).thenComparingInt(q->FALLBACK.indexOf(q.channel())));
        return out;
    }

    /** 按网关价目表给一个通道算价；没有对应价格返回 NaN。 */
    static double price(JsonNode table,Channel c,String resolution,int seconds,int refVideoSeconds){
        JsonNode m=null;for(JsonNode x:table)if(c.name().equals(x.path("model_name").asText())){m=x;break;}
        if(m==null)return Double.NaN;
        String ref=refVideoSeconds>0?"with":"none";
        JsonNode cond=m.path("conditional_prices");
        if(cond.isArray()&&!cond.isEmpty()){
            JsonNode best=null;
            for(JsonNode p:cond){
                JsonNode k=p.path("conditions");
                if(k.has("resolution")&&!resolution.equals(k.path("resolution").asText()))continue;
                if(k.has("video-reference")&&!ref.equals(k.path("video-reference").asText()))continue;
                best=p;break;
            }
            if(best==null)return Double.NaN;
            double unit=best.path("price").asDouble(Double.NaN);
            return "second".equals(best.path("unit").asText())?unit*(seconds+(c.billRefVideo()?refVideoSeconds:0)):unit;
        }
        double base=m.path("model_price").asDouble(Double.NaN);
        return m.path("quota_type").asInt(1)==2?base*(seconds+(c.billRefVideo()?refVideoSeconds:0)):base;
    }

    private JsonNode table(){
        long now=System.currentTimeMillis();
        if(cache!=null&&now-cachedAt<600_000)return cache;
        try{
            if(root.isBlank())return cache;
            var r=http.send(HttpRequest.newBuilder(URI.create(root+"/api/pricing")).timeout(Duration.ofSeconds(15)).header("Authorization","Bearer "+key).GET().build(),HttpResponse.BodyHandlers.ofString());
            JsonNode d=r.statusCode()==200?json.readTree(r.body()).path("data"):null;
            if(d!=null&&d.isArray()&&!d.isEmpty()){cache=d;cachedAt=now;}
        }catch(Exception e){org.slf4j.LoggerFactory.getLogger(VideoPricing.class).warn("读取网关价目表失败，沿用上次的价格：{}",e.getClass().getSimpleName());}
        return cache;
    }
    /** 测试用：直接塞价目表 */
    void use(JsonNode table){cache=table;cachedAt=System.currentTimeMillis();}
}
