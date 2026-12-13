package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.*;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.util.*;

/** SilvaMux's OpenAI-compatible text, image and video messages. */
final class SilvaMuxChat {
    /** 豆包、GPT 走 OpenAI 兼容的 /chat/completions；其余（gemini 等）走 Gemini 原生接口。 */
    static boolean supports(String model) { String m=model.toLowerCase(Locale.ROOT); return m.startsWith("doubao-")||m.startsWith("gpt-"); }

    static HttpRequest request(ObjectMapper json,String url,String key,String model,List<?> content,boolean stream) throws Exception {
        String endpoint=url.replaceAll("/+$","");
        endpoint+=endpoint.endsWith("/v1")?"/chat/completions":"/v1/chat/completions";
        return HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(300))
            .header("Authorization","Bearer "+key).header("Content-Type","application/json")
            .header("Accept",stream?"text/event-stream":"application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(AiTuning.openAi(Map.of("model",model,"stream",stream,"max_tokens",6500,"messages",List.of(Map.of("role","user","content",content))))))).build();
    }

    static List<Object> parts(List<Object> parts) {
        List<Object> result=new ArrayList<>();
        for(Object value:parts) {
            Map<?,?> part=(Map<?,?>)value;
            if(part.containsKey("text")) result.add(Map.of("type","text","text",part.get("text")));
            if(part.get("inlineData") instanceof Map<?,?> data) result.add(Map.of("type","image_url","image_url",Map.of("url","data:"+data.get("mimeType")+";base64,"+data.get("data"))));
        }
        return result;
    }

    static String text(JsonNode root) {
        JsonNode choice=root.path("choices").path(0);
        if(!choice.path("finish_reason").asText().equals("stop")) throw new IllegalStateException("模型输出未完整结束；旧结果保留");
        String result=choice.path("message").path("content").asText();
        if(result.isBlank())throw new IllegalStateException("模型返回空内容");
        return result;
    }

    static String jsonText(String text) {
        int a=text.indexOf('{'),b=text.lastIndexOf('}');
        if(a<0||b<a)throw new IllegalStateException("模型返回格式无效");
        return text.substring(a,b+1);
    }
}
