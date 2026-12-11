package com.shangzhen.workbench;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import static org.assertj.core.api.Assertions.*;

/**
 * V16 迁移（故事对话的快捷回复）：先迁到 V15、写一个旧的故事项目和两条旧消息，再迁到最新，检查旧消息不动、快捷回复为空、新消息能存快捷回复。
 * 默认在 H2（PostgreSQL 兼容模式）上跑；设了 PG_MIGRATION_URL（以及 PG_USER / PG_PASSWORD）时再在那个 PostgreSQL 库上跑一遍（会清空那个库）。
 */
class MigrationV16Test {
    @Test void h2() {run("jdbc:h2:mem:migv16;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1","sa","");}
    @Test void postgres() {
        String url=System.getenv("PG_MIGRATION_URL");
        org.junit.jupiter.api.Assumptions.assumeTrue(url!=null&&!url.isBlank(),"没设 PG_MIGRATION_URL，跳过 PostgreSQL");
        run(url,System.getenv("PG_USER"),System.getenv("PG_PASSWORD"));
    }

    void run(String url,String user,String pass){
        DriverManagerDataSource ds=new DriverManagerDataSource(url,user,pass);
        Flyway.configure().dataSource(ds).cleanDisabled(false).load().clean();
        Flyway.configure().dataSource(ds).target("15").load().migrate();
        JdbcTemplate db=new JdbcTemplate(ds);
        Timestamp now=Timestamp.valueOf(LocalDateTime.of(2026,11,28,23,0));
        db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,revision) VALUES('owner','x','','ADMIN','ACTIVE','owner',?,0)",now);
        db.update("INSERT INTO clients VALUES('c1','owner','旧客户','宠物',?)",now);
        db.update("INSERT INTO projects VALUES('p1','c1','旧故事','SKU','宠物','抖音','故事短剧',15,'事实',TRUE,'[]','{\"creationMode\":\"STORY\",\"flowVersion\":2}','DRAFT',3,?,?)",now,now);
        db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES('m1','p1','c1',1,'user','写个故事',NULL,NULL,'owner',?)",now);
        db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES('m2','p1','c1',2,'assistant','写好了',1,'[\"title\"]','owner',?)",now);

        var result=Flyway.configure().dataSource(ds).load().migrate();
        assertThat(result.targetSchemaVersion).isEqualTo("20"); // 最新迁移已推进到 V20（preset_meta），本用例的功能断言不变
        // 旧消息不动，快捷回复为空
        assertThat(db.queryForList("SELECT content FROM project_story_messages WHERE project_id='p1' ORDER BY seq",String.class)).containsExactly("写个故事","写好了");
        assertThat(db.queryForObject("SELECT suggestions_json FROM project_story_messages WHERE id='m2'",String.class)).isNull();
        assertThat(db.queryForObject("SELECT changes_json FROM project_story_messages WHERE id='m2'",String.class)).isEqualTo("[\"title\"]");
        // 新消息能存快捷回复
        db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at,suggestions_json) VALUES('m3','p1','c1',3,'assistant','有三个方向',NULL,NULL,'owner',?,?)",now,"[\"就第一个，写吧\",\"人物换成小猫\"]");
        assertThat(db.queryForObject("SELECT suggestions_json FROM project_story_messages WHERE id='m3'",String.class)).contains("人物换成小猫");
        assertThat(db.queryForObject("SELECT revision FROM projects WHERE id='p1'",Integer.class)).isEqualTo(3);
    }
}
