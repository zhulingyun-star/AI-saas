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
 * 豆包 Seed Audio 1.5（Megaviews 网关，异步音频接口）：文本朗读 text-reading、多模态配音 omni-dubbing，结果为 MP3。
 * 2026-12-13 只接入、还没接到任何业务流程；app.audio.enabled 默认 false。
 * 计费：按输出音频秒数，带参考视频的档位更贵（见网关 /api/pricing）。
 */
@Component
public class SeedAudioClient {
    public static final String READING="text-reading",DUBBING="omni-dubbing";
    private final ObjectMapper json;
    private final String base,key,model;
    private final boolean enabled;
    private final HttpClient http;

    public SeedAudioClient(ObjectMapper json,
            @Value("${app.audio.base-url:${app.video.base-url:}}") String base,
            @Value("${app.audio.api-key:${app.video.api-key:}}") String key,
            @Value("${app.audio.model:seed-audio-1.5}") String model,
            @Value("${app.audio.enabled:false}") boolean enabled) {
        this.json=json;this.base=base.replaceAll("/+$","");this.key=key;this.model=model;
        this.enabled=enabled&&!key.isBlank()&&!this.base.isBlank();
        this.http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).followRedirects(HttpClient.Redirect.NORMAL).build();
    }

    public boolean enabled(){return enabled;}
    public String model(){return model;}

    /** 一次生成的输入。朗读：prompt 是正文（≤300 字）且必须有 voiceId，不能带素材；配音：prompt 是指令+台词（≤10000 字）。 */
    public record Request(String scenario,String prompt,String voiceId,List<String> imageUrls,List<String> videoUrls,List<String> audioUrls) {
        public static Request reading(String text,String voiceId){return new Request(READING,text,voiceId,List.of(),List.of(),List.of());}
        public static Request dubbing(String prompt,List<String> videoUrls,List<String> audioUrls){return new Request(DUBBING,prompt,null,List.of(),videoUrls,audioUrls);}
    }
    public record Status(String status,String url,String error,double billedSeconds,double amount) {
        public boolean done(){return status.equals("completed");}
        public boolean failed(){return status.equals("failed");}
    }

    /** 校验并组装请求体（按网关文档：素材字段为空时整个省略）。 */
    Map<String,Object> body(Request r){
        if(r==null||r.prompt()==null||r.prompt().isBlank())throw Store.bad("音频生成需要文字");
        List<String> img=list(r.imageUrls()),vid=list(r.videoUrls()),aud=list(r.audioUrls());
        Map<String,Object> b=new LinkedHashMap<>();b.put("model",model);b.put("scenario",r.scenario());b.put("prompt",r.prompt());
        if(READING.equals(r.scenario())){
            if(r.prompt().length()>300)throw Store.bad("朗读正文最多 300 字");
            if(r.voiceId()==null||r.voiceId().isBlank())throw Store.bad("朗读需要选择音色");
            if(!img.isEmpty()||!vid.isEmpty()||!aud.isEmpty())throw Store.bad("朗读不能带参考素材");
            b.put("voice_id",r.voiceId());
        }else if(DUBBING.equals(r.scenario())){
            if(r.prompt().length()>10000)throw Store.bad("配音指令和台词最多 10000 字");
            if(img.size()>1||vid.size()>1||aud.size()>6)throw Store.bad("配音最多 1 张参考图、1 段参考视频、6 段参考音频");
            if(!img.isEmpty()&&(!vid.isEmpty()||!aud.isEmpty()))throw Store.bad("用参考图时不能同时带视频或音频");
            for(String u:concat(img,vid,aud))if(!u.startsWith("https://")&&!u.startsWith("http://"))throw Store.bad("参考素材必须是可公开读取的 http(s) 地址");
            if(r.voiceId()!=null&&!r.voiceId().isBlank())b.put("voice_id",r.voiceId());
            if(!img.isEmpty())b.put("image_urls",img);
            if(!vid.isEmpty())b.put("video_urls",vid);
            if(!aud.isEmpty())b.put("audio_urls",aud);
        }else throw Store.bad("音频场景只能是 text-reading 或 omni-dubbing");
        return b;
    }

    /** 提交任务，返回网关任务号（aud_…）。idempotencyKey 由调用方生成并保存：网络超时时用同一个键和同一请求重试，不会重复扣费。 */
    public String submit(Request r,String idempotencyKey) throws Exception {
        if(!enabled)throw new IllegalStateException("音频模型未启用");
        if(idempotencyKey==null||!idempotencyKey.matches("[\\x21-\\x7e]{8,128}"))throw Store.bad("幂等键须为 8–128 个可见 ASCII 字符");
        HttpRequest req=HttpRequest.newBuilder(URI.create(base+"/audio/generations")).timeout(Duration.ofSeconds(60))
            .header("Authorization","Bearer "+key).header("Content-Type","application/json").header("Idempotency-Key",idempotencyKey)
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body(r)))).build();
        HttpResponse<String> res=http.send(req,HttpResponse.BodyHandlers.ofString());
        if(res.statusCode()<200||res.statusCode()>=300)throw new IllegalStateException("音频接口返回 HTTP "+res.statusCode()+reason(res.body()));
        JsonNode root=json.readTree(res.body());
        String id=root.path("id").asText(root.path("data").path("id").asText(""));
        if(id.isBlank())throw new IllegalStateException("音频接口没有返回任务编号");
        return id;
    }

    public Status status(String id) throws Exception {
        HttpRequest req=HttpRequest.newBuilder(URI.create(base+"/audio/generations/"+java.net.URLEncoder.encode(id,java.nio.charset.StandardCharsets.UTF_8)))
            .timeout(Duration.ofSeconds(30)).header("Authorization","Bearer "+key).GET().build();
        HttpResponse<String> res=http.send(req,HttpResponse.BodyHandlers.ofString());
        if(res.statusCode()!=200)throw new IllegalStateException("查询音频任务返回 HTTP "+res.statusCode()+reason(res.body()));
        JsonNode t=json.readTree(res.body());
        String url=t.path("data").path(0).path("url").asText("");
        if(url.isBlank())url=t.path("result").path("audios").path(0).path("url").asText("");
        JsonNode err=t.path("error");String error=err.isObject()?err.path("message").asText(err.toString()):err.asText("");
        return new Status(t.path("status").asText("").toLowerCase(Locale.ROOT),url,error,
            t.path("billing").path("usage").path("quantity").asDouble(0),t.path("billing").path("amount").asDouble(0));
    }

    /** 下载完成的 MP3（链接自完成起保留 3 天，会重定向）。 */
    public byte[] download(String url) throws Exception {
        URI u=URI.create(url);if(!"https".equals(u.getScheme()))throw new IllegalStateException("音频下载地址无效");
        HttpResponse<byte[]> res=http.send(HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(120)).GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        if(res.statusCode()!=200||res.body().length<4)throw new IllegalStateException("音频下载失败（HTTP "+res.statusCode()+"）");
        return res.body();
    }

    private static List<String> list(List<String> x){return x==null?List.of():x.stream().filter(v->v!=null&&!v.isBlank()).toList();}
    @SafeVarargs private static List<String> concat(List<String>... xs){List<String> out=new ArrayList<>();for(var x:xs)out.addAll(x);return out;}
    private static String reason(String body){
        if(body==null||body.isBlank())return "";String t=body.replaceAll("\\s+"," ").trim();return "（"+(t.length()>200?t.substring(0,200)+"…":t)+"）";
    }
}
