package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** V19 预设功能：自助注册空白隔离、收藏、删资产保护、知识问答、API 密钥。测试密码只在这个内存库里用。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:v19;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/v19-media","app.worker-delay=3600000","app.bootstrap.password=v19-test-only-1234"})
@AutoConfigureMockMvc
class PresetFeaturesV19Test {
    @Autowired Store s; @Autowired MockMvc mvc;
    static final String PASS="v19-test-only-1234";
    static final String PHONE="13900001111";

    String login(String user,String pass) throws Exception {
        return mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\""+user+"\",\"password\":\""+pass+"\"}"))
                .andReturn().getRequest().getSession().getId();
    }

    @Test void registerCreatesBlankIsolatedSpace() throws Exception {
        // 注册 → 空白空间（0 商品 0 项目 0 资产）→ 与 admin/演示账号物理隔离
        mvc.perform(post("/api/auth/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\""+PHONE+"\",\"password\":\"blankspace-1234\",\"displayName\":\"测试工作空间\"}"))
                .andExpect(status().isOk());
        // 重复注册（不区分大小写）→ 409
        mvc.perform(post("/api/auth/register").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\""+PHONE+"\",\"password\":\"blankspace-1234\"}"))
                .andExpect(status().isConflict());
        var session = mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\""+PHONE+"\",\"password\":\"blankspace-1234\"}"))
                .andExpect(status().isOk()).andReturn().getRequest().getSession();
        // 只能看到自己的 1 个空白空间
        String clientsJson = mvc.perform(get("/api/clients").session((org.springframework.mock.web.MockHttpSession) session))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(clientsJson).contains("测试工作空间").doesNotContain("轻羽", "露米", "Nike");
        String myClient = s.db.queryForObject("SELECT id FROM clients WHERE owner=?", String.class, PHONE);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=?", Integer.class, myClient)).isZero();
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM projects WHERE client_id=?", Integer.class, myClient)).isZero();
        // 空白空间的助手如实回答
        mvc.perform(post("/api/clients/"+myClient+"/assistant/chat").session((org.springframework.mock.web.MockHttpSession) session).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"投流数据怎么样\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.summary").value(org.hamcrest.Matchers.containsString("还没有")));
        // 进不去 admin 的空间
        String adminClient = s.db.queryForObject("SELECT id FROM clients WHERE owner='admin' LIMIT 1", String.class);
        mvc.perform(get("/api/clients/"+adminClient+"/assets").session((org.springframework.mock.web.MockHttpSession) session))
                .andExpect(status().isNotFound());
    }

    @Test void favoritesAndAssetDeleteProtection() throws Exception {
        var session = mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\""+PASS+"\"}"))
                .andExpect(status().isOk()).andReturn().getRequest().getSession();
        var sess = (org.springframework.mock.web.MockHttpSession) session;
        String client = s.db.queryForObject("SELECT id FROM clients WHERE owner='admin' LIMIT 1", String.class);
        String asset = Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", asset, client, "测试图.jpg", "PRODUCT", "", "", "image/jpeg", 1, "t.jpg", "{}", Store.now());
        // 收藏 → 列表可见 → 取消 → 列表空
        mvc.perform(post("/api/clients/"+client+"/favorites").session(sess).with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"assetId\":\""+asset+"\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/clients/"+client+"/favorites").session(sess)).andExpect(jsonPath("$[0]").value(asset));
        mvc.perform(delete("/api/clients/"+client+"/favorites/"+asset).session(sess).with(csrf())).andExpect(status().isOk());
        mvc.perform(get("/api/clients/"+client+"/favorites").session(sess)).andExpect(jsonPath("$").isEmpty());
        // 未引用素材可删；被项目引用的素材 409
        mvc.perform(delete("/api/clients/"+client+"/assets/"+asset).session(sess).with(csrf())).andExpect(status().isOk());
        String asset2 = Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", asset2, client, "被引用.jpg", "PRODUCT", "", "", "image/jpeg", 1, "t2.jpg", "{}", Store.now());
        s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", Store.id(), client, "引用项目", "SKU-1", "服饰鞋包", "抖音", "细节演示", 15, "事实", true, "[]",
                "{\"productAssetIds\":[\""+asset2+"\"]}", "DRAFT", 0, Store.now(), Store.now());
        mvc.perform(delete("/api/clients/"+client+"/assets/"+asset2).session(sess).with(csrf())).andExpect(status().isConflict());
    }

    @Test void knowledgeAskAndApiKeys() throws Exception {
        var sess = (org.springframework.mock.web.MockHttpSession) mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"admin\",\"password\":\""+PASS+"\"}")).andReturn().getRequest().getSession();
        String client = s.db.queryForObject("SELECT id FROM clients WHERE owner='admin' LIMIT 1", String.class);
        // 默认规则在（Bootstrap 写入），问相关问题命中
        mvc.perform(post("/api/clients/"+client+"/knowledge/ask").session(sess).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"question\":\"价格\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hits").value(org.hamcrest.Matchers.greaterThan(0)));
        // 问答落了日志
        mvc.perform(get("/api/clients/"+client+"/knowledge/qa-logs").session(sess))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].question").value("价格"));
        // API 密钥：创建返回全文一次，列表只见前缀
        String created = mvc.perform(post("/api/clients/"+client+"/knowledge/api-keys").session(sess).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"测试密钥\"}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.key").value(org.hamcrest.Matchers.startsWith("gy-")))
                .andReturn().getResponse().getContentAsString();
        mvc.perform(get("/api/clients/"+client+"/knowledge/api-keys").session(sess))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].prefix").value(org.hamcrest.Matchers.startsWith("gy-")));
        assertThat(created).doesNotContain("keyHash");
    }
}