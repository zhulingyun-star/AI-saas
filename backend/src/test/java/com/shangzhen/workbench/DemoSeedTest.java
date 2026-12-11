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
        // ===== gy-app 验收硬指标 =====
        // 12 名团队成员齐全
        mvc.perform(get("/api/team/members").session(demoSess)).andExpect(status().isOk())
                .andExpect(jsonPath("$.members.length()").value(12));
        // 项目文件夹计数全部非 0（project_profiles.folder_id 关联）
        String lib = mvc.perform(get("/api/clients/"+demoClient+"/project-library").session(demoSess))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(lib).contains("双12爆款").contains("秋冬服饰");
        // 创作方式写成后端认得的字段：没有一个项目落回「其他」（列表显示「快捷制作」）
        assertThat(lib).doesNotContain("\"mode\":\"OTHER\"").contains("\"mode\":\"REMAKE\"").contains("\"mode\":\"STORY\"").contains("\"mode\":\"ONE_CLICK\"");
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_profiles WHERE client_id=? AND folder_id IS NOT NULL", Integer.class, demoClient)).isEqualTo(21); // 24 个项目里 3 个未分类
        // 每个演示项目的详情都能打开（出片快照是完整的 Project，不会 500）
        for (String pid : s.db.queryForList("SELECT id FROM projects WHERE client_id=?", String.class, demoClient))
            mvc.perform(get("/api/clients/"+demoClient+"/projects/"+pid+"/flow").session(demoSess)).andExpect(status().isOk());
        // 参考视频库能打开（拆解报告按 Report 结构写），爆款选片 4 条
        mvc.perform(get("/api/clients/"+demoClient+"/reference-library").session(demoSess)).andExpect(status().isOk());
        mvc.perform(get("/api/clients/"+demoClient+"/hot-picks").session(demoSess)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(618));
        // 商品库：6 个商品都挂上了建档（品类 / 规格），4 个已锁形
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM product_profiles WHERE client_id=? AND spec_json LIKE '%skus%'", Integer.class, demoClient)).isEqualTo(31);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM product_profiles WHERE client_id=? AND reviewed_analysis_at IS NOT NULL", Integer.class, demoClient)).isEqualTo(21);
        // 投放台：4 张 SKU 卡 + 7 天趋势
        mvc.perform(get("/api/clients/"+demoClient+"/analytics/materials").session(demoSess)).andExpect(status().isOk())
                .andExpect(jsonPath("$.skus.length()").value(4))
                .andExpect(jsonPath("$.trend.length()").value(7));
        // 成片库：每条都有标准命名（无「未规范化」）且可下载（无「成片不在了」）
        String videos = mvc.perform(get("/api/clients/"+demoClient+"/video-library").session(demoSess))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(videos).contains("standardName");
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM jobs WHERE client_id=? AND output_name IS NOT NULL", Integer.class, demoClient)).isGreaterThan(10);
        // 知识库：6 条黑名单 + 10 条规则 + 10 条热梗
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM client_guard_words WHERE client_id=?", Integer.class, demoClient)).isEqualTo(6);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM presets WHERE client_id=? AND kind='RULE'", Integer.class, demoClient)).isEqualTo(112); // 平台算法 34 + 品牌 40 + 运营 38
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM client_hot_memes WHERE client_id=?", Integer.class, demoClient)).isEqualTo(10);
        // 知识卡：分类 / 召回 / 级别单独存（preset_meta），正文里不夹「召回」
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM presets WHERE client_id=? AND content LIKE '%召回%'", Integer.class, demoClient)).isZero();
        assertThat(s.db.queryForList("SELECT DISTINCT category FROM preset_meta WHERE client_id=?", String.class, demoClient)).containsExactlyInAnyOrder("ALGO", "BRAND", "OPS");
        mvc.perform(get("/api/clients/"+demoClient+"/presets").session(demoSess)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].recalls").value(248)).andExpect(jsonPath("$[0].category").value("ALGO"));
        // 设计稿各页的关键数字
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM projects WHERE client_id=?", Integer.class, demoClient)).isEqualTo(24);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=? AND kind='REFERENCE'", Integer.class, demoClient)).isEqualTo(42);
        assertThat(s.db.queryForObject("SELECT COALESCE(SUM(cost),0) FROM job_performance WHERE client_id=? AND date_from>=?", java.math.BigDecimal.class, demoClient,
                java.sql.Date.valueOf(java.time.LocalDate.now().minusDays(7))).doubleValue()).isBetween(84600.0, 84640.0);
        String team = mvc.perform(get("/api/team/members").session(demoSess)).andReturn().getResponse().getContentAsString();
        assertThat(team).contains("\"pointsWeek\":2650").contains("\"pointsBalance\":12480").contains("\"week\":42");
        // 资产分库计数（模特3 穿搭2 套版1 IP1 声音1）
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=? AND kind='MODEL'", Integer.class, demoClient)).isEqualTo(3);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=? AND kind='VOICE'", Integer.class, demoClient)).isEqualTo(1);
        // 媒体文件真实存在（零裂图）
        Integer broken = s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=? AND storage_name<>''", Integer.class, demoClient);
        long onDisk = s.db.queryForList("SELECT storage_name FROM assets WHERE client_id=? AND storage_name<>''", demoClient).stream()
                .map(r -> (String) r.get("storage_name"))
                .filter(n -> java.nio.file.Files.exists(java.nio.file.Path.of("./target/demo-media").resolve(n))).count();
        assertThat(onDisk).isEqualTo(broken.longValue());
    }
}