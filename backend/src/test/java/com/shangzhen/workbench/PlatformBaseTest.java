package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.generation.ai.CostEstimator;
import com.shangzhen.workbench.generation.ai.ModelGateway;
import com.shangzhen.workbench.generation.task.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** B1：任务领取/重试/取消、估价、模型网关记录、错误体、设置与 /system。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:platform;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/platform-media","app.worker-delay=3600000","app.task-runner.delay-ms=3600000","app.task-runner.backoff-ms=0"})
@AutoConfigureMockMvc
@Import(PlatformBaseTest.Handlers.class)
class PlatformBaseTest {
    static final AtomicInteger flaky=new AtomicInteger();
    @TestConfiguration static class Handlers {
        @Bean TaskHandler okHandler(){return new TaskHandler(){public String type(){return TaskType.PLAN;}public Map<String,Object> run(TaskContext c){c.progress(50,"half");return Map.of("ok",true);}};}
        @Bean TaskHandler flakyHandler(){return new TaskHandler(){public String type(){return TaskType.STORYBOARD;}public Map<String,Object> run(TaskContext c){if(flaky.incrementAndGet()<3)throw new IllegalStateException("boom");return Map.of("n",flaky.get());}};}
        @Bean TaskHandler fatalHandler(){return new TaskHandler(){public String type(){return TaskType.PRODUCT_ANALYZE;}public Map<String,Object> run(TaskContext c){throw new TaskFatalException("BAD_INPUT","no retry");}};}
        @Bean TaskHandler alwaysFails(){return new TaskHandler(){public String type(){return TaskType.REFERENCE_ANALYZE;}public Map<String,Object> run(TaskContext c){throw new IllegalStateException("always");}};}
    }
    @Autowired MockMvc mvc; @Autowired Store s; @Autowired TaskService tasks; @Autowired TaskRunner runner;
    @Autowired CostEstimator costs; @Autowired ModelGateway gateway; @Autowired JdbcTemplate db;
    String client,other;

    @BeforeEach void setup(){
        client=Store.id();other=Store.id();flaky.set(0);
        db.update("DELETE FROM async_tasks");
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","平台测试","服饰",Store.now());
        if(s.db.queryForObject("SELECT COUNT(*) FROM app_users WHERE username=?",Integer.class,"nobody")==0) s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,revision) VALUES(?,?,?,?,?,?,?,0)","nobody","x","","ADMIN","ACTIVE","nobody",Store.now());
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",other,"nobody","他人客户","服饰",Store.now());
    }
    JsonNode json(ResultActions r) throws Exception {return s.json.readTree(r.andReturn().getResponse().getContentAsString());}

    @Test void taskRunsToSuccessWithProgress() throws Exception {
        String id=tasks.enqueue(client,TaskType.PLAN,"c1",Map.of("a",1));
        assertThat(runner.runOnce()).isTrue();
        var t=tasks.get(client,id);
        assertThat(t.status()).isEqualTo("SUCCEEDED"); assertThat(t.progress()).isEqualTo(100); assertThat(t.attempts()).isEqualTo(1);
        assertThat(runner.runOnce()).isFalse();
        var body=json(mvc.perform(get("/api/clients/"+client+"/tasks/"+id).with(user("admin"))).andExpect(status().isOk()));
        assertThat(body.get("status").asText()).isEqualTo("SUCCEEDED"); assertThat(body.get("creationId").asText()).isEqualTo("c1");
    }
    @Test void failedTaskRetriesWithBackoffThenSucceeds() {
        String id=tasks.enqueue(client,TaskType.STORYBOARD,null,Map.of());
        runner.runOnce(); assertThat(tasks.get(client,id).status()).isEqualTo("QUEUED"); assertThat(tasks.get(client,id).errorCode()).isEqualTo("TASK_FAILED");
        runner.runOnce(); assertThat(tasks.get(client,id).status()).isEqualTo("QUEUED");
        runner.runOnce(); var t=tasks.get(client,id);
        assertThat(t.status()).isEqualTo("SUCCEEDED"); assertThat(t.attempts()).isEqualTo(3); assertThat(t.errorCode()).isNull();
    }
    @Test void exceedingMaxAttemptsFailsAndManualRetryRequeues() throws Exception {
        String id=tasks.enqueue(client,TaskType.REFERENCE_ANALYZE,null,Map.of(),2);
        runner.runOnce(); runner.runOnce();
        var t=tasks.get(client,id); assertThat(t.status()).isEqualTo("FAILED"); assertThat(t.attempts()).isEqualTo(2);
        mvc.perform(post("/api/clients/"+client+"/tasks/"+id+"/retry").with(user("admin")).with(csrf())).andExpect(status().isAccepted()).andExpect(jsonPath("$.status").value("QUEUED"));
        assertThat(tasks.get(client,id).attempts()).isZero();
        mvc.perform(post("/api/clients/"+client+"/tasks/"+id+"/retry").with(user("admin")).with(csrf())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STAGE_INVALID"));
    }
    @Test void fatalErrorSkipsRetries() {
        String id=tasks.enqueue(client,TaskType.PRODUCT_ANALYZE,null,Map.of());
        runner.runOnce(); var t=tasks.get(client,id);
        assertThat(t.status()).isEqualTo("FAILED"); assertThat(t.errorCode()).isEqualTo("BAD_INPUT");
    }
    @Test void unknownTypeFailsWithoutHandler() {
        String id=tasks.enqueue(client,TaskType.RENDER,null,Map.of()); runner.runOnce();
        assertThat(tasks.get(client,id).errorCode()).isEqualTo("NO_HANDLER");
    }
    @Test void queuedTaskCanBeCanceledAndNotClaimed() throws Exception {
        String id=tasks.enqueue(client,TaskType.PLAN,null,Map.of());
        mvc.perform(post("/api/clients/"+client+"/tasks/"+id+"/cancel").with(user("admin")).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELED"));
        assertThat(runner.runOnce()).isFalse();
        mvc.perform(post("/api/clients/"+client+"/tasks/"+id+"/cancel").with(user("admin")).with(csrf())).andExpect(status().isConflict());
    }
    @Test void cancelDuringRunWinsOverSuccess() {
        String id=tasks.enqueue(client,TaskType.PLAN,null,Map.of());
        var claimed=tasks.claim("w",Store.now()).orElseThrow();
        tasks.cancel(client,id);
        assertThat(tasks.succeed(claimed.id(),Map.of())).isFalse();
        assertThat(tasks.get(client,id).status()).isEqualTo("CANCELED");
        assertThat(tasks.fail(claimed,"X","x",true,0)).isEqualTo("CANCELED");
    }
    @Test void claimIsExclusive() {
        tasks.enqueue(client,TaskType.PLAN,null,Map.of());
        assertThat(tasks.claim("a",Store.now())).isPresent(); assertThat(tasks.claim("b",Store.now())).isEmpty();
    }
    @Test void listFiltersAndAccessIsScoped() throws Exception {
        tasks.enqueue(client,TaskType.PLAN,"cx",Map.of()); tasks.enqueue(client,TaskType.RENDER,"cy",Map.of());
        assertThat(json(mvc.perform(get("/api/clients/"+client+"/tasks?creationId=cx").with(user("admin"))).andExpect(status().isOk())).size()).isEqualTo(1);
        assertThat(json(mvc.perform(get("/api/clients/"+client+"/tasks?type=RENDER&status=QUEUED").with(user("admin"))).andExpect(status().isOk())).size()).isEqualTo(1);
        mvc.perform(get("/api/clients/"+other+"/tasks").with(user("admin"))).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
        mvc.perform(get("/api/clients/"+client+"/tasks/nope").with(user("admin"))).andExpect(status().isNotFound());
    }

    @Test void estimateComputesBreakdownAndHonorsModelRules() {
        db.update("DELETE FROM pricing_rules WHERE model='video-x'");
        var e=costs.calculate(new CostEstimator.Input(5,15,2,"t","i","other"));
        // 文本 6×0.02=0.12；图像 10×0.20=2.00；视频 30×0.50=15.00
        assertThat(e.amount()).isEqualByComparingTo("17.12"); assertThat(e.lines()).hasSize(3);
        db.update("INSERT INTO pricing_rules(rule_key,model,unit,unit_price,enabled) VALUES('VIDEO','video-x','SECOND',1.00,TRUE)");
        assertThat(costs.calculate(new CostEstimator.Input(5,15,2,"t","i","video-x")).amount()).isEqualByComparingTo("32.12");
        db.update("UPDATE pricing_rules SET enabled=FALSE WHERE model='video-x'");
        assertThat(costs.calculate(new CostEstimator.Input(5,15,2,"t","i","video-x")).amount()).isEqualByComparingTo("17.12");
        // 文本 2×0.02=0.04；图像 1×0.20；视频 10×0.50=5.00 → 5.24
        assertThat(costs.calculate(new CostEstimator.Input(1,10,1,null,null,null)).view().get("amount")).isEqualTo("5.24");
        assertThatThrownBy(()->costs.calculate(new CostEstimator.Input(0,10,1,null,null,null))).hasMessageContaining("必须为正数");
    }
    @Test void estimateConfirmationDetectsStale() {
        var e1=costs.create(client,"cr1",null,new CostEstimator.Input(3,9,1,null,null,null));
        assertThat(costs.requireConfirmable("cr1",e1.id(),e1.amount())).isNotNull();
        assertThatThrownBy(()->costs.requireConfirmable("cr1",e1.id(),new BigDecimal("1.00"))).hasMessageContaining("估价已变化");
        var e2=costs.create(client,"cr1",null,new CostEstimator.Input(4,12,1,null,null,null));
        assertThat(costs.current("cr1").orElseThrow().id()).isEqualTo(e2.id());
        assertThat(db.queryForObject("SELECT stale FROM cost_estimates WHERE id=?",Boolean.class,e1.id())).isTrue();
        costs.markStale("cr1");
        assertThatThrownBy(()->costs.requireConfirmable("cr1",e2.id(),e2.amount())).isInstanceOf(ApiException.class)
            .satisfies(x->assertThat(((ApiException)x).code()).isEqualTo("ESTIMATE_STALE"));
    }

    @Test void gatewayRecordsUsageAndActualCostCanBeFilled() throws Exception {
        String r=gateway.invoke(new ModelGateway.Meta(client,"cr9",null,"m1","PLAN","VIDEO",new BigDecimal("10")),()->"done");
        assertThat(r).isEqualTo("done");
        assertThatThrownBy(()->gateway.invoke(ModelGateway.Meta.text(client,"m1","PLAN"),()->{throw new IllegalStateException("x");})).isInstanceOf(IllegalStateException.class);
        var body=json(mvc.perform(get("/api/clients/"+client+"/usage?creationId=cr9").with(user("admin"))).andExpect(status().isOk()));
        assertThat(body.get("items").size()).isEqualTo(1); assertThat(body.get("totalEst").asText()).isEqualTo("5.00"); assertThat(body.path("totalActual").isNull()||body.path("totalActual").isMissingNode()).isTrue();
        String id=body.get("items").get(0).get("id").asText();
        mvc.perform(put("/api/clients/"+client+"/usage/"+id+"/actual-cost").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"actualCost\":4.8}")).andExpect(status().isOk());
        assertThat(json(mvc.perform(get("/api/clients/"+client+"/usage").with(user("admin")))).get("totalActual").asText()).isEqualTo("4.80");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM usage_records WHERE client_id=?",Integer.class,client)).isEqualTo(2);
        mvc.perform(put("/api/clients/"+client+"/usage/"+id+"/actual-cost").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"actualCost\":-1}")).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test void settingsDefaultsAndRevisionConflict() throws Exception {
        mvc.perform(get("/api/clients/"+client+"/settings").with(user("admin"))).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(0)).andExpect(jsonPath("$.autoConfirmUnder").value("0.00"));
        String body="{\"autoConfirmUnder\":5,\"monthlyBudget\":100,\"defaultPlatform\":\"DOUYIN\",\"defaultRatio\":\"9:16\",\"defaultDurationSec\":%d,\"revision\":%d}";
        mvc.perform(put("/api/clients/"+client+"/settings").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body.formatted(20,0))).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(1)).andExpect(jsonPath("$.monthlyBudget").value("100.00"));
        mvc.perform(put("/api/clients/"+client+"/settings").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body.formatted(20,1))).andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(2));
        mvc.perform(put("/api/clients/"+client+"/settings").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body.formatted(20,1))).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVISION_CONFLICT"));
        mvc.perform(put("/api/clients/"+client+"/settings").with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body.formatted(0,2))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test void errorBodyHasCodeAndMessage() throws Exception {
        mvc.perform(get("/api/clients/"+client+"/tasks")).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED")).andExpect(jsonPath("$.message").value("请先登录"));
        mvc.perform(post("/api/clients/"+client+"/tasks/x/cancel").with(user("admin"))).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(get("/api/clients/"+other+"/settings").with(user("admin"))).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND")).andExpect(jsonPath("$.message").isNotEmpty());
    }
    @Test void systemExposesFeatureFlags() throws Exception {
        mvc.perform(get("/api/system").with(user("admin"))).andExpect(status().isOk()).andExpect(jsonPath("$.features.ads").value(false))
            .andExpect(jsonPath("$.features.knowledge").value(false)).andExpect(jsonPath("$.features.story").value(false)).andExpect(jsonPath("$.aiMode").exists());
    }
}
