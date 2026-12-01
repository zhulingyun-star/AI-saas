package com.shangzhen.workbench.product;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import static org.assertj.core.api.Assertions.*;

/** V18/V19：旧 group 回填为「1 SPU + 1 默认 SKU」，已核对的旧分析转 SKU 档案 v1，未核对转待审核草稿；回填幂等，旧表保留。 */
class MigrationV19Test {
    @Test void backfillsLegacyGroups() throws Exception {
        var ds=new DriverManagerDataSource("jdbc:h2:mem:migv19;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1","sa","");
        Flyway.configure().dataSource(ds).cleanDisabled(false).load().clean();
        Flyway.configure().dataSource(ds).target("17").load().migrate();
        var db=new JdbcTemplate(ds);
        var now=Timestamp.valueOf(LocalDateTime.of(2026,11,28,23,0));
        db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,revision) VALUES('owner','x','','ADMIN','ACTIVE','owner',?,0)",now);
        db.update("INSERT INTO clients VALUES('c1','owner','旧客户','宠物',?)",now);
        for(String a:new String[]{"a1","a2"}) db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",a,"c1","鞋"+a+".png","PRODUCT","SKU-"+a,"","image/png",3,a+".png","{\"productGroupId\":\"g"+a+"\"}",now);
        db.update("INSERT INTO product_profiles(client_id,group_id,folder_id,confirmed_json,reviewed_analysis_at,personas_initialized,updated_at) VALUES('c1','ga1',NULL,'[]','2026-11-28T00:00:00Z',FALSE,?)",now);
        db.update("INSERT INTO product_profiles(client_id,group_id,folder_id,confirmed_json,reviewed_analysis_at,personas_initialized,updated_at) VALUES('c1','ga2',NULL,'[]',NULL,FALSE,?)",now);
        for(String g:new String[]{"ga1","ga2"}) db.update("INSERT INTO product_analyses(client_id,group_id,anchor_id,brief,status,input_json,result_json,model,error,revision,analyzed_at,updated_at) VALUES('c1',?,?,'','COMPLETED','{}','{\"appearance\":\"灰色\"}','m','',1,?,?)",g,g.substring(1),now,now);

        var flyway=Flyway.configure().dataSource(ds).target("19").load();
        assertThat(flyway.migrate().targetSchemaVersion).isEqualTo("19");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM spus",Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM products WHERE spu_id=('lg-spu-ga1')",Integer.class)).isEqualTo(1);
        assertThat(db.queryForObject("SELECT legacy_group_id FROM spus WHERE id='lg-spu-ga1'",String.class)).isEqualTo("ga1");
        assertThat(db.queryForObject("SELECT status FROM product_dossiers WHERE owner_id='lg-sku-ga1'",String.class)).isEqualTo("APPROVED");
        assertThat(db.queryForObject("SELECT current_version FROM product_dossiers WHERE owner_id='lg-sku-ga1'",Integer.class)).isEqualTo(1);
        assertThat(db.queryForObject("SELECT status FROM product_dossiers WHERE owner_id='lg-sku-ga2'",String.class)).isEqualTo("PENDING_REVIEW");
        assertThat(db.queryForObject("SELECT draft_version FROM product_dossiers WHERE owner_id='lg-sku-ga2'",Integer.class)).isEqualTo(1);
        // 旧表保留
        assertThat(db.queryForObject("SELECT COUNT(*) FROM product_analyses",Integer.class)).isEqualTo(2);
        // 再跑一遍回填 SQL 不重复（幂等）
        var script=new org.springframework.core.io.ClassPathResource("db/migration/V19__product_dossiers.sql");
        org.springframework.jdbc.datasource.init.ScriptUtils.executeSqlScript(ds.getConnection(),new org.springframework.core.io.ByteArrayResource(backfillOnly(script)));
        assertThat(db.queryForObject("SELECT COUNT(*) FROM spus",Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM products",Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM product_dossier_versions",Integer.class)).isEqualTo(2);
    }
    private static byte[] backfillOnly(org.springframework.core.io.ClassPathResource r) {
        try{String s=new String(r.getInputStream().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8);return s.substring(s.indexOf("-- 回填")).getBytes(java.nio.charset.StandardCharsets.UTF_8);}
        catch(java.io.IOException e){throw new IllegalStateException(e);}
    }
}
