package com.shangzhen.workbench;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * 故事模式：对话 → 剧本 → 分镜 → 出片。本地模式（AI_MODE=local）+ 视频接口是桩；
 * AI 路径把 AiService.structured（真正调模型的那一层）换成桩，校验、合并、合规检查都走真的；不调任何真实模型或视频接口。
 */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:storyflow;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE","app.storage=./target/storyflow-media","app.worker-delay=3600000","app.storyboard.poll-delay=3600000","app.product-analysis.poll-delay=3600000","app.remake-draft.poll-delay=3600000","app.ai.mode=local"})
@AutoConfigureMockMvc
class StoryFlowTest {
    @Autowired Store s;@Autowired MockMvc mvc;
    @MockitoBean VideoApiClient video;@MockitoBean OssReferenceService oss;@MockitoSpyBean AiService ai;
    @MockitoSpyBean ProductAnalysisService analysis;@Autowired JobWorker worker;
    String client,shoe,base,tag;

    @BeforeEach void setup() throws Exception {
        client=Store.id();shoe=Store.id();base="/api/clients/"+client;tag=Long.toString(System.nanoTime(),36);
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",client,"admin","故事测试","鞋子",Store.now());
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",shoe,client,shoe+".png","PRODUCT","NB-992","","image/png",3,shoe+".png",s.write(Map.of("productName","新百伦跑鞋","productGroupId","g-run")),Store.now());
        call(put(base+"/product-groups/"+shoe+"/understanding"),Map.of("revision",0,"understanding",Map.of("core",List.of("灰色拼接鞋面","侧面 N 字标识"),"scene",List.of("下班夜跑")))).andExpect(status().isOk());
        call(post(base+"/product-groups/"+shoe+"/personas"),Map.of("name","下班跑步的上班族","pain","下班累了不想动","hooks",List.of("痛点型"))).andExpect(status().isOk());
        when(video.enabled()).thenReturn(false);
    }
    ResultActions call(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req,Object body) throws Exception {return as("admin",req,body);}
    ResultActions as(String user,org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req,Object body) throws Exception {
        if(body!=null) req=req.contentType(MediaType.APPLICATION_JSON).content(s.write(body));
        return mvc.perform(req.with(user(user)).with(csrf()));
    }
    JsonNode json(ResultActions r) throws Exception {return s.json.readTree(r.andReturn().getResponse().getContentAsString());}
    String create() throws Exception {
        return json(call(post(base+"/project-library/projects"),Map.of("mode","STORY","productAnchorId",shoe,"ratio","9:16","resolution","720p","facts","外观：灰白拼色网眼鞋面\n侧面 N 字标识","factsConfirmed",true)).andExpect(status().isOk())).path("id").asText();
    }
    JsonNode flow(String id) throws Exception {return json(call(get(base+"/projects/"+id+"/flow"),null).andExpect(status().isOk()));}
    @SuppressWarnings("unchecked") Map<String,Object> map(JsonNode n){return s.json.convertValue(n,Map.class);}
    @SuppressWarnings("unchecked") List<Map<String,Object>> list(JsonNode n){return s.json.convertValue(n,List.class);}
    static Map<String,Object> scene(String place,String action,List<Map<String,String>> lines){return new LinkedHashMap<>(Map.of("place",place,"time","晚上","action",action,"lines",lines,"mood","放松","product","换鞋时露出鞋面"));}
    Map<String,Object> script(){
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("title","下班夜跑");m.put("logline","累了一天的小林换上跑鞋出门夜跑");m.put("duration",15);
        m.put("characters",List.of(Map.of("name","小林","role","上班族","look","二十多岁，短发，灰色卫衣")));
        m.put("places",List.of(Map.of("name","玄关","look","暖黄灯")));
        m.put("scenes",List.of(scene("玄关","小林下班回家，坐下换鞋",List.of(Map.of("who","旁白","text","累了一天"))),scene("江边步道","小林在江边慢跑",List.of(Map.of("who","小林","text","跑起来就不累了")))));
        return m;
    }
    void stubTurn(String reply,Map<String,Object> patch) throws Exception {doReturn(new AiService.StoryTurnDraft(reply,patch)).when(ai).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));}
    static AiService.StoryShotDraft shot(String scene,int d,String prompt,String line){
        return new AiService.StoryShotDraft(scene,d,"固定中景","暖光",prompt+"的画面","换鞋","鞋面特写",line==null?List.of():List.of(new AiService.StoryLineDraft("旁白",line)),"开门声",prompt);
    }

    @Test void localModeDisablesChatButAllowsManualScriptBoardAndOutput() throws Exception {
        String id=create();
        JsonNode f=flow(id);
        assertThat(f.path("mode").asText()).isEqualTo("STORY");assertThat(f.path("aiEnabled").asBoolean()).isFalse();
        assertThat(f.path("project").path("flow").asBoolean()).isTrue();assertThat(f.path("project").path("mode").asText()).isEqualTo("STORY");
        assertThat(f.path("script").path("saved").asBoolean()).isFalse();
        // 商品是固定道具，按商品库和已核对的事实写
        JsonNode prop=f.path("script").path("data").path("props").path(0);
        assertThat(prop.path("id").asText()).isEqualTo("product");assertThat(prop.path("name").asText()).isEqualTo("新百伦跑鞋");assertThat(prop.path("look").asText()).contains("灰白拼色网眼鞋面");
        // 没有文字模型：对话 503，不存任何消息、不编回复
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","下班累了回家换上这双鞋去夜跑")).andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.message").value("还没配置文字模型，暂时不能对话"));
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_messages WHERE project_id=?",Integer.class,id)).isZero();
        verify(ai,never()).structured(anyString(),anyString(),any());
        // 手写剧本：不完整不能确认；revision 不对 409
        Map<String,Object> sc=script();
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",Map.of("title",""),"confirmed",true)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("剧本还没有标题"));
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",sc,"confirmed",false)).andExpect(status().isOk()));
        assertThat(f.path("script").path("revision").asInt()).isEqualTo(1);assertThat(f.path("script").path("source").asText()).isEqualTo("MANUAL");
        assertThat(f.path("script").path("data").path("scenes").path(1).path("id").asText()).isEqualTo("s2");
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",sc,"confirmed",true)).andExpect(status().isConflict());
        // 剧本没确认不能拆分镜
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",true)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("先确认剧本再拆分镜"));
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",1,"script",map(f.path("script").path("data")),"confirmed",true)).andExpect(status().isOk()));
        assertThat(f.path("script").path("confirmed").asBoolean()).isTrue();
        // AI 拆分镜 503；按分场自己写：每场一镜，时长平分，提示词空着
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isServiceUnavailable());
        f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",true)).andExpect(status().isOk()));
        JsonNode b=f.path("board");
        assertThat(b.path("source").asText()).isEqualTo("MANUAL");assertThat(b.path("shots").size()).isEqualTo(2);
        assertThat(b.path("shots").path(0).path("duration").asInt()).isEqualTo(8);assertThat(b.path("shots").path(1).path("end").asDouble()).isEqualTo(15.0);
        assertThat(b.path("shots").path(0).path("prompt").asText()).isEmpty();assertThat(b.path("shots").path(0).path("origin").isMissingNode()||b.path("shots").path(0).path("origin").isNull()).isTrue();
        List<Map<String,Object>> shots=list(b.path("shots"));
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("镜头 1 还没写出片提示词"));
        shots.get(0).put("prompt","小林坐在玄关换上灰白跑鞋");shots.get(1).put("prompt","小林在江边夜跑，鞋面反光");shots.get(1).put("duration",9);
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("镜头加起来 17 秒，要等于剧本的 15 秒"));
        shots.get(1).put("duration",7);shots.get(1).put("sceneId","nope");
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isBadRequest());
        shots.get(1).put("sceneId","s2");
        // 出片前分镜没确认：不能出
        call(post(base+"/projects/"+id+"/versions"),Map.of("segments",List.of(Map.of("key","style","title","x","text","x")),"confirmed",true)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("先确认分镜再出片"));
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        assertThat(f.path("board").path("confirmed").asBoolean()).isTrue();
        JsonNode seg=f.path("board").path("draftSegments");
        assertThat(seg.path(0).path("text").asText()).contains("时长 15 秒").contains("小林（上班族）：二十多岁，短发，灰色卫衣").contains("玄关：暖黄灯");
        assertThat(seg.path(1).path("text").asText()).startsWith("第 1 镜（第 0.0~8.0 秒）：小林坐在玄关换上灰白跑鞋").contains("画外音").contains("「累了一天」");
        assertThat(seg.path(2).path("text").asText()).contains("人物对白").contains("小林：「跑起来就不累了」");
        assertThat(f.path("project").path("story").path("boardConfirmed").asBoolean()).isTrue();
        // 出片：视频接口没启用只记下来，不发出；没有任何费用说法
        JsonNode v=json(call(post(base+"/projects/"+id+"/versions"),Map.of("segments",list(seg),"note","","confirmed",true)).andExpect(status().isOk()));
        assertThat(v.path("status").asText()).isEqualTo("BLOCKED");assertThat(v.path("message").asText()).doesNotContain("费用");assertThat(v.path("no").asInt()).isEqualTo(1);
        verify(video,never()).submit(anyString(),anyInt(),anyList(),anyString(),anyString());
        // 剧本再改：分镜过期、要重新确认，出片拦住
        Map<String,Object> sc2=map(flow(id).path("script").path("data"));sc2.put("title","雨夜跑步");
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",2,"script",sc2,"confirmed",false)).andExpect(status().isOk()));
        assertThat(f.path("board").path("stale").asBoolean()).isTrue();assertThat(f.path("board").path("confirmed").asBoolean()).isFalse();
        call(post(base+"/projects/"+id+"/versions"),Map.of("segments",list(seg),"note","再来","confirmed",true)).andExpect(status().isBadRequest());
        // 资产库认得故事：创作方式 STORY，方向是剧本标题，场景是第一场
        s.db.update("UPDATE jobs SET status='REVIEW',output_name='x.mp4' WHERE project_id=?",id);
        JsonNode lib=json(call(get(base+"/video-library"),null).andExpect(status().isOk())).path("videos").path(0);
        assertThat(lib.path("mode").asText()).isEqualTo("STORY");assertThat(lib.path("direction").path("title").asText()).isEqualTo("下班夜跑");
        assertThat(lib.path("scene").asText()).isEqualTo("玄关");assertThat(lib.path("projectPath").asText()).isEqualTo("/p/"+id);
        assertThat(lib.path("standardName").asText()).contains("短视频");
    }

    @Test void chatTurnsAreStoredInOrderAndPatchesMergeWithConflicts() throws Exception {
        doReturn(true).when(ai).enabled();
        String id=create();
        Map<String,Object> patch=script();patch.put("props",List.of(Map.of("id","product","name","乱改的商品名")));
        stubTurn("先按夜跑写了两场。想要什么情绪？",patch);
        JsonNode f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","下班累了回家换上这双鞋去夜跑")).andExpect(status().isOk()));
        JsonNode msgs=f.path("messages");
        assertThat(msgs.size()).isEqualTo(2);
        assertThat(msgs.path(0).path("role").asText()).isEqualTo("user");assertThat(msgs.path(0).path("seq").asInt()).isEqualTo(1);assertThat(msgs.path(0).path("content").asText()).isEqualTo("下班累了回家换上这双鞋去夜跑");
        assertThat(msgs.path(1).path("role").asText()).isEqualTo("assistant");assertThat(msgs.path(1).path("seq").asInt()).isEqualTo(2);assertThat(msgs.path(1).path("scriptRevision").asInt()).isEqualTo(1);
        assertThat(msgs.path(1).path("changes").toString()).contains("title").contains("scenes.s1").contains("characters.c1");
        assertThat(f.path("script").path("source").asText()).isEqualTo("AI");assertThat(f.path("script").path("origin").path("title").asText()).isEqualTo("下班夜跑");
        // 商品道具改不了
        assertThat(f.path("script").path("data").path("props").path(0).path("name").asText()).isEqualTo("新百伦跑鞋");
        // 模型拿到的上下文：已核对的商品事实、商品理解、人群，还有当前剧本和用户这句
        @SuppressWarnings("unchecked") ArgumentCaptor<String> input=ArgumentCaptor.forClass(String.class);
        verify(ai).structured(anyString(),input.capture(),eq(AiService.StoryTurnDraft.class));
        assertThat(input.getValue()).contains("灰色拼接鞋面").contains("下班跑步的上班族").contains("灰白拼色网眼鞋面").contains("下班累了回家换上这双鞋去夜跑").contains("\"hasPrice\":false");
        // 第二回合：「第二场改成雨夜」只改第二场
        stubTurn("第二场改成了雨夜。",Map.of("scenes",List.of(Map.of("id","s2","place","雨夜的江边步道"))));
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",1,"text","第二场改成雨夜")).andExpect(status().isOk()));
        assertThat(f.path("changes").toString()).isEqualTo("[\"scenes.s2.place\"]");
        assertThat(f.path("script").path("data").path("scenes").path(1).path("place").asText()).isEqualTo("雨夜的江边步道");
        assertThat(f.path("script").path("data").path("scenes").path(1).path("action").asText()).isEqualTo("小林在江边慢跑");
        assertThat(f.path("script").path("data").path("scenes").path(0).path("place").asText()).isEqualTo("玄关");
        assertThat(f.path("messages").size()).isEqualTo(4);assertThat(f.path("messages").path(3).path("scriptRevision").asInt()).isEqualTo(2);
        // 只回话不改剧本：消息照存，剧本版本不动
        stubTurn("好的，再说说想要的情绪？",null);
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",2,"text","嗯")).andExpect(status().isOk()));
        assertThat(f.path("script").path("revision").asInt()).isEqualTo(2);assertThat(f.path("messages").path(5).path("scriptRevision").isMissingNode()||f.path("messages").path(5).path("scriptRevision").isNull()).isTrue();
        // 补丁合并：删一场、调顺序
        stubTurn("加了开场，删掉了原来的第二场。",Map.of("scenes",List.of(Map.of("place","地铁","action","小林挤地铁下班")),"remove",List.of("s2"),"order",List.of("s3","s1")));
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",2,"text","前面加一场地铁，删掉江边")).andExpect(status().isOk()));
        JsonNode scenes=f.path("script").path("data").path("scenes");
        assertThat(scenes.size()).isEqualTo(2);assertThat(scenes.path(0).path("place").asText()).isEqualTo("地铁");assertThat(scenes.path(1).path("id").asText()).isEqualTo("s1");
        assertThat(f.path("changes").toString()).isEqualTo("[\"scenes.s3\",\"removed.scenes.s2\"]");
        // 手动改了剧本以后，拿旧版本号再对话 → 409，什么都不存
        int rev=f.path("script").path("revision").asInt();
        Map<String,Object> sc=map(f.path("script").path("data"));sc.put("logline","手动改的梗概");
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",rev,"script",sc,"confirmed",false)).andExpect(status().isOk()));
        assertThat(f.path("script").path("source").asText()).isEqualTo("MANUAL");assertThat(f.path("script").path("origin").path("logline").asText()).isNotEqualTo("手动改的梗概");
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",rev,"text","再改改")).andExpect(status().isConflict());
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_messages WHERE project_id=?",Integer.class,id)).isEqualTo(8);
        // 每一版剧本都有快照，消息引用得上
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_script_snapshots WHERE project_id=?",Integer.class,id)).isEqualTo(4);
        assertThat(s.db.queryForObject("SELECT script_json FROM project_story_script_snapshots WHERE project_id=? AND revision=2",String.class,id)).contains("雨夜的江边步道");
        // 补丁格式不对（顺序对不上）：502，不存
        stubTurn("调了顺序",Map.of("order",List.of("s9")));
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",rev+1,"text","调顺序")).andExpect(status().isBadGateway());
        // 模型出错：502，不存，剧本不动（页面上保留这句可以重试）
        doThrow(new IllegalStateException("boom")).when(ai).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",rev+1,"text","再改改")).andExpect(status().isBadGateway());
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_messages WHERE project_id=?",Integer.class,id)).isEqualTo(8);
        assertThat(flow(id).path("script").path("revision").asInt()).isEqualTo(rev+1);
    }

    @Test void complianceRejectsMadeUpPriceAndHealthClaimsInAiLines() throws Exception {
        doReturn(true).when(ai).enabled();
        String id=create();
        Map<String,Object> bad=script();
        bad.put("scenes",List.of(scene("直播间","主播举起鞋子",List.of(Map.of("who","旁白","text","今天只要99元")))));
        stubTurn("写好了",bad);
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","写个带价格的")).andExpect(status().isBadGateway())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品资料里没有价格")));
        bad.put("scenes",List.of(scene("玄关","换鞋",List.of(Map.of("who","旁白","text","穿上能治疗膝盖疼")))));
        stubTurn("写好了",bad);
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","写功效")).andExpect(status().isBadGateway())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("治疗")));
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_messages WHERE project_id=?",Integer.class,id)).isZero();
        // 回复里提到“价格”不算（只查剧本里的文字）；极限词只提醒，收下（页面上用同一套规则高亮）
        bad.put("scenes",List.of(scene("玄关","换鞋",List.of(Map.of("who","旁白","text","这是最舒服的一双")))));
        stubTurn("商品资料里没有价格，所以没写价格。",bad);
        JsonNode f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","写个舒服的")).andExpect(status().isOk()));
        assertThat(f.path("script").path("data").path("scenes").path(0).path("lines").path(0).path("text").asText()).isEqualTo("这是最舒服的一双");
        assertThat(AdCheck.check("这是最舒服的一双",false,List.of())).extracting(AdCheck.Hit::cat).containsExactly("ext");
        assertThat(AdCheck.check("最近很累",false,List.of())).isEmpty();
        // 「治愈」说的是情绪时不算治病功效；说能治好什么才算
        assertThat(AdCheck.check("轻松治愈的感觉",false,List.of())).isEmpty();
        assertThat(AdCheck.check("周末很治愈",false,List.of())).isEmpty();
        assertThat(AdCheck.check("治愈系的一天",false,List.of())).isEmpty();
        assertThat(AdCheck.check("温暖治愈的旁白声",false,List.of())).isEmpty();
        assertThat(AdCheck.check("穿上能治愈脚痛",false,List.of())).extracting(AdCheck.Hit::cat).contains("med");
        assertThat(AdCheck.check("治愈脚气",false,List.of())).extracting(AdCheck.Hit::cat).contains("med");
        // 模型把场景写成编号、把内部 id 写进文字里：整理成场景名、去掉 id
        StoryScripts.Script cl=StoryScripts.clean(Map.of("duration",15,
            "places",List.of(Map.of("name","玄关","look","暖光"),Map.of("name","街角","look","夕阳")),
            "scenes",List.of(Map.of("place","p2","action","走过","product","鞋子（id=product）特写"),Map.of("place","l1","action","换鞋"))),
            StoryScripts.productProp("鞋子","灰色"));
        assertThat(cl.scenes()).extracting(StoryScripts.Scene::place).containsExactly("街角","玄关");
        assertThat(cl.scenes().get(0).product()).isEqualTo("鞋子特写");
        // 第一次写了不能说的话：自动让 AI 重写一次，第二次干净就收下，并告诉了模型原因
        Map<String,Object> good=script();
        good.put("scenes",List.of(scene("玄关","换鞋",List.of(Map.of("who","旁白","text","周末出门走走")))));
        bad.put("scenes",List.of(scene("玄关","换鞋",List.of(Map.of("who","旁白","text","穿上能治疗膝盖疼")))));
        org.mockito.Mockito.clearInvocations(ai);
        doReturn(new AiService.StoryTurnDraft("写好了",bad),new AiService.StoryTurnDraft("换了个说法",good)).when(ai).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));
        String id2=create();
        JsonNode r2=json(call(post(base+"/projects/"+id2+"/story/turn"),Map.of("scriptRevision",0,"text","再写一版")).andExpect(status().isOk()));
        assertThat(r2.path("script").path("data").path("scenes").path(0).path("lines").path(0).path("text").asText()).isEqualTo("周末出门走走");
        verify(ai,times(2)).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));
        verify(ai).structured(argThat(x->x.contains("「治疗」")),anyString(),eq(AiService.StoryTurnDraft.class));
        stubTurn("写好了",bad);
        assertThat(AdCheck.check("到手价 ¥199",true,List.of())).isEmpty();
        assertThat(AdCheck.productWords(List.of(Map.of("point","不能说“真皮材质”")))).contains("真皮材质","真皮");
        // 拆分镜：提示词里编价格也不收
        Map<String,Object> sc=map(f.path("script").path("data"));
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",1,"script",sc,"confirmed",true)).andExpect(status().isOk()));
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s1",5,"开箱",null),shot("s1",5,"特写",null),shot("s1",5,"半价秒杀",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isBadGateway());
        assertThat(flow(id).path("board").path("saved").asBoolean()).isFalse();
    }

    @Test void aiSplitsBoardAndRewritesOneShotWithStubs() throws Exception {
        doReturn(true).when(ai).enabled();
        String id=create();
        JsonNode f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",script(),"confirmed",true)).andExpect(status().isOk()));
        // 镜头时长加起来不对 / 分场 id 不存在 / 顺序倒了：都不收，分镜不动
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s1",5,"a",null),shot("s1",5,"b",null),shot("s2",4,"c",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isBadGateway());
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s1",5,"a",null),shot("s9",5,"b",null),shot("s2",5,"c",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isBadGateway());
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s2",5,"a",null),shot("s1",5,"b",null),shot("s2",5,"c",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isBadGateway());
        assertThat(flow(id).path("board").path("saved").asBoolean()).isFalse();
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s1",4,"小林推门进玄关","累了一天"),shot("s1",4,"小林换上灰白跑鞋",null),shot("s2",7,"小林在江边夜跑","跑起来就不累了")))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isOk()));
        JsonNode b=f.path("board");
        assertThat(b.path("source").asText()).isEqualTo("AI");assertThat(b.path("shots").size()).isEqualTo(3);assertThat(b.path("revision").asInt()).isEqualTo(1);
        assertThat(b.path("shots").path(2).path("start").asDouble()).isEqualTo(8.0);assertThat(b.path("shots").path(2).path("prompt").asText()).isEqualTo("小林在江边夜跑");
        assertThat(b.path("shots").path(0).path("origin").path("prompt").asText()).isEqualTo("小林推门进玄关");
        // 拆分镜时模型拿到剧本（人物外观）和商品道具
        ArgumentCaptor<String> input=ArgumentCaptor.forClass(String.class);
        verify(ai,atLeastOnce()).structured(anyString(),input.capture(),eq(AiService.StoryShotsDraft.class));
        assertThat(input.getValue()).contains("二十多岁，短发，灰色卫衣").contains("\"id\":\"product\"");
        // 改一镜，再恢复 AI 原文
        List<Map<String,Object>> shots=list(b.path("shots"));
        shots.get(1).put("prompt","手改的提示词");
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",false)).andExpect(status().isOk()));
        assertThat(f.path("board").path("shots").path(1).path("prompt").asText()).isEqualTo("手改的提示词");assertThat(f.path("board").path("shots").path(1).path("origin").path("prompt").asText()).isEqualTo("小林换上灰白跑鞋");
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",false)).andExpect(status().isConflict());
        // 单镜重写：分场和时长不变，原文也换成新写的；分镜要重新确认
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",2,"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        assertThat(f.path("board").path("confirmed").asBoolean()).isTrue();
        doReturn(new AiService.StoryShotDraft(null,null,"慢推近","路灯冷光","雨夜里鞋面反光","小林系紧鞋带","鞋侧 N 字标识特写",List.of(new AiService.StoryLineDraft("小林","走，跑一圈")),"雨声","雨夜路灯下，小林低头系紧灰白跑鞋的鞋带")).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotDraft.class));
        call(post(base+"/projects/"+id+"/story/board/shots/k2/rewrite"),Map.of("revision",2,"instruction","改成雨夜")).andExpect(status().isConflict());
        call(post(base+"/projects/"+id+"/story/board/shots/zz/rewrite"),Map.of("revision",3,"instruction","")).andExpect(status().isNotFound());
        f=json(call(post(base+"/projects/"+id+"/story/board/shots/k2/rewrite"),Map.of("revision",3,"instruction","改成雨夜")).andExpect(status().isOk()));
        JsonNode k2=f.path("board").path("shots").path(1);
        assertThat(k2.path("prompt").asText()).startsWith("雨夜路灯下");assertThat(k2.path("origin").path("prompt").asText()).startsWith("雨夜路灯下");
        assertThat(k2.path("duration").asInt()).isEqualTo(4);assertThat(k2.path("sceneId").asText()).isEqualTo("s1");
        assertThat(k2.path("lines").path(0).path("who").asText()).isEqualTo("小林");
        assertThat(f.path("board").path("confirmed").asBoolean()).isFalse();
        verify(ai).structured(anyString(),argThat(x->x.contains("改成雨夜")&&x.contains("prev")),eq(AiService.StoryShotDraft.class));
        // 整段重拆：替换现在的分镜
        f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",4,"manual",false)).andExpect(status().isOk()));
        assertThat(f.path("board").path("shots").path(1).path("prompt").asText()).isEqualTo("小林换上灰白跑鞋");
    }

    @Test void rolesAndClientIsolation() throws Exception {
        String id=create();
        String viewer="viewer-"+tag,maker="maker-"+tag;
        for(String[] r:new String[][]{{viewer,"VIEWER"},{maker,"MAKER"}})
            as("admin",post("/api/team/members"),Map.of("username",r[0],"displayName","测试"+r[1],"role",r[1],"clientIds",List.of(client),"password","story-test-only-1234")).andExpect(status().isOk());
        as(viewer,get(base+"/projects/"+id+"/flow"),null).andExpect(status().isOk());
        as(viewer,put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",script(),"confirmed",false)).andExpect(status().isForbidden());
        as(viewer,post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","hi")).andExpect(status().isForbidden());
        as(maker,put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",script(),"confirmed",false)).andExpect(status().isOk());
        // 别的客户看不到
        as("intruder",get(base+"/projects/"+id+"/flow"),null).andExpect(status().isNotFound());
        as("intruder",post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","hi")).andExpect(status().isNotFound());
    }

    @Test void mergeAndDiffArePure() {
        StoryScripts.Prop product=StoryScripts.productProp("跑鞋","灰白");
        StoryScripts.Script a=StoryScripts.clean(script(),product);
        StoryScripts.Script b=StoryScripts.merge(a,Map.of("title","新标题","characters",List.of(Map.of("id","c1","look","长发")),"props",List.of(Map.of("name","耳机"))),product,s.json);
        assertThat(b.characters().get(0).name()).isEqualTo("小林");assertThat(b.characters().get(0).look()).isEqualTo("长发");
        assertThat(b.props()).extracting(StoryScripts.Prop::name).containsExactly("跑鞋","耳机");
        assertThat(StoryScripts.diff(a,b)).containsExactly("title","characters.c1","props.d1");
        StoryScripts.Script swapped=StoryScripts.merge(a,Map.of("order",List.of("s2")),product,s.json);
        assertThat(swapped.scenes()).extracting(StoryScripts.Scene::id).containsExactly("s2","s1");assertThat(StoryScripts.diff(a,swapped)).containsExactly("scenes.order");
        assertThatThrownBy(()->StoryScripts.merge(a,Map.of("duration",20),product,s.json)).hasMessageContaining("15、30 或 45 秒");
        assertThat(StoryScripts.merge(a,Map.of("remove",List.of("product")),product,s.json).props()).extracting(StoryScripts.Prop::id).containsExactly("product");
        // 风格和改编说明：补丁给了就改，diff 里看得到；adapt 只收 keep / change
        StoryScripts.Script c=StoryScripts.merge(a,Map.of("style","泰式广告","adapt",Map.of("keep","先惨后爽的反转","change","人物换成小猫","refs",List.of(Map.of("id","evil","name","乱写的")))),product,s.json);
        assertThat(c.style()).isEqualTo("泰式广告");assertThat(c.adapt().keep()).isEqualTo("先惨后爽的反转");assertThat(c.adapt().refs()).isEmpty();
        assertThat(StoryScripts.diff(a,c)).containsExactly("style","adapt");
    }

    // ---------- 讨论优先、参考视频改编、风格、活动、画面文案、纯净版、每镜参考图、指定商品图 ----------
    static final String REF_REPORT="""
        {"duration":12.0,"shots":[
          {"id":"r1","start":0,"end":4,"action":"男主当众提出退婚","camera":"正面中景","transition":"开头","effects":"","text":"退婚现场","review":""},
          {"id":"r2","start":4,"end":12,"action":"女主反手亮出底牌，众人震惊","camera":"推近特写","transition":"硬切","effects":"闪光","text":"","review":""}],
         "dialogue":[{"id":"l1","start":0.5,"end":3,"text":"这婚我退定了","source":"subtitle"},{"id":"l2","start":5,"end":9,"text":"退婚可以，先把东西还我","source":"subtitle"}],
         "summary":"冲突开场，反转打脸","music":"紧张鼓点","suggestions":[]}""";
    /** 一条拆好的参考视频（带开头类型和每镜任务） */
    String reference(String name) {
        String ref=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",ref,client,name+".mp4","REFERENCE","","","video/mp4",4,ref+".mp4","{}",Store.now());
        s.db.update("INSERT INTO reference_storyboards(client_id,asset_id,status,revision,report_json,updated_at) VALUES(?,?,'COMPLETED',1,?,?)",client,ref,REF_REPORT.strip(),Store.now());
        s.db.update("INSERT INTO reference_profiles(client_id,asset_id,display_name,hook,shot_tasks_json,revision,updated_at) VALUES(?,?,?,?,?,1,?)",client,ref,name,"冲突型",s.write(Map.of("r1",Map.of("task","抓住注意力","start",0,"end",4))),Store.now());
        return ref;
    }
    String image(String kind) {
        String id=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,client,id+".png",kind,"","","image/png",3,id+".png","{}",Store.now());
        return id;
    }
    JsonNode setup(String id,Map<String,Object> body,int status) throws Exception {
        Map<String,Object> b=new LinkedHashMap<>(body);b.put("revision",flow(id).path("revision").asInt());
        return json(call(put(base+"/projects/"+id+"/story/setup"),b).andExpect(status().is(status)));
    }
    /** 剧本确认、按分场排好分镜，返回分镜（两场 → 两镜，8 + 7 秒） */
    List<Map<String,Object>> confirmedScriptWithBoard(String id,Map<String,Object> sc) throws Exception {
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",sc,"confirmed",true)).andExpect(status().isOk());
        JsonNode f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",true)).andExpect(status().isOk()));
        List<Map<String,Object>> shots=list(f.path("board").path("shots"));
        shots.get(0).put("prompt","小猫坐在玄关");shots.get(1).put("prompt","小猫在江边跑");
        return shots;
    }

    @Test void discussionFirstTurnsKeepScriptUntouchedAndCarrySuggestions() throws Exception {
        doReturn(true).when(ai).enabled();
        String id=create();
        // 第一回合只讨论：给角度、问问题、带快捷回复，不出补丁 → 剧本不动、不建剧本
        doReturn(new AiService.StoryTurnDraft("有三个方向：①霸总退婚反转 ②泰式先惨后爽 ③小人国溯源。人物用真人还是小猫？",null,
            List.of("就第一个，写吧","人物换成小猫","就第一个，写吧","  ","这一句快捷回复写得实在是太长了已经超过了三十个字的上限了吧对吧"))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));
        JsonNode f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","想拍一条带货短剧")).andExpect(status().isOk()));
        assertThat(f.path("script").path("saved").asBoolean()).isFalse();assertThat(f.path("changes").size()).isZero();
        JsonNode ai1=f.path("messages").path(1);
        assertThat(ai1.path("content").asText()).contains("①霸总退婚反转");assertThat(ai1.path("scriptRevision").isMissingNode()||ai1.path("scriptRevision").isNull()).isTrue();
        assertThat(ai1.path("suggestions").toString()).isEqualTo("[\"就第一个，写吧\",\"人物换成小猫\"]");
        assertThat(f.path("messages").path(0).path("suggestions").size()).isZero();
        // 讨论优先的要求在提示词里：先给角度、问清楚，用户说写吧才出补丁，带 suggestions
        verify(ai).structured(argThat(r->r.contains("还没有剧本时先讨论，不写剧本")&&r.contains("2 到 3 个改编角度")&&r.contains("“写吧”")&&r.contains("suggestions")&&r.contains("人物用真人还是动物")),anyString(),eq(AiService.StoryTurnDraft.class));
        // 点了快捷回复（就是发这句话）→ 这回合写剧本
        Map<String,Object> patch=script();patch.put("style","AI 短剧（霸总/反转）");
        patch.put("characters",List.of(Map.of("name","苏圆圆","role","被退婚的小猫","look","橘色短毛小猫，粉色蝴蝶结，体型圆滚滚")));
        doReturn(new AiService.StoryTurnDraft("按第一个写好了。",patch,List.of("开头再狠一点","改成 30 秒"))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryTurnDraft.class));
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","就第一个，写吧")).andExpect(status().isOk()));
        assertThat(f.path("script").path("revision").asInt()).isEqualTo(1);assertThat(f.path("script").path("data").path("style").asText()).isEqualTo("AI 短剧（霸总/反转）");
        assertThat(f.path("changes").toString()).contains("style");
        assertThat(f.path("script").path("data").path("characters").path(0).path("look").asText()).contains("橘色短毛小猫");
        assertThat(f.path("messages").path(3).path("suggestions").size()).isEqualTo(2);
        // 旧消息（没有快捷回复的）照常读出来是空的
        assertThat(f.path("messages").path(2).path("suggestions").isArray()).isTrue();
        // 快捷回复里的内部编号也去掉
        assertThat(AiService.suggestions(List.of("改第二场（id=s2）"))).containsExactly("改第二场");
    }

    @Test void referenceVideosAreFedToTheChatAndTheBoardAndLinksAreNotFetched() throws Exception {
        doReturn(true).when(ai).enabled();
        String ref1=reference("霸总退婚"),ref2=reference("泰式广告"),other=image("OTHER");
        // 新建时可以带 0 到 2 条参考视频
        String id=json(call(post(base+"/project-library/projects"),Map.of("mode","STORY","productAnchorId",shoe,"ratio","9:16","resolution","720p","facts","外观：灰白拼色网眼鞋面","factsConfirmed",true,"referenceAssetIds",List.of(ref1))).andExpect(status().isOk())).path("id").asText();
        call(post(base+"/project-library/projects"),Map.of("mode","STORY","productAnchorId",shoe,"ratio","9:16","resolution","720p","facts","x","factsConfirmed",true,"referenceAssetIds",List.of(ref1,ref2,ref1+"x"))).andExpect(status().isBadRequest());
        JsonNode f=flow(id);
        assertThat(f.path("setup").path("references").path(0).path("name").asText()).isEqualTo("霸总退婚");
        assertThat(f.path("setup").path("references").path(0).path("ready").asBoolean()).isTrue();assertThat(f.path("setup").path("references").path(0).path("summary").asText()).isEqualTo("冲突开场，反转打脸");
        // 剧本步里加、换：不是参考视频的拒掉
        setup(id,Map.of("referenceIds",List.of(other)),400);
        f=setup(id,Map.of("referenceIds",List.of(ref1,ref2)),200);
        assertThat(f.path("setup").path("references").size()).isEqualTo(2);
        // 参考视频库里看得到被这个项目用了
        JsonNode lib=json(call(get(base+"/references/"+ref2),null).andExpect(status().isOk()));
        assertThat(lib.path("usedBy").toString()).contains(id);
        // 对话：参考视频的拆解（镜头、台词、结构总结、开头类型、每镜任务）作为素材给 AI
        stubTurn("照退婚的剧情改成小猫版，写好了。",script());
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","照参考视频改，人物换成小猫")).andExpect(status().isOk()));
        ArgumentCaptor<String> input=ArgumentCaptor.forClass(String.class);
        verify(ai).structured(anyString(),input.capture(),eq(AiService.StoryTurnDraft.class));
        assertThat(input.getValue()).contains("男主当众提出退婚").contains("这婚我退定了").contains("冲突开场，反转打脸").contains("冲突型").contains("抓住注意力").contains("推近特写").contains("霸总退婚").contains("泰式广告");
        // 剧本里记下参考了哪几条
        JsonNode adapt=f.path("script").path("data").path("adapt");
        assertThat(adapt.path("refs").path(0).path("name").asText()).isEqualTo("霸总退婚");assertThat(adapt.path("refs").size()).isEqualTo(2);
        // 贴抖音 / 小红书链接：不抓、不问模型，提示先传到参考视频库
        org.mockito.Mockito.clearInvocations(ai);
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",1,"text","照这个拍 https://v.douyin.com/XMsu69EBouo/ 复制此链接")).andExpect(status().isOk()));
        assertThat(f.path("messages").path(3).path("content").asText()).contains("参考视频库").contains("加参考");
        assertThat(f.path("script").path("revision").asInt()).isEqualTo(1);
        verify(ai,never()).structured(anyString(),anyString(),any());
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",1,"text","https://www.xiaohongshu.com/discovery/item/123")).andExpect(status().isOk());
        verify(ai,never()).structured(anyString(),anyString(),any());
        // 拆分镜也拿到参考视频的镜头
        Map<String,Object> sc=map(f.path("script").path("data"));
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",1,"script",sc,"confirmed",true)).andExpect(status().isOk());
        doReturn(new AiService.StoryShotsDraft(List.of(shot("s1",4,"a",null),shot("s1",4,"b",null),shot("s2",7,"c",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isOk());
        verify(ai).structured(anyString(),argThat(x->x.contains("男主当众提出退婚")&&x.contains("\"clean\":false")),eq(AiService.StoryShotsDraft.class));
        // 清空参考视频
        f=setup(id,Map.of("referenceIds",List.of()),200);
        assertThat(f.path("setup").path("references").size()).isZero();
    }

    @Test void styleGoesIntoTheOutputPrompt() throws Exception {
        String id=create();
        Map<String,Object> sc=script();sc.put("style","泰式广告");
        sc.put("characters",List.of(Map.of("name","圆圆","role","主角小猫","look","橘猫，圆脸，戴红色围巾")));
        List<Map<String,Object>> shots=confirmedScriptWithBoard(id,sc);
        JsonNode f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        String style=f.path("board").path("draftSegments").path(0).path("text").asText();
        assertThat(style).contains("风格："+StoryScripts.STYLES.get("泰式广告")).contains("圆圆（主角小猫）：橘猫，圆脸，戴红色围巾").contains("毛色");
        // 自己写的风格原样写进去
        Map<String,Object> s2=map(f.path("script").path("data"));s2.put("style","赛博朋克霓虹");
        f=json(call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",1,"script",s2,"confirmed",true)).andExpect(status().isOk()));
        f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",f.path("board").path("revision").asInt(),"manual",true)).andExpect(status().isOk()));
        shots=list(f.path("board").path("shots"));shots.get(0).put("prompt","a");shots.get(1).put("prompt","b");
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",f.path("board").path("revision").asInt(),"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        assertThat(f.path("board").path("draftSegments").path(0).path("text").asText()).contains("风格：赛博朋克霓虹");
    }

    @Test void promoTextAllowsGivenPricesButMadeUpOnesAreStillRejected() throws Exception {
        doReturn(true).when(ai).enabled();
        String id=create();
        Map<String,Object> priced=script();
        priced.put("scenes",List.of(scene("收银台","收银小猫放上猫粮",List.of(Map.of("who","旁白","text","双十一直降6折，拍一到手6袋")))));
        // 没填活动：编出来的价格照旧拦（6 折这种不带“打”的也算）
        stubTurn("写好了",priced);
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","写个双十一的")).andExpect(status().isBadGateway())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品资料里没有价格")));
        assertThat(AdCheck.check("直降6折",false,List.of())).extracting(AdCheck.Hit::cat).containsExactly("price");
        assertThat(AdCheck.check("三折叠伞",false,List.of())).isEmpty();
        // 填了这次的活动：放行，活动文本作为事实交给 AI，hasPrice=true
        JsonNode f=setup(id,Map.of("promo","双十一直降 6 折；拍一到手 6 袋；送 6 包试吃；送定制猫窝"),200);
        assertThat(f.path("setup").path("promo").asText()).startsWith("双十一直降 6 折");
        org.mockito.Mockito.clearInvocations(ai);
        f=json(call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",0,"text","写个双十一的")).andExpect(status().isOk()));
        assertThat(f.path("script").path("data").path("scenes").path(0).path("lines").path(0).path("text").asText()).isEqualTo("双十一直降6折，拍一到手6袋");
        verify(ai).structured(argThat(r->r.contains("promo 是用户给的这次的活动")),argThat(x->x.contains("\"promo\":\"双十一直降 6 折")&&x.contains("\"hasPrice\":true")),eq(AiService.StoryTurnDraft.class));
        // 治病功效照旧拦
        Map<String,Object> med=script();med.put("scenes",List.of(scene("玄关","换鞋",List.of(Map.of("who","旁白","text","吃了能治疗肠胃病")))));
        stubTurn("写好了",med);
        call(post(base+"/projects/"+id+"/story/turn"),Map.of("scriptRevision",1,"text","写功效")).andExpect(status().isBadGateway());
        // 台词和活动对不上的价格：提醒（不拦）
        String promo="双十一直降 6 折；拍一到手 6 袋；到手价 ¥199";
        assertThat(AdCheck.check("直降5折",false,List.of(),promo)).extracting(AdCheck.Hit::cat).containsExactly("promo");
        assertThat(AdCheck.check("直降六折",false,List.of(),promo)).isEmpty();
        assertThat(AdCheck.check("到手只要199元",false,List.of(),promo)).isEmpty();
        assertThat(AdCheck.check("到手 ¥99",false,List.of(),promo)).extracting(AdCheck.Hit::word).containsExactly("¥99");
        assertThat(AdCheck.fabricated(AdCheck.check("直降5折",false,List.of(),promo).get(0))).isFalse();
        // 清空活动：又回到没有价格依据
        f=setup(id,Map.of("promo","  "),200);
        assertThat(f.path("setup").path("promo").asText()).isEmpty();
        setup(id,Map.of("promo","x".repeat(301)),400);
    }

    @Test void captionsAndCleanVersionChangeTheOutputPrompt() throws Exception {
        String id=create();
        List<Map<String,Object>> shots=confirmedScriptWithBoard(id,script());
        shots.get(0).put("caption","这一次 重新定义");shots.get(0).put("captionLook","画面中间，大号白色粗体");
        shots.get(1).put("caption","大狗小狗 都能吃");
        JsonNode f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        assertThat(f.path("board").path("shots").path(0).path("caption").asText()).isEqualTo("这一次 重新定义");
        JsonNode seg=f.path("board").path("draftSegments");
        assertThat(seg.path(0).path("text").asText()).contains("画面上的文字只按每一镜写的「画面文案」出现").doesNotContain("纯净版");
        assertThat(seg.path(1).path("text").asText()).contains("画面文案（画面上要出现的文字，画面中间，大号白色粗体）：「这一次 重新定义」");
        assertThat(seg.path(2).path("text").asText()).contains("画面文案（画面上要出现的文字，画面中下方，醒目的大号花字）：「大狗小狗 都能吃」");
        // 纯净版：明确写不要任何字幕、文字、花字，每镜文案不进出片词；分镜确认状态不变
        f=setup(id,Map.of("clean",true),200);
        assertThat(f.path("setup").path("clean").asBoolean()).isTrue();assertThat(f.path("board").path("confirmed").asBoolean()).isTrue();
        seg=f.path("board").path("draftSegments");
        String all=String.join("\n",list(seg).stream().map(x->x.get("text").toString()).toList());
        assertThat(seg.path(0).path("text").asText()).contains("画面上不要出现任何字幕、文字、花字");
        assertThat(all).doesNotContain("这一次 重新定义").doesNotContain("大狗小狗").doesNotContain("画面文案（");
        assertThat(seg.path(seg.size()-1).path("text").asText()).contains("整条视频不出现任何字幕");
        // 纯净版时 AI 写的文案不收
        doReturn(true).when(ai).enabled();
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",2,"shots",list(f.path("board").path("shots")),"confirmed",false)).andExpect(status().isOk()));
        doReturn(new AiService.StoryShotDraft(null,null,"推近","暖光","画面","动作","商品",List.of(),"声音","新提示词","花字一行","画面中间",List.of())).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotDraft.class));
        f=json(call(post(base+"/projects/"+id+"/story/board/shots/k1/rewrite"),Map.of("revision",3,"instruction","")).andExpect(status().isOk()));
        assertThat(f.path("board").path("shots").path(0).path("caption").asText()).isEmpty();
        verify(ai).structured(argThat(r->r.contains("clean=true（纯净版）时 caption 和 captionLook 一律空着")),argThat(x->x.contains("\"clean\":true")),eq(AiService.StoryShotDraft.class));
        // 关掉纯净版：文案回到出片词里
        f=setup(id,Map.of("clean",false),200);
        assertThat(f.path("setup").path("clean").asBoolean()).isFalse();
    }

    @Test void shotReferenceImagesAndProductImagesAreNumberedAndSentInOrder() throws Exception {
        // 商品两张图：大型犬包装、中小型犬包装
        String big=shoe,small=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",small,client,small+".png","PRODUCT","NB-992","","image/png",3,small+".png",s.write(Map.of("productName","新百伦跑鞋","productGroupId","g-run")),Store.now().plusSeconds(5));
        String scene=image("OTHER"),logo=image("OTHER"),clip=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",clip,client,"v.mp4","OTHER","","","video/mp4",3,clip+".mp4","{}",Store.now());
        String id=create();
        JsonNode f=flow(id);
        assertThat(f.path("product").path("imageIds").toString()).isEqualTo("[\""+big+"\",\""+small+"\"]");
        // 给商品图标规格（只认这个商品的图）
        f=setup(id,Map.of("imageLabels",Map.of(big,"大型犬包装",small,"中小型犬包装",logo,"不是商品图")),200);
        assertThat(map(f.path("setup").path("imageLabels"))).containsOnlyKeys(big,small);
        setup(id,Map.of("imageLabels",Map.of(big,"x".repeat(21))),400);
        List<Map<String,Object>> shots=confirmedScriptWithBoard(id,script());
        shots.get(0).put("productImages",List.of(small,"nope"));shots.get(0).put("refs",List.of(Map.of("id",scene,"note","养殖基地场景"),Map.of("id",big,"note","服饰参考")));
        shots.get(1).put("productImages",List.of(big,small));shots.get(1).put("refs",List.of(Map.of("id",logo,"note","品牌头像"),Map.of("id",scene,"note","")));
        // 参考图要是这个客户的图片；每镜最多 3 张
        List<Map<String,Object>> bad=list(s.json.valueToTree(shots));bad.get(0).put("refs",List.of(Map.of("id",clip,"note","")));
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",bad,"confirmed",false)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("镜头 1 的参考图要是图片"));
        bad.get(0).put("refs",List.of(Map.of("id",image("OTHER")),Map.of("id",image("OTHER")),Map.of("id",image("OTHER")),Map.of("id",image("OTHER"))));
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",bad,"confirmed",false)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("镜头 1 最多 3 张参考图"));
        bad.get(0).put("refs",List.of(Map.of("id",Store.id())));
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",bad,"confirmed",false)).andExpect(status().isBadRequest());
        f=json(call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",1,"shots",shots,"confirmed",true)).andExpect(status().isOk()));
        JsonNode b=f.path("board");
        assertThat(b.path("shots").path(0).path("productImages").toString()).isEqualTo("[\""+small+"\"]");
        assertThat(b.path("shots").path(1).path("refs").path(0).path("note").asText()).isEqualTo("品牌头像");
        assertThat(b.path("imageCount").asInt()).isEqualTo(4);
        // 出片词开头写明每张图是什么：图1、图2 商品（带规格），图3 第 1、2 镜的场景参考（同一张只算一次），图4 第 2 镜的品牌头像
        String style=b.path("draftSegments").path(0).path("text").asText();
        assertThat(style).contains("参考图按提交顺序编号：图1至图2 是商品「新百伦跑鞋」").contains("图1：大型犬包装；图2：中小型犬包装")
            .contains("图1 同时也是第 1 镜的参考图（服饰参考）")
            .contains("图3 是第 1、2 镜的参考图（养殖基地场景）").contains("图4 是第 2 镜的参考图（品牌头像）");
        assertThat(style.indexOf("参考图按提交顺序编号")).isLessThan(style.indexOf("每一镜里商品的外形"));
        assertThat(b.path("draftSegments").path(1).path("text").asText()).contains("这一镜的商品照图2（中小型犬包装）画。").contains("这一镜参考图3（养殖基地场景）、图1（服饰参考）。");
        assertThat(b.path("draftSegments").path(2).path("text").asText()).contains("这一镜的商品照图1（大型犬包装）、图2（中小型犬包装）画。").contains("这一镜参考图4（品牌头像）、图3。");
        // 出片：商品图 + 每镜参考图按同样的顺序发给视频接口
        when(video.enabled()).thenReturn(true);when(video.model()).thenReturn("seedance-test");when(oss.enabled()).thenReturn(true);
        doAnswer(inv->inv.getArgument(0).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)).when(analysis).readImage(any());
        when(oss.publish(eq(client),any())).thenAnswer(inv->{String path=new String((byte[])inv.getArgument(1),java.nio.charset.StandardCharsets.UTF_8);return "https://x.oss-cn-hangzhou.aliyuncs.com/"+java.nio.file.Path.of(path).getFileName();});
        when(video.submit(anyString(),anyInt(),anyList(),anyString(),anyString())).thenReturn("task-story");
        JsonNode v=json(call(post(base+"/projects/"+id+"/versions"),Map.of("segments",b.path("draftSegments"),"confirmed",true)).andExpect(status().isOk()));
        assertThat(v.path("status").asText()).isEqualTo("QUEUED");
        Models.Project snap=s.snapshot(s.db.queryForObject("SELECT snapshot FROM jobs WHERE id=?",String.class,v.path("id").asText()));
        assertThat(JobWorker.referenceIds(snap)).containsExactly(big,small,scene,logo);
        worker.tick();
        @SuppressWarnings("unchecked") ArgumentCaptor<List<String>> sent=ArgumentCaptor.forClass(List.class);
        verify(video).submit(argThat(p->p.contains("图3 是第 1、2 镜的参考图")),eq(15),sent.capture(),anyString(),anyString());
        assertThat(sent.getValue()).extracting(u->u.substring(u.lastIndexOf('/')+1)).containsExactly(big+".png",small+".png",scene+".png",logo+".png");
        // 一共超过 30 张拦下：商品 2 张 + 29 张参考图
        List<String> many=new ArrayList<>();for(int i=0;i<29;i++) many.add(image("OTHER"));
        List<Map<String,Object>> lots=list(b.path("shots"));
        Map<String,Object> extra=new LinkedHashMap<>(lots.get(1));extra.remove("id");
        List<Map<String,Object>> ten=new ArrayList<>();
        for(int i=0;i<10;i++){Map<String,Object> x=new LinkedHashMap<>(i<2?lots.get(i):extra);x.put("duration",i<5?2:1);x.put("refs",many.subList(i*3,Math.min(29,i*3+3)).stream().map(r->Map.of("id",r,"note","")).toList());ten.add(x);}
        call(put(base+"/projects/"+id+"/story/board"),Map.of("revision",b.path("revision").asInt(),"shots",ten,"confirmed",false)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("商品图加每镜参考图一共 31 张，最多 30 张"));
    }

    @Test void aiCanPickProductImagesAndWriteCaptions() throws Exception {
        doReturn(true).when(ai).enabled();
        String small=Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",small,client,small+".png","PRODUCT","NB-992","","image/png",3,small+".png",s.write(Map.of("productName","新百伦跑鞋","productGroupId","g-run")),Store.now().plusSeconds(5));
        String id=create();
        setup(id,Map.of("imageLabels",Map.of(small,"中小型犬包装")),200);
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",0,"script",script(),"confirmed",true)).andExpect(status().isOk());
        AiService.StoryShotDraft a=new AiService.StoryShotDraft("s1",5,"推近","暖光","画面","动作","商品",List.of(),"声音","提示词","大狗小狗 都能吃","画面下方",List.of(2,9,2));
        doReturn(new AiService.StoryShotsDraft(List.of(a,shot("s1",5,"b",null),shot("s2",5,"c",null)))).when(ai).structured(anyString(),anyString(),eq(AiService.StoryShotsDraft.class));
        JsonNode f=json(call(post(base+"/projects/"+id+"/story/board/generate"),Map.of("revision",0,"manual",false)).andExpect(status().isOk()));
        JsonNode k1=f.path("board").path("shots").path(0);
        assertThat(k1.path("caption").asText()).isEqualTo("大狗小狗 都能吃");assertThat(k1.path("origin").path("caption").asText()).isEqualTo("大狗小狗 都能吃");
        assertThat(k1.path("productImages").toString()).isEqualTo("[\""+small+"\"]");
        verify(ai).structured(anyString(),argThat(x->x.contains("\"label\":\"中小型犬包装\"")),eq(AiService.StoryShotsDraft.class));
    }

    @Test void oldStoryProjectsWithoutTheNewFieldsStillOpen() throws Exception {
        String id=create();
        // 升级前存下的剧本和分镜：没有 style / adapt / caption / refs / productImages，消息没有 suggestions
        String oldScript="{\"title\":\"旧剧本\",\"logline\":\"\",\"duration\":15,\"characters\":[],\"places\":[],\"props\":[],\"scenes\":[{\"id\":\"s1\",\"place\":\"玄关\",\"time\":\"\",\"action\":\"换鞋\",\"lines\":[],\"mood\":\"\",\"product\":\"\"}]}";
        String oldShots="[{\"id\":\"k1\",\"sceneId\":\"s1\",\"duration\":15,\"start\":0,\"end\":15,\"camera\":\"\",\"light\":\"\",\"visual\":\"\",\"action\":\"\",\"product\":\"\",\"lines\":[],\"sound\":\"\",\"prompt\":\"旧提示词\",\"origin\":{\"camera\":\"\",\"light\":\"\",\"visual\":\"\",\"action\":\"\",\"product\":\"\",\"lines\":[],\"sound\":\"\",\"prompt\":\"旧提示词\"}}]";
        s.db.update("INSERT INTO project_story_scripts(project_id,client_id,script_json,origin_json,source,confirmed,revision,updated_by,updated_at) VALUES(?,?,?,?,?,TRUE,1,?,?)",id,client,oldScript,null,"MANUAL","admin",Store.now());
        s.db.update("INSERT INTO project_story_boards(project_id,client_id,script_revision,source,shots_json,confirmed,revision,updated_by,updated_at) VALUES(?,?,1,?,?,TRUE,1,?,?)",id,client,"MANUAL",oldShots,"admin",Store.now());
        s.db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES(?,?,?,1,'assistant','旧回复',NULL,NULL,'admin',?)",Store.id(),id,client,Store.now());
        JsonNode f=flow(id);
        assertThat(f.path("script").path("data").path("style").asText()).isEmpty();assertThat(f.path("script").path("data").path("adapt").isMissingNode()||f.path("script").path("data").path("adapt").isNull()).isTrue();
        assertThat(f.path("board").path("shots").path(0).path("caption").asText()).isEmpty();assertThat(f.path("board").path("shots").path(0).path("refs").size()).isZero();
        assertThat(f.path("board").path("draftSegments").path(1).path("text").asText()).contains("旧提示词").doesNotContain("画面文案");
        assertThat(f.path("messages").path(0).path("suggestions").size()).isZero();
        assertThat(f.path("setup").path("clean").asBoolean()).isFalse();
        // 原样保存一次也不出错（旧剧本没变，不新增快照）
        call(put(base+"/projects/"+id+"/story/script"),Map.of("revision",1,"script",map(f.path("script").path("data")),"confirmed",true)).andExpect(status().isOk());
        assertThat(s.db.queryForObject("SELECT COUNT(*) FROM project_story_script_snapshots WHERE project_id=?",Integer.class,id)).isZero();
    }
}
