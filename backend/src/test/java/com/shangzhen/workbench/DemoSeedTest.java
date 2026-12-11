package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Nike 演示账号初始化：幂等、不污染其他账号、数据真实可查。测试密码只在这个内存库里用。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:demoseed;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/demo-media","app.worker-delay=3600000","app.bootstrap.password=demo-test-only-1234","app.demo.seed=true"})
@AutoConfigureMockMvc
class DemoSeedTest {
    @Autowired Store s; @Autowired MockMvc mvc; @Autowired(required=false) DemoDataSeeder seeder;

    @Test void seederIsIdempotentAndIsolated() throws Exception {
        assertThat(seeder).isNotNull();
        // 幂等：再跑一次 run()，账号与数据不翻倍
        int before = s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi')", Integer.class);
        seeder.run();
        int after = s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id IN (SELECT id FROM clients WHERE owner='guangyingyunceshi')", Integer.class);
        assertThat(after).isEqualTo(before);
        assertThat(before).isGreaterThan(0);
        // admin 看不到演示空间
        var sess = (org.springframework.mock.web.MockHttpSession) mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\"demo-test-only-1234\"}")).andReturn().getRequest().getSession();
        String demoClient = s.db.queryForObject("SELECT id FROM clients WHERE owner='guangyingyunceshi'", String.class);
        mvc.perform(get("/api/clients/"+demoClient+"/assets").session(sess)).andExpect(status().isNotFound());
        // 演示账号登录：数据真实饱满
        var demoSess = (org.springframework.mock.web.MockHttpSession) mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"guangyingyunceshi\",\"password\":\"guangyingyun\"}"))
                .andExpect(status().isOk()).andReturn().getRequest().getSession();
        mvc.perform(get("/api/clients/"+demoClient+"/assets").session(demoSess))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThan(5)));
        // 数据助手在演示空间答出真实投流排行
        mvc.perform(post("/api/clients/"+demoClient+"/assistant/chat").session(demoSess).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"看一下投流 ROI 排行\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.table").exists());
    }
}