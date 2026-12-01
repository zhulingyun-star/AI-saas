package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.shangzhen.workbench.generation.task.TaskRunner;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 默认解析器：把旧分镜解析(reference_storyboards)的已完成报告转换为契约 structure/style；无报告且未配置模型时 FAILED。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:refdefault;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/refdefault-media","app.worker-delay=3600000","app.storyboard.poll-delay=3600000","app.product-analysis.poll-delay=3600000","app.task-runner.delay-ms=3600000","app.task-runner.backoff-ms=0","app.ai.mode=local"})
@AutoConfigureMockMvc
class ReferenceDefaultAnalyzerTest {
    @Autowired Store s;@Autowired MockMvc mvc;@Autowired TaskRunner runner;

    @Test void convertsLegacyStoryboardReportAndFailsCleanlyWithoutModel() throws Exception {
        String client=Store.id(),done=Store.id(),empty=Store.id(),base="/api/clients/"+client;
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","默认解析","美妆",Store.now());
        for(String id:new String[]{done,empty}) s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,client,id+".mp4","REFERENCE","","","video/mp4",4,id+".mp4","{}",Store.now());
        s.db.update("INSERT INTO reference_storyboards(client_id,asset_id,status,revision,report_json,updated_at) VALUES(?,?,'COMPLETED',3,?,?)",client,done,ReferenceAnalysisTest.REPORT.strip(),Store.now());
        mvc.perform(post(base+"/references/"+done+"/analyze").with(user("admin")).with(csrf())).andExpect(status().isAccepted());
        runner.runOnce();
        JsonNode a=s.json.readTree(mvc.perform(get(base+"/references/"+done+"/analysis").with(user("admin"))).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(a.path("status").asText()).isEqualTo("READY");
        var st=a.path("structure");
        assertThat(st.path("shotCount").asInt()).isEqualTo(2);assertThat(st.path("durationSec").asDouble()).isEqualTo(10.0);
        assertThat(st.path("rhythm").asText()).contains("慢节奏");
        assertThat(st.path("shots").get(0).path("camera").asText()).isEqualTo("俯拍特写");assertThat(st.path("shots").get(1).path("camera").asText("")).isEmpty();
        assertThat(st.path("shots").get(0).path("thumbUrl").asText()).contains("/storyboard/thumbnail");
        assertThat(a.path("style").path("detected").asText()).isEqualTo("REALISTIC");assertThat(a.path("style").path("description").asText()).contains("痛点开场");
        // 无报告 + 未配置读片模型 → 不可重试地 FAILED
        mvc.perform(post(base+"/references/"+empty+"/analyze").with(user("admin")).with(csrf())).andExpect(status().isAccepted());
        runner.runOnce();
        JsonNode f=s.json.readTree(mvc.perform(get(base+"/references/"+empty+"/analysis").with(user("admin"))).andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
        assertThat(f.path("status").asText()).isEqualTo("FAILED");assertThat(f.path("error").asText()).contains("读片模型");
    }
}
