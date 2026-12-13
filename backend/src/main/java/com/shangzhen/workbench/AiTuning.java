package com.shangzhen.workbench;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 模型推理强度。不配就不发这个参数（服务商默认），配了才加到请求里：
 * app.ai.reasoning-effort —— OpenAI 兼容请求的 reasoning_effort（low / medium / high）；
 * app.ai.video-thinking-level —— 读参考视频（Gemini 原生接口）的 thinkingConfig.thinkingLevel（low / high）。
 */
@Component
class AiTuning {
    private static volatile String reasoningEffort="",videoThinkingLevel="";

    AiTuning(@Value("${app.ai.reasoning-effort:}") String effort,@Value("${app.ai.video-thinking-level:}") String thinking) {
        reasoningEffort=effort.trim();videoThinkingLevel=thinking.trim();
    }

    /** OpenAI 兼容请求体加上 reasoning_effort。 */
    static Map<String,Object> openAi(Map<String,Object> body) {
        if(reasoningEffort.isEmpty()) return body;
        Map<String,Object> out=new LinkedHashMap<>(body);out.put("reasoning_effort",reasoningEffort);return out;
    }

    /** Gemini generationConfig 加上 thinkingConfig。 */
    static Map<String,Object> videoGemini(Map<String,Object> generationConfig) {
        if(videoThinkingLevel.isEmpty()) return generationConfig;
        Map<String,Object> out=new LinkedHashMap<>(generationConfig);out.put("thinkingConfig",Map.of("thinkingLevel",videoThinkingLevel));return out;
    }
}
