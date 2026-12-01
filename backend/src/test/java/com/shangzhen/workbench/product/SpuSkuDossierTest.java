package com.shangzhen.workbench.product;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.generation.task.TaskRunner;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** B2：SPU/SKU、档案版本、生效档案回落、拦截、完整度、删除保护、导入。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:b2product;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/b2-media","app.worker-delay=3600000","app.task-runner.delay-ms=3600000","app.task-runner.backoff-ms=0","app.product-analysis.poll-delay=3600000"})
@AutoConfigureMockMvc
@Import(SpuSkuDossierTest.Stubs.class)
class SpuSkuDossierTest {
    static final AtomicBoolean inUse=new AtomicBoolean();
    @TestConfiguration static class Stubs {
        @Bean @Primary ProductAnalyzer stubAnalyzer(){
            return in->new ProductAnalyzer.Output("stub",Map.of("sellingPoints",List.of(new ProductAnalyzer.Item("轻便透气",0.9),new ProductAnalyzer.Item("防滑底",0.7)),"audience",List.of(new ProductAnalyzer.Item("通勤人群",0.8))));
        }
        @Bean ProductUsage usage(){return (c,sku)->inUse.get();}
    }
    @Autowired MockMvc mvc; @Autowired JdbcTemplate db; @Autowired ObjectMapper json; @Autowired TaskRunner runner; @Autowired ProductFacade facade;
    String client,base;

    @BeforeEach void setup(){
        client=UUID.randomUUID().toString();inUse.set(false);
        db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","商品测试","服饰",Timestamp.valueOf(LocalDateTime.now()));
        base="/api/clients/"+client;
    }
    JsonNode body(ResultActions r) throws Exception {return json.readTree(r.andReturn().getResponse().getContentAsString());}
    JsonNode jpost(String path,String content,int status) throws Exception {
        return body(mvc.perform(post(path).with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(content)).andExpect(status().is(status)));
    }
    JsonNode jput(String path,String content,int status) throws Exception {
        return body(mvc.perform(put(path).with(user("admin")).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(content)).andExpect(status().is(status)));
    }
    JsonNode jget(String path) throws Exception {return body(mvc.perform(get(path).with(user("admin"))).andExpect(status().isOk()));}
    JsonNode newSpu(String name) throws Exception {return jpost(base+"/spus","{\"name\":\""+name+"\",\"facts\":{\"sellingPoints\":[\"通用卖点\"]}}",201);}
    void analyzeAndApprove(String path) throws Exception {
        String task=jpost(path+"/dossier/analyze","{}",202).get("taskId").asText();
        assertThat(runner.runOnce()).isTrue();
        jpost(path+"/dossier/approve","{\"confirmAll\":true}",200);
        assertThat(task).isNotBlank();
    }

    @Test void spuWithoutSkusGetsDefaultSkuAndIsListed() throws Exception {
        var spu=newSpu("跑鞋");
        assertThat(spu.get("skus")).hasSize(1);
        assertThat(spu.get("skus").get(0).get("skuCode").asText()).startsWith("SKU-");
        assertThat(spu.get("dossierStatus").asText()).isEqualTo("NONE");
        assertThat(jget(base+"/spus?q=跑").get("total").asInt()).isEqualTo(1);
        assertThat(jget(base+"/products?spuId="+spu.get("id").asText()).get("total").asInt()).isEqualTo(1);
        mvc.perform(get(base+"/spus").with(user("intruder"))).andExpect(status().isNotFound());
    }
    @Test void blockedWhenNeitherSkuNorSpuHasApprovedDossier() throws Exception {
        var spu=newSpu("拦截商品");String sku=spu.get("skus").get(0).get("id").asText();
        assertThatThrownBy(()->facade.requireApproved(client,sku)).isInstanceOfSatisfying(ApiException.class,e->{
            assertThat(e.code()).isEqualTo("PRODUCT_NOT_APPROVED");assertThat(e.status().value()).isEqualTo(409);});
        assertThat(jget(base+"/products/"+sku).path("effectiveDossier").isMissingNode()).isTrue();
        // 仅有草稿（未审核）仍被拦截
        jpost(base+"/products/"+sku+"/dossier/analyze","{}",202);runner.runOnce();
        assertThatThrownBy(()->facade.requireApproved(client,sku)).isInstanceOf(ApiException.class);
    }
    @Test void skuFallsBackToSpuDossierThenPrefersOwn() throws Exception {
        var spu=newSpu("回落商品");String spuId=spu.get("id").asText(),sku=spu.get("skus").get(0).get("id").asText();
        analyzeAndApprove(base+"/spus/"+spuId);
        var detail=jget(base+"/products/"+sku);
        assertThat(detail.get("effectiveDossier").get("ownerType").asText()).isEqualTo("SPU");
        assertThat(detail.get("dossierStatus").asText()).isEqualTo("NONE");
        assertThat(facade.requireApproved(client,sku).ownerType()).isEqualTo("SPU");
        var eff=jget(base+"/products/"+sku+"/dossier?effective=true");
        assertThat(eff.get("ownerType").asText()).isEqualTo("SPU");assertThat(eff.get("dimensions").get(0).get("items")).isNotEmpty();
        analyzeAndApprove(base+"/products/"+sku);
        assertThat(jget(base+"/products/"+sku).get("effectiveDossier").get("ownerType").asText()).isEqualTo("SKU");
        assertThat(jget(base+"/spus/"+spuId).get("skus").get(0).get("effectiveDossier").get("ownerType").asText()).isEqualTo("SKU");
    }
    @Test void versionsIncrementAndHistoryReadable() throws Exception {
        String path=base+"/spus/"+newSpu("版本商品").get("id").asText();
        analyzeAndApprove(path);
        var v1=jget(path+"/dossier");
        assertThat(v1.get("currentVersion").asInt()).isEqualTo(1);assertThat(v1.path("draftVersion").isMissingNode()).isTrue();
        // 编辑：基于当前版本新建草稿 v2，修改文字后批准
        var dims=v1.get("dimensions");
        var edited=json.createObjectNode().set("dimensions",dims);((com.fasterxml.jackson.databind.node.ObjectNode)edited).put("baseVersion",1);
        ((com.fasterxml.jackson.databind.node.ObjectNode)dims.get(0).get("items").get(0)).put("text","改后的卖点");
        var draft=jput(path+"/dossier/draft",edited.toString(),200);
        assertThat(draft.get("draftVersion").asInt()).isEqualTo(2);
        assertThat(draft.get("dimensions").get(0).get("items").get(0).get("source").asText()).isEqualTo("USER");
        // 草稿基线过期 → 409
        jput(path+"/dossier/draft",edited.toString(),409);
        jpost(path+"/dossier/approve","{\"confirmAll\":true}",200);
        var v2=jget(path+"/dossier");
        assertThat(v2.get("currentVersion").asInt()).isEqualTo(2);
        assertThat(v2.get("versions")).hasSize(2);
        assertThat(v2.get("versions").get(0).get("version").asInt()).isEqualTo(2);
        var old=jget(path+"/dossier?version=1");
        assertThat(old.get("dimensions").get(0).get("items").get(0).get("text").asText()).isEqualTo("轻便透气");
        assertThat(jget(path+"/dossier/versions").get(1).get("status").asText()).isEqualTo("SUPERSEDED");
        // 无草稿时批准 → 409 STAGE_INVALID
        assertThat(jpost(path+"/dossier/approve","{}",409).get("code").asText()).isEqualTo("STAGE_INVALID");
    }
    @Test void approveRequiresConfirmationUnlessConfirmAll() throws Exception {
        String path=base+"/spus/"+newSpu("确认商品").get("id").asText();
        jpost(path+"/dossier/analyze","{}",202);runner.runOnce();
        assertThat(jget(path+"/dossier").get("status").asText()).isEqualTo("PENDING_REVIEW");
        assertThat(jpost(path+"/dossier/approve","{}",400).get("code").asText()).isEqualTo("VALIDATION_FAILED");
        var d=jget(path+"/dossier");
        d.get("dimensions").forEach(x->x.get("items").forEach(i->((com.fasterxml.jackson.databind.node.ObjectNode)i).put("confirmed",true)));
        jput(path+"/dossier/draft",json.createObjectNode().set("dimensions",d.get("dimensions")).toString().replaceFirst("}$",",\"baseVersion\":1}"),200);
        assertThat(jpost(path+"/dossier/approve","{}",200).get("status").asText()).isEqualTo("APPROVED");
    }
    @Test void completenessIsDisplayOnlyAndDoesNotBlock() throws Exception {
        var spu=newSpu("完整度商品");String spuId=spu.get("id").asText(),sku=spu.get("skus").get(0).get("id").asText();
        var before=jget(base+"/products/"+sku);
        assertThat(before.get("completeness").asInt()).isLessThan(100);
        assertThat(before.get("completenessItems")).isNotEmpty();
        analyzeAndApprove(base+"/spus/"+spuId);
        var after=jget(base+"/products/"+sku);
        assertThat(after.get("completeness").asInt()).isGreaterThan(before.get("completeness").asInt()).isLessThan(100);
        assertThat(facade.requireApproved(client,sku)).isNotNull();
    }
    @Test void skuLifecycleAndDeleteGuards() throws Exception {
        var spu=newSpu("生命周期");String spuId=spu.get("id").asText(),first=spu.get("skus").get(0).get("id").asText();
        var sku2=jpost(base+"/products","{\"spuId\":\""+spuId+"\",\"skuCode\":\"CODE-2\",\"name\":\"蓝色\",\"specLabel\":\"42\",\"facts\":{\"price\":{\"list\":\"99\",\"promo\":\"79.5\"}}}",201);
        assertThat(sku2.get("facts").get("price").get("list").asText()).isEqualTo("99.00");
        assertThat(sku2.get("inheritedFacts").get("sellingPoints").get(0).asText()).isEqualTo("通用卖点");
        jpost(base+"/products","{\"spuId\":\""+spuId+"\",\"skuCode\":\"CODE-2\",\"name\":\"重复\"}",409);
        // revision 冲突
        jput(base+"/products/"+sku2.get("id").asText(),"{\"name\":\"蓝\",\"revision\":0}",200);
        assertThat(jput(base+"/products/"+sku2.get("id").asText(),"{\"name\":\"蓝2\",\"revision\":0}",409).get("code").asText()).isEqualTo("REVISION_CONFLICT");
        // 被创作引用 → PRODUCT_IN_USE
        inUse.set(true);
        assertThat(body(mvc.perform(delete(base+"/products/"+first).with(user("admin")).with(csrf())).andExpect(status().isConflict())).get("code").asText()).isEqualTo("PRODUCT_IN_USE");
        assertThat(body(mvc.perform(delete(base+"/spus/"+spuId).with(user("admin")).with(csrf())).andExpect(status().isConflict())).get("code").asText()).isEqualTo("PRODUCT_IN_USE");
        inUse.set(false);
        mvc.perform(delete(base+"/products/"+first).with(user("admin")).with(csrf())).andExpect(status().isNoContent());
        // 最后一个 SKU 不可删
        mvc.perform(delete(base+"/products/"+sku2.get("id").asText()).with(user("admin")).with(csrf())).andExpect(status().isConflict());
        // 删除后编码可复用
        mvc.perform(delete(base+"/spus/"+spuId).with(user("admin")).with(csrf())).andExpect(status().isNoContent());
        mvc.perform(get(base+"/spus/"+spuId).with(user("admin"))).andExpect(status().isNotFound());
        var again=newSpu("复用编码");
        jpost(base+"/products","{\"spuId\":\""+again.get("id").asText()+"\",\"skuCode\":\"CODE-2\",\"name\":\"复用\"}",201);
    }
    @Test void folderMoveAndFilter() throws Exception {
        db.update("INSERT INTO product_folders(id,client_id,parent_id,name,sort_order,revision,created_at) VALUES('f-"+client.substring(0,8)+"',?,NULL,'春季系列',0,0,?)",client,Timestamp.valueOf(LocalDateTime.now()));
        String id=newSpu("归档商品").get("id").asText();
        assertThat(jget(base+"/spus?folderId=none").get("total").asInt()).isEqualTo(1);
        jput(base+"/spus/"+id+"/folder","{\"folderId\":\"f-"+client.substring(0,8)+"\"}",200);
        assertThat(jget(base+"/spus?folderId=f-"+client.substring(0,8)).get("total").asInt()).isEqualTo(1);
        assertThat(jget(base+"/spus?folderId=none").get("total").asInt()).isZero();
        jput(base+"/spus/"+id+"/folder","{\"folderId\":\"nope\"}",404);
    }
    @Test void legacyDossierRowsConvertToDimensions() throws Exception {
        var spu=newSpu("旧档案");String sku=spu.get("skus").get(0).get("id").asText();
        db.update("INSERT INTO product_dossier_versions(id,client_id,owner_type,owner_id,version,dimensions_json,status,analyzer,created_at) VALUES('lv-"+client+"',?,'SKU',?,1,?,'APPROVED','legacy',?)",
            client,sku,"{\"appearance\":\"灰色鞋面\",\"showcase_points\":[{\"part\":\"鞋面\",\"where\":\"上\",\"what\":\"网眼\"}]}",Timestamp.valueOf(LocalDateTime.now()));
        db.update("INSERT INTO product_dossiers(owner_type,owner_id,client_id,current_version,draft_version,status,updated_at) VALUES('SKU',?,?,1,NULL,'APPROVED',?)",sku,client,Timestamp.valueOf(LocalDateTime.now()));
        var d=jget(base+"/products/"+sku+"/dossier");
        assertThat(d.toString()).contains("灰色鞋面").contains("鞋面：网眼");
        assertThat(facade.requireApproved(client,sku).version()).isEqualTo(1);
    }
    @Test void importCsvCreatesSpusAndSkusAsync() throws Exception {
        String csv="﻿SPU名称,SKU编码,SKU名称,规格,卖点,标价\n运动鞋,IMP-1,红色,40,轻便;透气,199\n运动鞋,IMP-2,蓝色,41,,209.5\n背包,,,,,\n运动鞋,IMP-1,重复,,,\n";
        var res=mvc.perform(multipart(base+"/products/import").file(new MockMultipartFile("table","t.csv","text/csv",csv.getBytes("UTF-8"))).with(user("admin")).with(csrf()))
            .andExpect(status().isAccepted()).andReturn();
        String task=json.readTree(res.getResponse().getContentAsString()).get("taskId").asText();
        assertThat(runner.runOnce()).isTrue();
        var t=jget(base+"/tasks/"+task);
        assertThat(t.get("status").asText()).isEqualTo("SUCCEEDED");
        assertThat(jget(base+"/spus").get("total").asInt()).isEqualTo(2);
        var skus=jget(base+"/products?q=运动鞋");
        assertThat(skus.get("total").asInt()).isEqualTo(2);
        mvc.perform(multipart(base+"/products/import").file(new MockMultipartFile("table","t.xlsx","application/octet-stream",new byte[]{1})).with(user("admin")).with(csrf())).andExpect(status().isBadRequest());
    }
}
