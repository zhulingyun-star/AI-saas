package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import jakarta.servlet.http.Cookie;
import java.nio.file.*;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 蓝绿热更新：登录会话存在数据库里（换实例不掉线）；排空时不领新任务；蓝绿交接时启动不把别的实例正在做的任务判为中断。
 * 这里打开 Spring Session（其余测试在 src/test/resources/application.properties 里关掉了它，沿用 MockHttpSession 的写法）。
 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:hotdeploy;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE",
    "app.storage=./target/hotdeploy-media","app.worker-delay=3600000","app.drain-check-delay=3600000",
    "spring.autoconfigure.exclude=","app.drain-file=./target/hotdeploy.drain","app.worker.recover-on-start=false"})
@AutoConfigureMockMvc
class HotDeployTest {
    @Autowired MockMvc mvc; @Autowired Store s; @Autowired JobWorker worker; @Autowired WorkerGate gate;
    static final Path DRAIN=Path.of("./target/hotdeploy.drain");

    /** 残留的排空文件会让本测试上下文一启动就退出 JVM，先清掉 */
    @BeforeAll static void before() throws Exception {Files.deleteIfExists(DRAIN);}
    @AfterEach void clean() throws Exception {Files.deleteIfExists(DRAIN);}

    @Test void sessionLivesInDatabase() throws Exception {
        var login=mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"change-me-local\"}")).andExpect(status().isOk()).andReturn();
        Cookie session=login.getResponse().getCookie("SESSION");
        assertThat(session).as("会话 cookie 由 Spring Session 发出").isNotNull();
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM spring_session WHERE principal_name='admin'",Integer.class)).isPositive();
        // 只凭 cookie（不带容器里的会话对象）就能认出是谁：换一个实例同样认得
        mvc.perform(get("/api/auth/me").cookie(session)).andExpect(status().isOk()).andExpect(jsonPath("$.username").value("admin"));
    }

    @Test void drainingStopsClaimingAndRecoveryCanBeSkipped() throws Exception {
        String client=s.db.queryForObject("SELECT id FROM clients WHERE owner='admin' ORDER BY created_at LIMIT 1",String.class);
        String project=Store.id(),queued=Store.id(),running=Store.id();
        s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",project,client,"热更新测试","","鞋子","抖音","竖屏",15,"",true,"[]","{}","DRAFT",0,Store.now(),Store.now());
        String snapshot=s.write(s.project(client,project));
        for(String[] j:List.of(new String[]{queued,"QUEUED"},new String[]{running,"RUNNING"}))
            s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at) VALUES(?,?,?,?,'VIDEO_API',?,0,?,'',NULL,1,?,?)",j[0],client,project,"热更新测试",j[1],snapshot,Store.now(),Store.now());

        // 蓝绿交接时启动：另一个实例手上的 RUNNING 任务不能被判为中断
        worker.recover();
        assertThat(jobStatus(running)).isEqualTo("RUNNING");

        // 排空：不再领新任务，手上也没活，可以退出
        Files.createDirectories(DRAIN.getParent());Files.writeString(DRAIN,"");
        assertThat(gate.draining()).isTrue();
        worker.tick();
        assertThat(jobStatus(queued)).as("排空中的实例不领新任务").isEqualTo("QUEUED");
        assertThat(worker.busy()).isFalse();
    }

    private String jobStatus(String job){return s.db.queryForObject("SELECT status FROM jobs WHERE id=?",String.class,job);}
}
