package com.shangzhen.workbench;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.*;
import static org.assertj.core.api.Assertions.*;

/**
 * V15 迁移（故事模式）：先迁到 V14、写一个旧项目，再迁到最新，检查旧数据不动、新表能写、约束生效。
 * 默认在 H2（PostgreSQL 兼容模式）上跑；设了 PG_MIGRATION_URL（以及 PG_USER / PG_PASSWORD）时再在那个 PostgreSQL 库上跑一遍（会清空那个库）。
 */
class MigrationV15Test {
    @Test void h2() {run("jdbc:h2:mem:migv15;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1","sa","");}
    @Test void postgres() {
        String url=System.getenv("PG_MIGRATION_URL");
        org.junit.jupiter.api.Assumptions.assumeTrue(url!=null&&!url.isBlank(),"没设 PG_MIGRATION_URL，跳过 PostgreSQL");
        run(url,System.getenv("PG_USER"),System.getenv("PG_PASSWORD"));
    }

    void run(String url,String user,String pass){
        DriverManagerDataSource ds=new DriverManagerDataSource(url,user,pass);
        Flyway.configure().dataSource(ds).cleanDisabled(false).load().clean();
        Flyway.configure().dataSource(ds).target("14").load().migrate();
        JdbcTemplate db=new JdbcTemplate(ds);
        Timestamp now=Timestamp.valueOf(LocalDateTime.of(2026,11,28,2,0));
        db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,revision) VALUES('owner','x','','ADMIN','ACTIVE','owner',?,0)",now);
        db.update("INSERT INTO clients VALUES('c1','owner','旧客户','鞋子',?)",now);
        db.update("INSERT INTO projects VALUES('p1','c1','旧项目','SKU','鞋子','抖音','竖屏',15,'事实',TRUE,'[]','{\"creationMode\":\"STORY\"}','DRAFT',3,?,?)",now,now);

        var result=Flyway.configure().dataSource(ds).target("15").load().migrate();
        assertThat(result.targetSchemaVersion).isEqualTo("15");
        // 旧数据不动
        assertThat(db.queryForObject("SELECT revision FROM projects WHERE id='p1'",Integer.class)).isEqualTo(3);
        for(String t:List.of("project_story_messages","project_story_scripts","project_story_script_snapshots","project_story_boards"))
            assertThat(db.queryForObject("SELECT COUNT(*) FROM "+t,Integer.class)).as(t).isZero();
        // 能写：对话按 seq 存，剧本、快照、分镜存 JSON 文本
        String big="{\"title\":\""+"长".repeat(5000)+"\"}";
        db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES('m1','p1','c1',1,'user','下班夜跑',NULL,NULL,'owner',?)",now);
        db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES('m2','p1','c1',2,'assistant','写好了',1,'[\"title\"]','owner',?)",now);
        db.update("INSERT INTO project_story_scripts(project_id,client_id,script_json,origin_json,source,confirmed,revision,updated_by,updated_at) VALUES('p1','c1',?,?,'AI',FALSE,1,'owner',?)",big,big,now);
        db.update("INSERT INTO project_story_script_snapshots(project_id,revision,client_id,script_json,source,created_by,created_at) VALUES('p1',1,'c1',?,'AI','owner',?)",big,now);
        db.update("INSERT INTO project_story_boards(project_id,client_id,script_revision,source,shots_json,confirmed,revision,updated_by,updated_at) VALUES('p1','c1',1,'AI','[]',FALSE,1,'owner',?)",now);
        assertThat(db.queryForObject("SELECT script_json FROM project_story_scripts WHERE project_id='p1'",String.class)).hasSize(big.length());
        assertThat(db.queryForList("SELECT role FROM project_story_messages WHERE project_id='p1' ORDER BY seq",String.class)).containsExactly("user","assistant");
        assertThat(db.queryForObject("SELECT script_revision FROM project_story_messages WHERE id='m1'",Integer.class)).isNull();
        // 约束：同一项目 seq 不重复、角色只有两种、快照同一版只有一份、外键
        assertThatThrownBy(()->db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,created_by,created_at) VALUES('m3','p1','c1',2,'user','x','owner',?)",now)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(()->db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,created_by,created_at) VALUES('m4','p1','c1',3,'system','x','owner',?)",now)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(()->db.update("INSERT INTO project_story_script_snapshots(project_id,revision,client_id,script_json,source,created_by,created_at) VALUES('p1',1,'c1','{}','AI','owner',?)",now)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(()->db.update("INSERT INTO project_story_boards(project_id,client_id,script_revision,source,shots_json,updated_by,updated_at) VALUES('nope','c1',1,'AI','[]','owner',?)",now)).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(db.queryForObject("SELECT confirmed FROM project_story_boards WHERE project_id='p1'",Boolean.class)).isFalse();
    }
}
