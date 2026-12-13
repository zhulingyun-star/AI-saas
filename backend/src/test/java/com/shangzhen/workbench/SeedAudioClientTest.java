package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

/** Seed Audio 1.5 客户端：本机模拟网关，不发真实请求。 */
class SeedAudioClientTest {
    static HttpServer server;static final List<Map<String,String>> seen=Collections.synchronizedList(new ArrayList<>());
    static final ObjectMapper json=new ObjectMapper();

    @BeforeAll static void start() throws Exception {
        server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/v1/audio/generations",e->{
            String body=new String(e.getRequestBody().readAllBytes(),StandardCharsets.UTF_8),path=e.getRequestURI().getPath();
            seen.add(Map.of("method",e.getRequestMethod(),"path",path,"body",body,"auth",String.valueOf(e.getRequestHeaders().getFirst("Authorization")),"idem",String.valueOf(e.getRequestHeaders().getFirst("Idempotency-Key"))));
            String out=e.getRequestMethod().equals("POST")?"{\"id\":\"aud_123\",\"status\":\"queued\"}"
                :"{\"id\":\"aud_123\",\"status\":\"completed\",\"data\":[{\"url\":\"https://cdn.example/a.mp3?sig=1\"}],\"billing\":{\"status\":\"settled\",\"amount\":0.0357,\"usage\":{\"quantity\":3,\"unit\":\"second\"}}}";
            byte[] b=out.getBytes(StandardCharsets.UTF_8);e.sendResponseHeaders(e.getRequestMethod().equals("POST")?202:200,b.length);e.getResponseBody().write(b);e.close();
        });
        server.start();
    }
    @AfterAll static void stop(){server.stop(0);}
    SeedAudioClient client(boolean enabled){return new SeedAudioClient(json,"http://127.0.0.1:"+server.getAddress().getPort()+"/v1","sk-test","seed-audio-1.5",enabled);}

    @Test void readingRequestOmitsMaterialFieldsAndSendsIdempotencyKey() throws Exception {
        seen.clear();
        String id=client(true).submit(SeedAudioClient.Request.reading("雪停了，我们出发吧。","6954271730848240136"),"job-0001-abcd");
        assertThat(id).isEqualTo("aud_123");
        var req=seen.get(0);assertThat(req.get("auth")).isEqualTo("Bearer sk-test");assertThat(req.get("idem")).isEqualTo("job-0001-abcd");
        JsonNode b=json.readTree(req.get("body"));
        assertThat(b.path("model").asText()).isEqualTo("seed-audio-1.5");assertThat(b.path("scenario").asText()).isEqualTo("text-reading");
        assertThat(b.path("voice_id").isTextual()).as("音色 ID 必须是字符串").isTrue();
        assertThat(b.has("image_urls")||b.has("video_urls")||b.has("audio_urls")).as("朗读请求省略素材字段（包括空数组）").isFalse();
    }

    @Test void dubbingCarriesVideoAndStatusIsParsed() throws Exception {
        seen.clear();var c=client(true);
        c.submit(SeedAudioClient.Request.dubbing("配合回头动作，平静地说：雪停了。",List.of("https://x.example/scene.mp4"),List.of()),"job-0002-abcd");
        JsonNode b=json.readTree(seen.get(0).get("body"));
        assertThat(b.path("video_urls").get(0).asText()).isEqualTo("https://x.example/scene.mp4");assertThat(b.has("audio_urls")).isFalse();assertThat(b.has("voice_id")).isFalse();
        var st=c.status("aud_123");
        assertThat(st.done()).isTrue();assertThat(st.url()).isEqualTo("https://cdn.example/a.mp3?sig=1");assertThat(st.billedSeconds()).isEqualTo(3);assertThat(st.amount()).isEqualTo(0.0357);
    }

    @Test void validatesBeforeSending(){
        var c=client(true);seen.clear();
        assertThatThrownBy(()->c.submit(SeedAudioClient.Request.reading("x".repeat(301),"1"),"job-0003-abcd")).hasMessageContaining("300");
        assertThatThrownBy(()->c.submit(SeedAudioClient.Request.reading("你好",""),"job-0004-abcd")).hasMessageContaining("音色");
        assertThatThrownBy(()->c.submit(new SeedAudioClient.Request(SeedAudioClient.DUBBING,"说",null,List.of("https://a/1.png"),List.of("https://a/1.mp4"),List.of()),"job-0005-abcd")).hasMessageContaining("参考图");
        assertThatThrownBy(()->c.submit(SeedAudioClient.Request.reading("你好","1"),"short")).hasMessageContaining("幂等键");
        assertThatThrownBy(()->client(false).submit(SeedAudioClient.Request.reading("你好","1"),"job-0006-abcd")).hasMessageContaining("未启用");
        assertThat(seen).as("校验不过的请求一律不发出").isEmpty();
    }
}
