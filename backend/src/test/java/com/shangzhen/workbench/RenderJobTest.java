package com.shangzhen.workbench;

import com.shangzhen.workbench.generation.render.*;
import com.shangzhen.workbench.generation.task.*;
import com.shangzhen.workbench.generation.video.VideoProvider;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** B4：出片任务（供应商 mock）——成功入库、供应商失败后手动重试、轮询异常自动重试不重复提交、取消、提交被拒。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:render;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/render-media","app.worker-delay=3600000","app.task-runner.delay-ms=3600000","app.task-runner.backoff-ms=0","app.video.poll-delay=1"})
@AutoConfigureMockMvc
@Import(RenderJobTest.Fake.class)
class RenderJobTest {
    static final byte[] MP4={0,0,0,12,'f','t','y','p','i','s','o','m'};
    /** 可编排的供应商：submitError 抛出；statuses 依次返回，用尽后返回 completed。 */
    static class FakeProvider implements VideoProvider {
        final AtomicInteger submits=new AtomicInteger();
        final Deque<Object> script=new ArrayDeque<>(); // Status 或 RuntimeException
        RuntimeException submitError;
        public String model(){return "fake-video";}
        public boolean acceptsInlineImages(){return true;}
        public String defaultResolution(){return "480p";}
        public String submit(Request r){if(submitError!=null)throw submitError;return "ext-"+submits.incrementAndGet();}
        public Status status(String id){
            Object next=script.poll();
            if(next instanceof RuntimeException e)throw e;
            if(next instanceof Runnable r){r.run();return new Status("in_progress",20,null);}
            return next==null?new Status("completed",100,null):(Status)next;
        }
        public byte[] download(String id){return MP4;}
    }
    static final FakeProvider provider=new FakeProvider();
    @TestConfiguration static class Fake { @Bean @Primary VideoProvider fakeProvider(){return provider;} }

    @Autowired MockMvc mvc; @Autowired Store s; @Autowired TaskService tasks; @Autowired TaskRunner runner; @Autowired RenderFacade render; @Autowired JdbcTemplate db;
    String client,assetId;

    @BeforeEach void setup() throws Exception {
        client=Store.id();assetId=Store.id();
        provider.submits.set(0);provider.script.clear();provider.submitError=null;
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","出片测试","服饰",Store.now());
        Path dir=Path.of("./target/render-media").toAbsolutePath();Files.createDirectories(dir);Files.write(dir.resolve(assetId+".png"),new byte[]{1,2,3});
        db.update("INSERT INTO assets(id,client_id,name,kind,sku,tags,mime,size_bytes,storage_name,metadata,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",assetId,client,"商品图","IMAGE","","","image/png",3,assetId+".png","{}",Store.now());
        db.update("DELETE FROM async_tasks WHERE status IN('QUEUED','RUNNING')");
    }
    String submit(String creation){
        var r=render.submit(new RenderRequest(client,creation,"sb1","p1",1,"est1","测试成片","一条商品短视频",8,"9:16",null,List.of(assetId),"1\n00:00:00,000 --> 00:00:01,000\n你好\n\n","admin"));
        return (String)r.get("jobId");
    }
    Map<String,Object> job(String id){return render.get(client,id);}

    @Test void succeedsAndRegistersOutputAsset() throws Exception {
        provider.script.add(new VideoProvider.Status("in_progress",40,null));
        String id=submit("c-ok");
        assertThat(job(id).get("status")).isEqualTo("PENDING");
        assertThat(runner.runOnce()).isTrue();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("REVIEW");assertThat(j.get("progress")).isEqualTo(100);assertThat(j.get("hasOutput")).isEqualTo(true);
        assertThat(tasks.get(client,(String)j.get("taskId")).status()).isEqualTo("SUCCEEDED");
        assertThat(Files.exists(Path.of("./target/render-media",id+".mp4"))).isTrue();assertThat(Files.exists(Path.of("./target/render-media",id+".srt"))).isTrue();
        var asset=db.queryForMap("SELECT kind,mime,storage_name FROM assets WHERE id=?",j.get("assetId"));
        assertThat(asset.get("kind")).isEqualTo("VIDEO");assertThat(asset.get("storage_name")).isEqualTo(id+".mp4");
        var usage=db.queryForList("SELECT * FROM usage_records WHERE creation_id=?","c-ok");
        assertThat(usage).hasSize(1);assertThat(usage.get(0).get("purpose")).isEqualTo("RENDER");assertThat(usage.get(0).get("client_id")).isEqualTo(client);
        assertThat(((Number)usage.get(0).get("est_cost")).doubleValue()).isEqualTo(4.0);
        // 契约 §7：outputs 列表与旧文件接口沿用
        mvc.perform(get("/api/clients/"+client+"/outputs?creationId=c-ok").with(user("admin"))).andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].id").value(id)).andExpect(jsonPath("$.page").value(1));
        mvc.perform(get("/api/clients/"+client+"/jobs/"+id+"/file").with(user("admin"))).andExpect(status().isOk());
    }

    @Test void providerFailureThenManualRetryResubmits() throws Exception {
        provider.script.add(new VideoProvider.Status("failed",0,"boom"));
        String id=submit("c-fail");
        runner.runOnce();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("FAILED");assertThat(((Map<?,?>)j.get("error")).get("code")).isEqualTo("RENDER_PROVIDER_FAILED");
        assertThat(provider.submits.get()).isEqualTo(1);
        String taskId=(String)j.get("taskId");
        mvc.perform(post("/api/clients/"+client+"/tasks/"+taskId+"/retry").with(user("admin")).with(csrf())).andExpect(status().isAccepted());
        assertThat(job(id).get("status")).isEqualTo("PENDING");
        runner.runOnce();
        assertThat(job(id).get("status")).isEqualTo("REVIEW");assertThat(provider.submits.get()).isEqualTo(2);
    }

    @Test void transientPollErrorRetriesWithoutResubmitting() throws Exception {
        provider.script.add(new IllegalStateException("network"));
        String id=submit("c-flaky");
        runner.runOnce();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("RENDERING");
        assertThat(tasks.get(client,(String)j.get("taskId")).status()).isEqualTo("QUEUED");
        runner.runOnce();
        assertThat(job(id).get("status")).isEqualTo("REVIEW");assertThat(provider.submits.get()).isEqualTo(1);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM usage_records WHERE creation_id=?",Integer.class,"c-flaky")).isEqualTo(1);
    }

    @Test void retriesExhaustedMarksJobFailed() throws Exception {
        for(int i=0;i<5;i++) provider.script.add(new IllegalStateException("down"));
        String id=submit("c-down");
        for(int i=0;i<3;i++) runner.runOnce();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("FAILED");assertThat(provider.submits.get()).isEqualTo(1);
    }

    @Test void cancelBeforeRunAndViaTaskApi() throws Exception {
        String id=submit("c-cancel");
        String taskId=(String)job(id).get("taskId");
        mvc.perform(post("/api/clients/"+client+"/tasks/"+taskId+"/cancel").with(user("admin")).with(csrf())).andExpect(status().isOk());
        assertThat(runner.runOnce()).isFalse();
        assertThat(job(id).get("status")).isEqualTo("CANCELED");assertThat(provider.submits.get()).isZero();
        mvc.perform(post("/api/clients/"+client+"/tasks/"+taskId+"/retry").with(user("admin")).with(csrf())).andExpect(status().isAccepted());
        assertThat(job(id).get("status")).isEqualTo("PENDING");
        runner.runOnce();
        assertThat(job(id).get("status")).isEqualTo("REVIEW");
    }

    @Test void cancelWhilePolling() throws Exception {
        String id=submit("c-cancel2");
        String taskId=(String)job(id).get("taskId");
        provider.script.add((Runnable)()->tasks.cancel(client,taskId)); // 第一次轮询时用户取消
        runner.runOnce();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("CANCELED");assertThat(j.get("hasOutput")).isEqualTo(false);
        assertThat(tasks.get(client,taskId).status()).isEqualTo("CANCELED");
        assertThat(provider.submits.get()).isEqualTo(1);
    }

    @Test void rejectedSubmitFailsWithoutRetry() throws Exception {
        provider.submitError=new ResponseStatusException(HttpStatus.BAD_REQUEST,"出片参数不对");
        String id=submit("c-reject");
        runner.runOnce();
        var j=job(id);
        assertThat(j.get("status")).isEqualTo("FAILED");assertThat(((Map<?,?>)j.get("error")).get("code")).isEqualTo("RENDER_REJECTED");
        assertThat(tasks.get(client,(String)j.get("taskId")).attempts()).isEqualTo(1);
        assertThat(db.queryForObject("SELECT est_cost FROM usage_records WHERE creation_id=?",java.math.BigDecimal.class,"c-reject").signum()).isZero();
    }

    @Test void uncertainSubmitIsNotAutoRetried() throws Exception {
        provider.submitError=new IllegalStateException("timeout");
        String id=submit("c-uncertain");
        runner.runOnce();
        var j=job(id);
        assertThat(((Map<?,?>)j.get("error")).get("code")).isEqualTo("RENDER_SUBMIT_UNCERTAIN");
        assertThat(runner.runOnce()).isFalse();
    }

    @Test void otherClientCannotReadOutputs() throws Exception {
        submit("c-x");
        mvc.perform(get("/api/clients/"+client+"/outputs").with(user("nobody"))).andExpect(status().is4xxClientError());
    }
}
