package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import java.util.*;

@Component
public class VideoApiClient {
    private final RestClient http;
    private final ObjectMapper json;
    private final String model;
    private final String size;
    private final boolean enabled;
    private final List<String> models;

    /** 只用一个出片模型（测试和旧配置用）。 */
    public VideoApiClient(RestClient.Builder builder, ObjectMapper json,String baseUrl,String key,String model,String size,boolean enabled) {
        this(builder,json,baseUrl,key,model,size,enabled,"");
    }

    @org.springframework.beans.factory.annotation.Autowired
    public VideoApiClient(RestClient.Builder builder, ObjectMapper json,
                          @Value("${app.video.base-url}") String baseUrl,
                          @Value("${app.video.api-key}") String key,
                          @Value("${app.video.model}") String model,
                          @Value("${app.video.size}") String size,
                          @Value("${app.video.enabled:false}") boolean enabled,
                          @Value("${app.video.models:}") String models) {
        this.json = json;
        this.model = model;
        this.size = size;
        this.enabled = enabled && !key.isBlank();
        List<String> chain=new ArrayList<>();
        for(String m:models.split(","))if(!m.isBlank()&&!chain.contains(m.trim()))chain.add(m.trim());
        this.models=chain.isEmpty()?List.of(model):List.copyOf(chain);
        this.http = builder.baseUrl(trimSlash(baseUrl)).defaultHeader("Authorization", "Bearer " + key)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE).build();
    }

    public boolean enabled() { return enabled; }
    /** Happy Wan 系列的出片模型顺序：第一个失败（拒绝受理或生成失败）就换下一个。app.video.models 逗号分隔，不配就只用 app.video.model。 */
    public List<String> models() { return models; }
    @org.springframework.beans.factory.annotation.Autowired(required=false) VideoPricing pricing;

    /**
     * 这条片要按顺序尝试的通道（不带清晰度后缀）。happy-wan：固定顺序（app.video.models）；
     * seedance-2.5：能做这条片的通道按实时价格从便宜到贵。
     */
    public List<String> route(String family,String resolution,int seconds,int refVideoSeconds) {
        if(!VideoModels.SEEDANCE.equals(family)) return models;
        if(pricing!=null) return pricing.rank(resolution,seconds,refVideoSeconds).stream().map(VideoPricing.Quote::channel).toList();
        return VideoPricing.FALLBACK.stream().filter(n->VideoPricing.CHANNELS.stream().anyMatch(c->c.name().equals(n)&&c.fits(resolution,seconds,refVideoSeconds))).toList();
    }
    /** 提交给网关的模型名：通道表里写明不带后缀的照原名，其余补上清晰度后缀（happy-wan-prime → happy-wan-prime-720p）。 */
    static String submitName(String model,String resolution) {
        String base=model.replaceFirst("-(480p|720p|1080p)$","");
        for(var c:VideoPricing.CHANNELS)if(c.name().equals(base))return c.submitName(resolution);
        return base+"-"+resolution;
    }
    /** 给人看的模型说明，例如「happy-wan-prime（失败改用 happy-wan）」。 */
    public String model() { return models.size()<2?models.get(0):models.get(0)+"（失败改用 "+String.join("、",models.subList(1,models.size()))+"）"; }
    public boolean acceptsInlineImages() { return model.startsWith("doubao-seedance-"); }
    private String tasksPath() { return acceptsInlineImages()?"/contents/generations/tasks":"/videos"; }
    public void validateOutput(int seconds,String resolution) {
        if(acceptsInlineImages()&&(seconds<4||seconds>15||!"480p".equals(resolution)))throw Store.bad("SilvaMux 当前接入支持4至15秒、480p视频");
    }

    public String defaultResolution(){return size.startsWith("480")?"480p":size.startsWith("1080")?"1080p":"720p";}
    public String submit(String prompt, int seconds, List<String> references,String resolution,String ratio) {
        return submit(models.get(0),prompt,seconds,references,resolution,ratio);
    }
    /** 用指定模型提交（模型名不带清晰度后缀，提交时按清晰度补上，如 happy-wan-prime → happy-wan-prime-720p）。 */
    public String submit(String model,String prompt, int seconds, List<String> references,String resolution,String ratio) {
        validateOutput(seconds,resolution);
        int max=acceptsInlineImages()?30:VideoModels.maxSeconds(VideoModels.familyOfModel(model));
        if(seconds<4||seconds>max)throw Store.bad("视频生成支持4至"+max+"秒");
        if(prompt==null||prompt.isBlank()||prompt.length()>5000)throw Store.bad("视频提示词须为1至5000字");
        if(!Set.of("480p","720p","1080p").contains(resolution))throw Store.bad("视频清晰度无效");
        if(!Set.of("9:16","16:9").contains(ratio))throw Store.bad("视频画幅无效");
        if(references==null||references.isEmpty()||references.size()>30)throw Store.bad("请提供1至30张商品参考图");
        for(String ref:references){if(acceptsInlineImages()&&ref.matches("data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+"))continue;java.net.URI uri;try{uri=java.net.URI.create(ref);}catch(Exception e){throw Store.bad("商品参考图链接无效");}if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null)throw Store.bad("视频通道要求HTTPS商品图片链接，不接受Base64");}
        Map<String,Object> body=new LinkedHashMap<>();body.put("model",submitName(model,resolution));
        body.put("prompt",prompt);body.put("duration",seconds);body.put("ratio",ratio);body.put("resolution",resolution);body.put("referenceImages",references);
        if(acceptsInlineImages()) {
            List<Object> content=new ArrayList<>();content.add(Map.of("type","text","text",prompt));
            for(String ref:references)content.add(Map.of("type","image_url","role","reference_image","image_url",Map.of("url",ref)));
            body.clear();body.put("model",model);body.put("content",content);body.put("duration",seconds);body.put("ratio",ratio);body.put("resolution",resolution);body.put("generate_audio",false);
        }
        JsonNode response = http.post().uri(tasksPath()).contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(JsonNode.class);
        JsonNode root=response==null?null:response.has("data")&&response.path("data").isObject()?response.path("data"):response;
        String id = root == null ? null : text(root, "id");
        if((id==null||id.isBlank())&&root!=null)id=text(root,"task_id");
        if (id == null || id.isBlank()) throw new IllegalStateException("视频供应商没有返回任务编号");
        return id;
    }

    public VideoStatus status(String id) {
        JsonNode response = http.get().uri(tasksPath()+"/{id}", id).retrieve().body(JsonNode.class);
        if (response == null) throw new IllegalStateException("视频供应商返回了空任务状态");
        if(response.path("data").isObject())response=response.path("data");
        String status = text(response, "status");
        if("succeeded".equalsIgnoreCase(status))status="completed";
        if("running".equalsIgnoreCase(status))status="in_progress";
        if("expired".equalsIgnoreCase(status))status="failed";
        int progress = response.path("progress").asInt(status != null && status.equalsIgnoreCase("completed") ? 100 : 10);
        String error = response.path("error").isObject() ? text(response.path("error"), "message") : text(response, "error");
        return new VideoStatus(status == null ? "" : status.toLowerCase(), Math.max(0, Math.min(99, progress)), error);
    }

    public byte[] download(String id) {
        byte[] content;
        if(acceptsInlineImages()) {
            JsonNode task=http.get().uri(tasksPath()+"/{id}",id).retrieve().body(JsonNode.class);
            if(task==null||!"succeeded".equals(task.path("status").asText()))throw new IllegalStateException("视频任务尚未完成");
            java.net.URI result=java.net.URI.create(task.path("content").path("video_url").asText());
            if(!"https".equals(result.getScheme())||!"ark-acg-cn-beijing.tos-cn-beijing.volces.com".equals(result.getHost())||result.getUserInfo()!=null||(result.getPort()!=-1&&result.getPort()!=443))throw new IllegalStateException("供应商视频下载域名未获许可");
            content=RestClient.create().get().uri(result).retrieve().body(byte[].class);
        } else content=http.get().uri("/videos/{id}/content",id).retrieve().body(byte[].class);
        if (content == null || content.length < 12 || !new String(content,4,4,java.nio.charset.StandardCharsets.US_ASCII).equals("ftyp")) throw new IllegalStateException("视频供应商返回的不是MP4文件");
        return content;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    private static String trimSlash(String value) {
        return value.endsWith("/") ? value.substring(0, value.length() - 1) : value;
    }

    public record VideoStatus(String status, int progress, String error) {}
}
