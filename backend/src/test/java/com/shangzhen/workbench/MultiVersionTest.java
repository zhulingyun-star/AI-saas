package com.shangzhen.workbench;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

/** 一次出多版（同一份出片词复制几条任务）和收尾选项 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:multiversion;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/multiversion-media","app.worker-delay=3600000"})
class MultiVersionTest {
    @Autowired Store s;@Autowired ProjectFlowService flow;

    @Test void copyJobAddsNumberedVersionsWithSamePrompt() throws Exception {
        String client=s.db.queryForObject("SELECT id FROM clients WHERE owner='admin' ORDER BY created_at LIMIT 1",String.class);
        String project=Store.id(),job=Store.id();
        s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",project,client,"多版测试","","鞋子","抖音","竖屏",15,"",true,"[]","{\"changeNote\":\"首版\",\"generationPrompt\":\"同一份出片词\"}","DRAFT",0,Store.now(),Store.now());
        String snap=s.write(s.project(client,project));
        s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at) VALUES(?,?,?,?,'VIDEO_API','QUEUED',0,?,'已排队',NULL,1,?,?)",job,client,project,"多版测试",snap,Store.now(),Store.now());
        flow.copyJob(client,"admin",job,2);
        var rows=s.db.queryForList("SELECT revision,status,snapshot FROM jobs WHERE project_id=? ORDER BY revision",project);
        assertThat(rows).hasSize(3);
        assertThat(rows).extracting(r->((Number)r.get("revision")).intValue()).containsExactly(1,2,3);
        assertThat(rows).allSatisfy(r->assertThat(r.get("status")).isEqualTo("QUEUED"));
        var third=s.json.readTree(String.valueOf(rows.get(2).get("snapshot"))).path("config");
        assertThat(third.path("generationPrompt").asText()).isEqualTo("同一份出片词");
        assertThat(third.path("changeNote").asText()).contains("同批第 3 版");
        assertThatThrownBy(()->flow.copyJob(client,"admin",job,3)).hasMessageContaining("最多出 3 版");
    }

    @Test void closingOption(){
        Map<String,Object> cfg=new HashMap<>();
        assertThat(Closing.of(cfg)).isEqualTo(Closing.AI);
        Closing.apply(cfg,"CTA");assertThat(Closing.of(cfg)).isEqualTo(Closing.CTA);
        assertThat(Closing.rule(Closing.CTA)).contains("必须明确引导下单");
        assertThat(Closing.rule(Closing.NONE)).contains("不做购买引导");
        assertThatThrownBy(()->Closing.apply(cfg,"XX")).hasMessageContaining("收尾只能选");
    }
}
