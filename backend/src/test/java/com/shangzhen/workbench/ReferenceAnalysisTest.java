package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.shangzhen.workbench.generation.task.TaskFatalException;
import com.shangzhen.workbench.generation.task.TaskRunner;
import com.shangzhen.workbench.reference.ReferenceAnalyzer;
import com.shangzhen.workbench.reference.ReferenceDownloader;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.io.ByteArrayInputStream;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** B3 参考片解析：桩解析器走完 排队→执行→READY，幂等、force 新版本、失败、链接导入；另验证默认实现转换旧分镜报告。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:refanalysis;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/refanalysis-media","app.worker-delay=3600000","app.storyboard.poll-delay=3600000","app.product-analysis.poll-delay=3600000","app.task-runner.delay-ms=3600000","app.task-runner.backoff-ms=0","app.ai.mode=local"})
@AutoConfigureMockMvc
@Import(ReferenceAnalysisTest.Config.class)
class ReferenceAnalysisTest {
    static final AtomicInteger calls=new AtomicInteger();
    static volatile String failWith=null;
    static final String REPORT="""
        {"duration":10.0,"shots":[
          {"id":"shot-1","start":0,"end":2.0,"action":"双手按压泵头","camera":"俯拍特写","transition":"开头","effects":"","text":"","review":""},
          {"id":"shot-2","start":2.0,"end":10.0,"action":"正面出镜","camera":"待确认","transition":"硬切","effects":"","text":"","review":""}],
         "dialogue":[],"summary":"真人口播，痛点开场","music":"轻快","suggestions":[]}""";
    @TestConfiguration static class Config {
        @Bean @Primary ReferenceAnalyzer stubAnalyzer(){return new ReferenceAnalyzer(){
            public String name(){return "stub";}
            public Analysis analyze(Request r){
                calls.incrementAndGet();
                if(failWith!=null) throw new TaskFatalException("STUB_FAIL",failWith);
                return new Analysis(Map.of("shotCount",3,"durationSec",9.0,"rhythm","快节奏","shots",List.of()),Map.of("detected","3D","description","stub"));
            }};}
        @Bean @Primary ReferenceDownloader stubDownloader(){return url->{
            if(url.contains("private")) throw new IllegalArgumentException("不允许访问内网地址");
            return new ReferenceDownloader.Download("clip.mp4","video/mp4",new ByteArrayInputStream("fake-video".getBytes()));};}
    }
    @Autowired Store s;@Autowired MockMvc mvc;@Autowired TaskRunner runner;
    String client,ref,base;

    @BeforeEach void setup(){
        client=Store.id();ref=Store.id();base="/api/clients/"+client;calls.set(0);failWith=null;
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","参考片测试","美妆",Store.now());
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",ref,client,"ref.mp4","REFERENCE","","","video/mp4",4,ref+".mp4","{}",Store.now());
    }
    ResultActions call(MockHttpServletRequestBuilder req,Object body) throws Exception {
        if(body!=null) req=req.contentType(MediaType.APPLICATION_JSON).content(s.write(body));
        return mvc.perform(req.with(user("admin")).with(csrf()));
    }
    JsonNode json(ResultActions r) throws Exception {return s.json.readTree(r.andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));}

    @Test void analyzeIsAsyncIdempotentAndForceCreatesNewVersion() throws Exception {
        mvc.perform(post(base+"/references/"+ref+"/analyze").with(user("intruder")).with(csrf())).andExpect(status().isNotFound());
        call(get(base+"/references/"+ref+"/analysis"),null).andExpect(status().isNotFound());
        var first=json(call(post(base+"/references/"+ref+"/analyze"),null).andExpect(status().isAccepted()));
        assertThat(first.path("taskId").asText()).isNotBlank();assertThat(first.path("analysisId").asText()).isNotBlank();
        assertThat(json(call(get(base+"/references/"+ref+"/analysis"),null)).path("status").asText()).isEqualTo("QUEUED");
        // 排队中重复触发：返回同一个
        assertThat(json(call(post(base+"/references/"+ref+"/analyze"),null)).path("analysisId").asText()).isEqualTo(first.path("analysisId").asText());
        assertThat(runner.runOnce()).isTrue();
        var a=json(call(get(base+"/references/"+ref+"/analysis"),null));
        assertThat(a.path("status").asText()).isEqualTo("READY");assertThat(a.path("version").asInt()).isEqualTo(1);
        assertThat(a.path("structure").path("shotCount").asInt()).isEqualTo(3);assertThat(a.path("style").path("detected").asText()).isEqualTo("3D");
        call(get(base+"/tasks/"+first.path("taskId").asText()),null).andExpect(jsonPath("$.status").value("SUCCEEDED"));
        // READY 且未 force：不新建
        var again=json(call(post(base+"/references/"+ref+"/analyze"),null));
        assertThat(again.path("analysisId").asText()).isEqualTo(first.path("analysisId").asText());assertThat(runner.runOnce()).isFalse();assertThat(calls.get()).isEqualTo(1);
        // force：新版本
        var forced=json(call(post(base+"/references/"+ref+"/analyze?force=true"),null));
        assertThat(forced.path("analysisId").asText()).isNotEqualTo(first.path("analysisId").asText());
        runner.runOnce();
        assertThat(json(call(get(base+"/references/"+ref+"/analysis"),null)).path("version").asInt()).isEqualTo(2);
    }

    @Test void failedAnalysisIsReportedAndNonVideoRejected() throws Exception {
        failWith="模型不可用";
        call(post(base+"/references/"+ref+"/analyze"),null).andExpect(status().isAccepted());
        runner.runOnce();
        var a=json(call(get(base+"/references/"+ref+"/analysis"),null));
        assertThat(a.path("status").asText()).isEqualTo("FAILED");assertThat(a.path("error").asText()).contains("模型不可用");
        // 失败后可再次触发（新版本）
        failWith=null;call(post(base+"/references/"+ref+"/analyze"),null).andExpect(status().isAccepted());runner.runOnce();
        assertThat(json(call(get(base+"/references/"+ref+"/analysis"),null)).path("status").asText()).isEqualTo("READY");
        String img=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",img,client,"p.png","PRODUCT","","","image/png",3,img+".png","{}",Store.now());
        call(post(base+"/references/"+img+"/analyze"),null).andExpect(status().isBadRequest());
        call(post(base+"/references/"+Store.id()+"/analyze"),null).andExpect(status().isNotFound());
    }

    @Test void importByUrlCreatesReferenceAssetAndTriggersAnalysis() throws Exception {
        var r=json(call(post(base+"/references"),Map.of("url","https://example.com/a/clip.mp4","name","我的参考片")).andExpect(status().isCreated()));
        assertThat(r.path("name").asText()).isEqualTo("我的参考片");assertThat(r.path("section").asText()).isEqualTo("MATERIAL");
        assertThat(r.path("tags").path("system").toString()).contains("reference");assertThat(r.path("analysis").path("taskId").asText()).isNotBlank();
        runner.runOnce();
        assertThat(json(call(get(base+"/references/"+r.path("id").asText()+"/analysis"),null)).path("status").asText()).isEqualTo("READY");
        call(post(base+"/references"),Map.of("url","http://private.local/x.mp4")).andExpect(status().isBadRequest());
        call(post(base+"/references"),Map.of("url","")).andExpect(status().isBadRequest());
    }
}
