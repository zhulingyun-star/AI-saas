package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import com.shangzhen.workbench.asset.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import java.nio.file.*;
import java.util.*;
import java.util.zip.ZipInputStream;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** B3 资产库：分区筛选、分组计数、批量部分失败、ASSET_IN_USE、导出与导出状态、JIANYING 501、旧接口兼容。 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:assetlib;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/assetlib-media","app.worker-delay=3600000","app.storyboard.poll-delay=3600000","app.product-analysis.poll-delay=3600000","app.task-runner.delay-ms=3600000","app.ai.mode=local"})
@AutoConfigureMockMvc
@Import(AssetLibraryTest.Config.class)
class AssetLibraryTest {
    static final Set<String> IN_USE=new HashSet<>();
    @TestConfiguration static class Config {
        @Bean AssetUsageChecker testChecker(){return (c,id)->IN_USE.contains(id);}
    }
    @Autowired Store s;@Autowired MockMvc mvc;@Autowired AssetFacade facade;@Autowired AssetExportService exports;
    String client,base,out1,out2;

    @BeforeEach void setup() throws Exception {
        client=Store.id();base="/api/clients/"+client;IN_USE.clear();
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","资产库测试","美妆",Store.now());
        out1=output("成片A.mp4","REMAKE","spu1","P1");out2=output("成片B.mp4","QUICK","spu2","P2");
    }
    String output(String name,String mode,String spu,String project) throws Exception {
        String stored=Store.id()+".mp4";Files.createDirectories(Path.of("target/assetlib-media"));Files.write(Path.of("target/assetlib-media").resolve(stored),("video-"+name).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return facade.registerOutput(new AssetFacade.OutputSpec(client,name,"video/mp4",10,stored,"admin",project,"项目"+project,"cr-"+project,mode,spu,null,"店铺1"));
    }
    ResultActions call(MockHttpServletRequestBuilder req,Object body) throws Exception {
        if(body!=null) req=req.contentType(MediaType.APPLICATION_JSON).content(s.write(body));
        return mvc.perform(req.with(user("admin")).with(csrf()));
    }
    JsonNode json(ResultActions r) throws Exception {return s.json.readTree(r.andReturn().getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8));}
    JsonNode upload(String category,String name,String tags) throws Exception {
        var req=multipart(base+"/assets").file(new MockMultipartFile("file",name,"image/png","png-bytes".getBytes())).param("section","MATERIAL").param("category",category);
        if(tags!=null) req.param("tags",tags);
        return json(mvc.perform(req.with(user("admin")).with(csrf())).andExpect(status().isCreated())).get(0);
    }

    @Test void sectionsFiltersGroupsAndCounts() throws Exception {
        JsonNode model=upload("MODEL","模特1.png","夏季,新款");upload("OUTFIT","穿搭1.png",null);
        mvc.perform(get(base+"/assets").param("tab","PLATFORM").with(user("intruder"))).andExpect(status().isNotFound());
        // 分区
        assertThat(json(call(get(base+"/assets?section=OUTPUT"),null)).path("total").asInt()).isEqualTo(2);
        assertThat(json(call(get(base+"/assets?section=MATERIAL"),null)).path("total").asInt()).isEqualTo(2);
        // 页签：平台生产=成片，我的上传=自有素材
        assertThat(json(call(get(base+"/assets?tab=PLATFORM"),null)).path("total").asInt()).isEqualTo(2);
        assertThat(json(call(get(base+"/assets?tab=UPLOAD"),null)).path("total").asInt()).isEqualTo(2);
        // 组合筛选
        var r=json(call(get(base+"/assets?tab=UPLOAD&section=MATERIAL&category=MODEL&q=模特"),null));
        assertThat(r.path("total").asInt()).isEqualTo(1);
        assertThat(r.path("items").get(0).path("category").asText()).isEqualTo("MODEL");
        assertThat(r.path("items").get(0).path("tags").path("custom").toString()).contains("夏季","新款");
        assertThat(json(call(get(base+"/assets?section=OUTPUT&creationMode=REMAKE"),null)).path("total").asInt()).isEqualTo(1);
        assertThat(json(call(get(base+"/assets?section=OUTPUT&spuId=spu2"),null)).path("total").asInt()).isEqualTo(1);
        assertThat(json(call(get(base+"/assets?section=OUTPUT&projectId=P1&exportStatus=EXPORTED"),null)).path("total").asInt()).isEqualTo(0);
        assertThat(json(call(get(base+"/assets?section=OUTPUT&type=IMAGE"),null)).path("total").asInt()).isEqualTo(0);
        assertThat(json(call(get(base+"/assets?section=OUTPUT&shop=店铺1"),null)).path("total").asInt()).isEqualTo(2);
        assertThat(json(call(get(base+"/assets?section=MATERIAL&createdFrom=2999-01-01"),null)).path("total").asInt()).isEqualTo(0);
        call(get(base+"/assets?tab=BOGUS"),null).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        // 分页
        var page=json(call(get(base+"/assets?section=OUTPUT&pageSize=1&page=2&sort=name:asc"),null));
        assertThat(page.path("items").size()).isEqualTo(1);assertThat(page.path("items").get(0).path("name").asText()).isEqualTo("成片B.mp4");assertThat(page.path("total").asInt()).isEqualTo(2);
        // 分组计数
        var byMode=json(call(get(base+"/assets/groups?section=OUTPUT&by=mode"),null));
        assertThat(byMode.toString()).contains("\"key\":\"REMAKE\"","\"key\":\"QUICK\"");
        var byProject=json(call(get(base+"/assets/groups?section=OUTPUT&by=project"),null));
        assertThat(byProject.get(0).path("key").asText()).isEqualTo("ALL");assertThat(byProject.get(0).path("count").asInt()).isEqualTo(2);
        var mat=json(call(get(base+"/assets/groups?section=MATERIAL"),null));
        assertThat(mat.size()).isEqualTo(6);assertThat(mat.get(0).path("count").asInt()).isEqualTo(2);
        for(JsonNode g:mat) if(g.path("key").asText().equals("MODEL")) assertThat(g.path("count").asInt()).isEqualTo(1);
        // 页签计数 + 收藏
        call(put(base+"/assets/"+model.path("id").asText()+"/favorite"),Map.of("favorite",true)).andExpect(status().isOk()).andExpect(jsonPath("$.favorite").value(true));
        var counts=json(call(get(base+"/assets/counts"),null));
        assertThat(counts.path("PLATFORM").asInt()).isEqualTo(2);assertThat(counts.path("UPLOAD").asInt()).isEqualTo(2);assertThat(counts.path("FAVORITE").asInt()).isEqualTo(1);
        assertThat(json(call(get(base+"/assets?tab=FAVORITE"),null)).path("items").get(0).path("id").asText()).isEqualTo(model.path("id").asText());
        // 详情的上一个/下一个
        var d=json(call(get(base+"/assets/"+out1+"?section=OUTPUT&sort=name:asc"),null));
        assertThat(d.path("nextId").asText()).isEqualTo(out2);assertThat(d.path("prevId").asText("")).isEmpty();
    }

    @Test void uploadRulesAndRevisionConflict() throws Exception {
        mvc.perform(multipart(base+"/assets").file(new MockMultipartFile("file","x.svg","image/svg+xml","<svg/>".getBytes())).with(user("admin")).with(csrf())).andExpect(status().isBadRequest());
        mvc.perform(multipart(base+"/assets").file(new MockMultipartFile("file","x.png","image/png","a".getBytes())).param("section","OUTPUT").with(user("admin")).with(csrf())).andExpect(status().isBadRequest());
        JsonNode a=upload("VOICE","配音.png",null);
        assertThat(a.path("library").asText()).isEqualTo("UPLOAD");assertThat(a.path("section").asText()).isEqualTo("MATERIAL");
        call(put(base+"/assets/"+a.path("id").asText()),Map.of("name","新名字","tags",List.of("x"),"revision",0)).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("新名字")).andExpect(jsonPath("$.revision").value(1));
        call(put(base+"/assets/"+a.path("id").asText()),Map.of("name","又改","revision",0)).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVISION_CONFLICT"));
        // 文件夹
        var f=json(call(post(base+"/asset-folders"),Map.of("name","夏季")).andExpect(status().isCreated()));
        call(put(base+"/assets/"+a.path("id").asText()),Map.of("folderId",f.path("id").asText(),"revision",1)).andExpect(status().isOk());
        call(delete(base+"/asset-folders/"+f.path("id").asText()),null).andExpect(status().isBadRequest());
        assertThat(json(call(get(base+"/assets?section=MATERIAL&folderId="+f.path("id").asText()),null)).path("total").asInt()).isEqualTo(1);
    }

    @Test void batchPartialFailureAndAssetInUse() throws Exception {
        JsonNode a=upload("MODEL","a.png",null),b=upload("MODEL","b.png",null);
        String ia=a.path("id").asText(),ib=b.path("id").asText();IN_USE.add(ib);
        var res=json(call(post(base+"/assets/batch"),Map.of("ids",List.of(ia,ib,"missing"),"action","delete")).andExpect(status().isOk()));
        assertThat(res.path("succeeded").asInt()).isEqualTo(1);
        assertThat(res.path("failed").toString()).contains("ASSET_IN_USE","NOT_FOUND");
        call(get(base+"/assets/"+ia),null).andExpect(status().isNotFound());
        call(delete(base+"/assets/"+ib),null).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ASSET_IN_USE"));
        var tag=json(call(post(base+"/assets/batch"),Map.of("ids",List.of(ib,out1),"action","tag","params",Map.of("tags",List.of("促销")))));
        assertThat(tag.path("succeeded").asInt()).isEqualTo(2);
        assertThat(json(call(get(base+"/assets/"+out1),null)).path("tags").path("custom").toString()).contains("促销");
        var mv=json(call(post(base+"/assets/batch"),Map.of("ids",List.of(ib),"action","favorite")));
        assertThat(mv.path("succeeded").asInt()).isEqualTo(1);
        call(post(base+"/assets/batch"),Map.of("ids",List.of(ib),"action","explode")).andExpect(status().isBadRequest());
        call(delete(base+"/assets/"+out2),null).andExpect(status().isNoContent());
    }

    @Test void singleAndBatchExportUpdateStateAndJianyingIsReserved() throws Exception {
        assertThat(json(call(get(base+"/assets/"+out1),null)).path("export").path("status").asText()).isEqualTo("NOT_EXPORTED");
        var one=call(get(base+"/assets/"+out1+"/export?format=FILE"),null).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(new String(one.getContentAsByteArray(),java.nio.charset.StandardCharsets.UTF_8)).isEqualTo("video-成片A.mp4");assertThat(one.getHeader("Content-Disposition")).contains("attachment");
        var ex=json(call(get(base+"/assets/"+out1),null)).path("export");
        assertThat(ex.path("status").asText()).isEqualTo("EXPORTED");assertThat(ex.path("count").asInt()).isEqualTo(1);assertThat(ex.path("exportedAt").asText()).isNotBlank();
        // 预览不计入导出
        call(get(base+"/assets/"+out2+"/file"),null).andExpect(status().isOk());
        assertThat(json(call(get(base+"/assets/"+out2),null)).path("export").path("status").asText()).isEqualTo("NOT_EXPORTED");
        // 批量 zip，含一个缺失 id
        String task=json(call(post(base+"/assets/export"),Map.of("ids",List.of(out1,out2,"missing"),"format","FILE")).andExpect(status().isAccepted())).path("taskId").asText();
        JsonNode st=null;for(int i=0;i<100;i++){st=json(call(get(base+"/assets/export/"+task),null));if(st.path("status").asText().equals("SUCCEEDED")||st.path("status").asText().equals("FAILED"))break;Thread.sleep(50);}
        assertThat(st.path("status").asText()).isEqualTo("SUCCEEDED");assertThat(st.path("failed").toString()).contains("missing");
        byte[] zip=call(get(st.path("downloadUrl").asText()),null).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        var names=new ArrayList<String>();try(var z=new ZipInputStream(new java.io.ByteArrayInputStream(zip))){for(var e=z.getNextEntry();e!=null;e=z.getNextEntry())names.add(e.getName());}
        assertThat(names).containsExactlyInAnyOrder("成片A.mp4","成片B.mp4");
        var after=json(call(get(base+"/assets/"+out1),null)).path("export");assertThat(after.path("count").asInt()).isEqualTo(2);
        assertThat(json(call(get(base+"/assets/"+out2),null)).path("export").path("status").asText()).isEqualTo("EXPORTED");
        assertThat(json(call(get(base+"/assets?section=OUTPUT&exportStatus=EXPORTED"),null)).path("total").asInt()).isEqualTo(2);
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM asset_exports WHERE client_id=?",Integer.class,client)).isEqualTo(3);
        call(get(base+"/assets/export/nope"),null).andExpect(status().isNotFound());
        // JIANYING
        call(get(base+"/assets/"+out1+"/export?format=JIANYING"),null).andExpect(status().isNotImplemented()).andExpect(jsonPath("$.code").value("FEATURE_RESERVED"));
        call(post(base+"/assets/export"),Map.of("ids",List.of(out1),"format","JIANYING")).andExpect(status().isNotImplemented()).andExpect(jsonPath("$.code").value("FEATURE_RESERVED"));
        call(get(base+"/assets/"+out1+"/export?format=XYZ"),null).andExpect(status().isBadRequest());
    }

    @Test void legacyAssetEndpointsKeepTheirShapes() throws Exception {
        var legacy=json(mvc.perform(multipart(base+"/assets").file(new MockMultipartFile("file","a.png","image/png","abc".getBytes())).param("kind","PRODUCT").param("productName","测试商品").param("sku","T-1").with(user("admin")).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("$.metadata.productName").value("测试商品")));
        String id=legacy.path("id").asText();
        assertThat(json(call(get(base+"/assets"),null)).isArray()).isTrue();
        call(put(base+"/assets/"+id),Map.of("name","改名.png","kind","PRODUCT","sku","T-2","tags","","metadata",Map.of("productName","新名"))).andExpect(status().isOk()).andExpect(jsonPath("$.sku").value("T-2")).andExpect(jsonPath("$.metadata.productName").value("新名"));
        call(get(base+"/assets/"+id+"/file"),null).andExpect(status().isOk()).andExpect(content().string("abc"));
        // 旧素材在新列表中归入生产资料
        assertThat(json(call(get(base+"/assets?section=MATERIAL"),null)).path("total").asInt()).isEqualTo(1);
    }
}
