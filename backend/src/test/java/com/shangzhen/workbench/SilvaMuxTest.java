package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.assertj.core.api.Assertions.*;

class SilvaMuxTest {
    @Test void arkSubmissionAndPollingUseTheRightProtocolAndRejectUntrustedDownloads() throws Exception {
        var json=new ObjectMapper();var body=new AtomicReference<String>();
        var state=new AtomicReference<>("running");var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/api/v3/contents/generations/tasks",e->{
            assertThat(e.getRequestHeaders().getFirst("Authorization")).isEqualTo("Bearer test-key");
            String result;
            if(e.getRequestMethod().equals("POST")){body.set(new String(e.getRequestBody().readAllBytes(),StandardCharsets.UTF_8));result="{\"id\":\"task-1\"}";}
            else result="{\"status\":\""+state.get()+"\",\"content\":{\"video_url\":\"https://untrusted.invalid/clip.mp4\"}}";
            byte[] bytes=result.getBytes(StandardCharsets.UTF_8);e.getResponseHeaders().set("Content-Type","application/json");e.sendResponseHeaders(200,bytes.length);e.getResponseBody().write(bytes);e.close();
        });server.start();
        try {
            var client=new VideoApiClient(RestClient.builder(),json,"http://127.0.0.1:"+server.getAddress().getPort()+"/api/v3","test-key","doubao-seedance-2-0-260128","480x854",true);
            assertThat(client.submit("展示鞋子",4,List.of("data:image/jpeg;base64,AQI="),"480p","9:16")).isEqualTo("task-1");
            var payload=json.readTree(body.get());assertThat(payload.path("model").asText()).isEqualTo("doubao-seedance-2-0-260128");
            assertThat(payload.path("content").path(1).path("role").asText()).isEqualTo("reference_image");
            assertThat(payload.path("generate_audio").asBoolean()).isFalse();assertThat(payload.has("referenceImages")).isFalse();
            assertThat(client.status("task-1").status()).isEqualTo("in_progress");state.set("succeeded");assertThat(client.status("task-1").status()).isEqualTo("completed");
            assertThatThrownBy(()->client.download("task-1")).hasMessageContaining("下载域名");
            assertThatThrownBy(()->client.submit("展示鞋子",16,List.of("https://example.com/p.jpg"),"480p","9:16")).hasMessageContaining("4至15秒");
        } finally {server.stop(0);}
    }

    @Test void imageAndVideoMessagesAndInterruptedStreamsAreHandledWithoutRetry() throws Exception {
        var json=new ObjectMapper();var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);var finish=new AtomicReference<>("stop");
        server.createContext("/api/v1/chat/completions",e->{
            var payload=json.readTree(e.getRequestBody());assertThat(payload.path("messages").path(0).path("content").path(1).path("type").asText()).isEqualTo("image_url");
            byte[] bytes=("data: {\"choices\":[{\"delta\":{\"content\":\"鞋面\"}}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\""+finish.get()+"\"}]}\n\n").getBytes(StandardCharsets.UTF_8);
            e.getResponseHeaders().set("Content-Type","text/event-stream");e.sendResponseHeaders(200,bytes.length);e.getResponseBody().write(bytes);e.close();
        });server.start();
        try {
            var parts=SilvaMuxChat.parts(List.of(Map.of("text","分析商品"),Map.of("inlineData",Map.of("mimeType","image/jpeg","data","AQI="))));
            var req=SilvaMuxChat.request(json,"http://127.0.0.1:"+server.getAddress().getPort()+"/api","test-key","doubao-seed-2-1-pro-260628",parts,true);
            assertThat(GeminiTextStream.generate(HttpClient.newHttpClient(),req,json,Duration.ofSeconds(3),x->{})).isEqualTo("鞋面");
            finish.set("length");assertThatThrownBy(()->GeminiTextStream.generate(HttpClient.newHttpClient(),req,json,Duration.ofSeconds(3),x->{})).hasMessageContaining("未完整结束");
            assertThatThrownBy(()->SilvaMuxChat.text(json.readTree("{\"choices\":[{\"finish_reason\":\"length\"}]}"))).hasMessageContaining("未完整结束");
        } finally {server.stop(0);}
    }
}
