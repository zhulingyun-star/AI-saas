package com.shangzhen.workbench;

import com.fasterxml.jackson.core.type.TypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static com.shangzhen.workbench.Models.*;
import static com.shangzhen.workbench.ProjectFlowService.*;
import static com.shangzhen.workbench.StoryScripts.*;

/**
 * 故事模式（STORY）的四步详情：商品 → 剧本 → 分镜 → 出片。
 *  - 剧本：左边和 AI 对话（project_story_messages），AI 每回合回复一段话，需要时附一个剧本补丁，合并进右边的剧本（project_story_scripts，每一版留快照）；
 *    剧本也可以手动改。确认剧本以后才能拆分镜。
 *  - 分镜：AI 把剧本拆成镜头并给每镜写出片提示词（project_story_boards），每镜可改、可恢复 AI 原文、可单镜重写、可整段重拆；也可以按分场自己写。
 *  - 出片：分镜确认后拼出分段出片词，每一版 = jobs 一行，审片、改这一版再出、对比、接力、资产库都和别的创作方式共用。
 * 文字模型没配置（AI_MODE=local）时：对话接口返回 503（页面上禁用输入），不编任何 AI 回复；剧本和分镜可以手动写，出片照常（视频接口没启用时只记下、不发出）。
 *
 * 项目上的故事设置（projects.config，PUT /story/setup 改）：
 *  - storyRefs：选的参考视频（0 到 2 条），拆解结果（镜头、台词、结构总结、开头类型）作为素材喂给对话和拆分镜；同时写进 referenceLinks，参考视频库能看到被哪些项目用过；
 *  - storyPromo：这次的活动（用户给的才算）。填了就算有价格依据，台词里的活动和价格照它写；
 *  - storyClean：纯净版（不要字幕和花字），打开后出片词里写明画面上不要任何文字，每镜画面文案也不进出片词；
 *  - productImageLabels：给商品图标的规格（「大型犬包装」），每镜指定用哪张商品图时写进出片词。商品库本身没有规格的概念，这里只是项目里的标注。
 */
@Service
public class StoryFlowService {
    private static final TypeReference<Script> SCRIPT=new TypeReference<>(){};
    private static final TypeReference<List<BoardShot>> SHOTS=new TypeReference<>(){};
    private static final TypeReference<List<String>> STRINGS=new TypeReference<>(){};
    static final int MESSAGE_LENGTH=500,CONTEXT_MESSAGES=20;
    private final Store s;private final ProjectFlowService flow;private final ProductAnalysisService analysis;private final ProductLibraryService products;
    private final MediaService media;private final AiService ai;private final VideoApiClient video;private final ReferenceLibraryService refs;
    static final int PROMO_LENGTH=300,LABEL_LENGTH=20,MAX_REFS=2;
    /** 抖音、小红书、快手的分享链接：打不开，提示先传到参考视频库 */
    static final java.util.regex.Pattern LINK=java.util.regex.Pattern.compile("(?i)(https?://\\S*)?(douyin\\.com|iesdouyin\\.com|xiaohongshu\\.com|xhslink\\.com|kuaishou\\.com|v\\.kuaishou)");
    static final String LINK_REPLY="链接我打不开，也不会去抓。先把这条视频下载下来，传到参考视频库，再点对话框上方的「加参考」选它；拆解好以后我就能照它的剧情和节奏改编。";
    public StoryFlowService(Store s,ProjectFlowService flow,ProductAnalysisService analysis,ProductLibraryService products,MediaService media,AiService ai,VideoApiClient video,ReferenceLibraryService refs){
        this.s=s;this.flow=flow;this.analysis=analysis;this.products=products;this.media=media;this.ai=ai;this.video=video;this.refs=refs;
    }

    // ---------- 读 ----------
    private Project project(String client,String id){
        Project p=flow.anyFlowProject(client,id);
        if(!mode(p).equals("STORY")) throw Store.bad("这个项目不是故事模式");
        return p;
    }
    record ScriptRow(Script data,Script origin,String source,boolean confirmed,int revision) {}
    record BoardRow(int scriptRevision,String source,List<BoardShot> shots,boolean confirmed,int revision) {}
    /** 商品道具总是按项目现在的商品写（换了商品就跟着换） */
    static Prop productProp(Project p){
        String facts=str(p.facts()),look="";
        for(String line:facts.split("\\n")) if(line.trim().startsWith("外观")){look=line.trim().replaceFirst("^外观[：:]\\s*","");break;}
        if(look.isBlank()) look=clip(facts.trim(),120);
        return StoryScripts.productProp(str(p.config().get("productName")),"外观以商品参考图为准。"+look);
    }
    private Script withProduct(Script x,Prop product){
        if(x==null) return null;
        List<Prop> props=new ArrayList<>();props.add(product);
        for(Prop o:x.props()) if(!o.product()&&!PRODUCT_ID.equals(o.id())) props.add(o);
        return new Script(x.title(),x.logline(),x.duration(),x.characters(),x.places(),props,x.scenes(),x.style(),x.adapt()).norm();
    }
    private ScriptRow script(String client,Project p){
        return s.db.query("SELECT script_json,origin_json,source,confirmed,revision FROM project_story_scripts WHERE client_id=? AND project_id=?",
            (r,n)->new ScriptRow(withProduct(s.read(r.getString(1),SCRIPT),productProp(p)),r.getString(2)==null?null:withProduct(s.read(r.getString(2),SCRIPT),productProp(p)),r.getString(3),r.getBoolean(4),r.getInt(5)),client,p.id()).stream().findFirst().orElse(null);
    }
    private BoardRow board(String client,String id){
        return s.db.query("SELECT script_revision,source,shots_json,confirmed,revision FROM project_story_boards WHERE client_id=? AND project_id=?",
            (r,n)->new BoardRow(r.getInt(1),r.getString(2),s.read(r.getString(3),SHOTS).stream().map(BoardShot::norm).toList(),r.getBoolean(4),r.getInt(5)),client,id).stream().findFirst().orElse(null);
    }
    private List<Map<String,Object>> messages(String client,String id){
        return s.db.query("SELECT id,seq,role,content,script_revision,changes_json,created_by,created_at,suggestions_json FROM project_story_messages WHERE client_id=? AND project_id=? ORDER BY seq",(r,n)->{
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("id",r.getString(1));m.put("seq",r.getInt(2));m.put("role",r.getString(3));m.put("content",r.getString(4));
            int rev=r.getInt(5);m.put("scriptRevision",r.wasNull()?null:rev);
            m.put("changes",r.getString(6)==null?List.of():s.read(r.getString(6),STRINGS));
            m.put("by",r.getString(7));m.put("createdAt",r.getTimestamp(8).toLocalDateTime().toString());
            m.put("suggestions",r.getString(9)==null?List.of():s.read(r.getString(9),STRINGS));
            return m;
        },client,id);
    }
    private static boolean stale(ScriptRow sr,BoardRow b){return b!=null&&(sr==null||b.scriptRevision()!=sr.revision());}

    // ---------- 故事设置：参考视频、活动、纯净版、商品图规格 ----------
    static List<String> refIds(Project p){return p.config().get("storyRefs") instanceof List<?> l?l.stream().map(Object::toString).toList():List.of();}
    static String promo(Project p){return str(p.config().get("storyPromo")).trim();}
    static boolean clean(Project p){return Boolean.TRUE.equals(p.config().get("storyClean"));}
    @SuppressWarnings("unchecked")
    static Map<String,String> labels(Project p){
        Map<String,String> out=new LinkedHashMap<>();
        if(p.config().get("productImageLabels") instanceof Map<?,?> m) m.forEach((k,v)->{if(!str(v).isBlank()) out.put(str(k),str(v));});
        return out;
    }
    /** 选的参考视频（删掉了的跳过）：给页面看的卡片 */
    private List<Map<String,Object>> refCards(String client,Project p){
        List<Map<String,Object>> out=new ArrayList<>();
        for(String id:refIds(p)){
            Map<String,Object> d;
            try{d=refs.detail(client,id);}catch(ResponseStatusException e){continue;}
            Map<String,Object> c=new LinkedHashMap<>();
            Map<?,?> b=d.get("storyboard") instanceof Map<?,?> m?m:Map.of();
            c.put("assetId",id);c.put("name",d.get("name"));c.put("hook",d.get("hook"));
            c.put("ready",Boolean.TRUE.equals(b.get("hasReport")));c.put("status",b.get("status"));
            c.put("duration",b.get("duration"));c.put("shotCount",b.get("shotCount"));
            ReferenceStoryboardService.Report r=Boolean.TRUE.equals(b.get("hasReport"))?flow.report(client,id):null;
            c.put("summary",r==null?"":str(r.summary()));
            out.add(c);
        }
        return out;
    }
    /** 喂给 AI 的参考视频拆解：只给拆完的；每条的镜头（画面、机位、转场、特效、画面文字、这一镜的任务、这一镜的台词）、结构总结、开头类型、音乐 */
    @SuppressWarnings("unchecked")
    List<Map<String,Object>> refMaterial(String client,Project p){
        List<Map<String,Object>> out=new ArrayList<>();
        for(String id:refIds(p)){
            Map<String,Object> d;
            try{d=refs.detail(client,id);}catch(ResponseStatusException e){continue;}
            ReferenceStoryboardService.Report r=flow.report(client,id);
            if(r==null) continue;
            Map<String,String> tasks=d.get("shotTasks") instanceof Map<?,?> t?(Map<String,String>)t:Map.of();
            List<Map<String,Object>> shots=new ArrayList<>();
            for(int i=0;i<r.shots().size()&&i<30;i++){
                ReferenceStoryboardService.Shot x=r.shots().get(i);boolean last=i==r.shots().size()-1;
                Map<String,Object> m=new LinkedHashMap<>();
                m.put("no",i+1);m.put("time",String.format(Locale.ROOT,"%.1f~%.1f 秒",x.start(),x.end()));
                m.put("action",clip(str(x.action()),160));m.put("camera",clip(str(x.camera()),60));
                if(!str(x.transition()).isBlank()) m.put("transition",clip(str(x.transition()),40));
                if(!str(x.effects()).isBlank()) m.put("effects",clip(str(x.effects()),80));
                if(!str(x.text()).isBlank()) m.put("screenText",clip(str(x.text()),80));
                if(tasks.containsKey(x.id())) m.put("task",tasks.get(x.id()));
                List<String> said=new ArrayList<>();
                for(ReferenceStoryboardService.Line l:r.dialogue()){double mid=(l.start()+l.end())/2;if(mid>=x.start()&&(mid<x.end()||last&&mid<=x.end()+0.001)&&!str(l.text()).isBlank()) said.add(clip(l.text().trim(),60));}
                if(!said.isEmpty()) m.put("lines",said);
                shots.add(m);
            }
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("name",d.get("name"));m.put("hook",str(d.get("hook")));m.put("duration",Math.round(r.duration()*10)/10.0);
            m.put("summary",str(r.summary()));m.put("music",str(r.music()));m.put("shots",shots);
            out.add(m);
        }
        return out;
    }
    /** 拆完的参考视频的名字（写进剧本的 adapt.refs） */
    private List<RefNote> refNotes(String client,Project p){
        return refCards(client,p).stream().filter(c->Boolean.TRUE.equals(c.get("ready"))).map(c->new RefNote(str(c.get("assetId")),clip(str(c.get("name")),60))).toList();
    }
    /** 商品的每张图：编号（从 1 开始，出片时的顺序）和标的规格 */
    private static List<Map<String,Object>> imageList(Project p){
        List<Map<String,Object>> out=new ArrayList<>();Map<String,String> l=labels(p);List<String> ids=productImages(p);
        for(int i=0;i<ids.size();i++){Map<String,Object> m=new LinkedHashMap<>();m.put("no",i+1);m.put("label",l.getOrDefault(ids.get(i),""));out.add(m);}
        return out;
    }
    public record SetupInput(int revision,List<String> referenceIds,String promo,Boolean clean,Map<String,String> imageLabels) {}
    /** 改故事设置：只改给了的那几项；不影响剧本和分镜的确认状态（出片词按最新设置拼） */
    @Transactional
    public Map<String,Object> setup(String client,String user,String id,SetupInput in){
        Project p=project(client,id);
        if(p.revision()!=in.revision()) throw conflict();
        Map<String,Object> config=new LinkedHashMap<>(p.config());List<String> what=new ArrayList<>();
        if(in.referenceIds()!=null){
            List<String> ids=in.referenceIds().stream().map(ProjectFlowService::str).map(String::trim).filter(x->!x.isEmpty()).distinct().toList();
            if(ids.size()>MAX_REFS) throw Store.bad("参考视频最多选 "+MAX_REFS+" 条");
            List<Map<String,Object>> links=flow.storyReferenceLinks(client,ids);
            if(ids.isEmpty()){config.remove("storyRefs");config.remove("referenceLinks");}
            else {config.put("storyRefs",ids);config.put("referenceLinks",links);}
            what.add("参考视频 "+ids.size()+" 条");
        }
        if(in.promo()!=null){
            String t=in.promo().trim();
            if(t.length()>PROMO_LENGTH) throw Store.bad("活动最多 "+PROMO_LENGTH+" 字");
            if(t.isEmpty()) config.remove("storyPromo"); else config.put("storyPromo",t);
            what.add(t.isEmpty()?"清空活动":"活动");
        }
        if(in.clean()!=null){config.put("storyClean",in.clean());what.add(in.clean()?"纯净版":"带文案");}
        if(in.imageLabels()!=null){
            Set<String> allowed=new HashSet<>(productImages(p));Map<String,String> next=new LinkedHashMap<>();
            for(Map.Entry<String,String> e:in.imageLabels().entrySet()){
                String v=str(e.getValue()).trim();
                if(v.length()>LABEL_LENGTH) throw Store.bad("商品图的规格最多 "+LABEL_LENGTH+" 字");
                if(allowed.contains(str(e.getKey()))&&!v.isEmpty()) next.put(str(e.getKey()),v);
            }
            if(next.isEmpty()) config.remove("productImageLabels"); else config.put("productImageLabels",next);
            what.add("商品图规格");
        }
        flow.writeConfig(client,p,p.name(),config);
        s.audit(client,user,"故事设置",p.name()+(what.isEmpty()?"":" / "+String.join("、",what)));
        return flow(client,id);
    }

    public Map<String,Object> flow(String client,String id){
        Project p=project(client,id);Map<String,Asset> assets=flow.assets(client);
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("project",flow.items(client,List.of(p)).get(0));out.put("revision",p.revision());out.put("mode","STORY");
        ScriptRow sr=script(client,p);BoardRow b=board(client,id);
        Map<String,Object> settings=new LinkedHashMap<>();
        settings.put("ratio",ratio(p));settings.put("resolution",resolution(p));
        settings.put("personaName",str(p.config().get("personaName")));settings.put("personaId",str(p.config().get("personaId")));
        settings.put("approach","");settings.put("facts",p.facts());settings.put("duration",sr==null?15:sr.data().duration());
        out.put("settings",settings);
        Map<String,Object> setup=new LinkedHashMap<>();
        setup.put("references",refCards(client,p));setup.put("promo",promo(p));setup.put("clean",clean(p));setup.put("imageLabels",labels(p));
        out.put("setup",setup);
        out.put("product",flow.productInfo(client,p,assets));
        Map<String,Object> sc=new LinkedHashMap<>();
        sc.put("saved",sr!=null);sc.put("confirmed",sr!=null&&sr.confirmed());sc.put("revision",sr==null?0:sr.revision());
        sc.put("source",sr==null?"":sr.source());
        sc.put("data",sr==null?StoryScripts.empty(productProp(p)):sr.data());sc.put("origin",sr==null?null:sr.origin());
        sc.put("notReady",StoryScripts.notReady(sr==null?StoryScripts.empty(productProp(p)):sr.data()));
        out.put("script",sc);
        out.put("messages",messages(client,id));
        Map<String,Object> sb=new LinkedHashMap<>();
        sb.put("saved",b!=null);sb.put("confirmed",b!=null&&b.confirmed());sb.put("revision",b==null?0:b.revision());
        sb.put("source",b==null?"":b.source());sb.put("stale",stale(sr,b));sb.put("scriptRevision",b==null?0:b.scriptRevision());
        sb.put("shots",b==null?List.of():b.shots());
        boolean ready=sr!=null&&sr.confirmed()&&b!=null&&b.confirmed()&&!stale(sr,b);
        sb.put("draftSegments",ready?compose(sr.data(),b.shots(),ratio(p),str(p.config().get("productName")),productImages(p),labels(p),clean(p),carried(client,id)):List.of());
        sb.put("imageCount",b==null?productImages(p).size():imageOrder(productImages(p),b.shots()).size());
        out.put("board",sb);
        out.put("ignores",s.db.queryForList("SELECT item_key FROM project_ad_ignores WHERE project_id=? ORDER BY created_at",String.class,id));
        out.put("versions",flow.versions(client,id));
        out.put("videoEnabled",video.enabled());out.put("videoFamily",VideoModels.family(p));out.put("closing",Closing.of(p));out.put("videoMaxSeconds",VideoModels.maxSeconds(p));out.put("aiEnabled",ai.enabled());
        out.put("options",Map.of("durations",VideoModels.durations(p),"narrator",NARRATOR,"productId",PRODUCT_ID,"styles",new ArrayList<>(STYLES.keySet()),"maxImages",MAX_IMAGES,"maxRefs",MAX_REFS));
        return out;
    }

    // ---------- 设置、换商品 ----------
    @Transactional
    public Map<String,Object> settings(String client,String user,String id,SettingsInput in){
        Project p=project(client,id);
        if(p.revision()!=in.revision()) throw conflict();
        Map<String,Object> config=new LinkedHashMap<>(p.config());String name=p.name();
        if(in.ratio()!=null) config.put("videoRatio",pick(in.ratio(),RATIOS,"画幅只能选竖屏 9:16 或横屏 16:9"));Closing.apply(config,in.closing());
        if(in.resolution()!=null) config.put("videoResolution",pick(in.resolution(),RESOLUTIONS,"分辨率只能选 480p、720p 或 1080p"));
        if(in.personaName()!=null){
            String persona=in.personaName().trim();
            if(persona.length()>30) throw Store.bad("人群名称最多 30 个字");
            if(persona.isEmpty()){config.remove("personaId");config.remove("personaName");}
            else {config.put("personaName",persona);config.put("personaId",str(in.personaId()));}
        }
        if(in.name()!=null){name=in.name().trim();if(name.isEmpty()||name.length()>150) throw Store.bad("项目名称需要 1 到 150 个字");}
        flow.writeConfig(client,p,name,config);
        s.audit(client,user,"修改项目设置",name);
        return flow(client,id);
    }
    @Transactional
    public Map<String,Object> changeProduct(String client,String user,String id,String anchor,int revision){
        Project p=project(client,id);if(p.revision()!=revision) throw conflict();
        List<Asset> members=media.productMembers(client,anchor);List<Asset> images=orderedImages(members);
        if(images.isEmpty()||images.size()>30) throw Store.bad("商品需要 1 到 30 张图片");
        Map<String,Object> card=flow.productCard(members.get(0),flow.assets(client));
        Map<String,Object> config=new LinkedHashMap<>(p.config());
        config.put("productAnchorId",members.get(0).id());config.put("productName",card.get("name"));config.put("productAssetIds",images.stream().map(Asset::id).toList());config.put("productCoverId",card.get("coverId"));
        config.remove("personaId");config.remove("personaName");
        flow.writeConfig(client,p,p.name(),config);
        s.db.update("UPDATE projects SET sku=? WHERE id=?",members.get(0).sku(),id);
        // 剧本里的商品道具跟着换；剧本和分镜都要重新确认
        s.db.update("UPDATE project_story_scripts SET confirmed=FALSE,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=?",user,Store.now(),id);
        s.db.update("UPDATE project_story_boards SET confirmed=FALSE,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=?",user,Store.now(),id);
        s.audit(client,user,"项目换商品",p.name()+" → "+card.get("name"));
        return flow(client,id);
    }

    // ---------- 剧本素材 ----------
    record Material(String name,String facts,Map<String,List<String>> understanding,List<ProductLibraryService.Persona> personas,Object risks,boolean hasPrice,List<String> productWords) {}
    @SuppressWarnings("unchecked")
    Material material(String client,Project p){
        String anchor=anchorOf(p);Map<String,Object> a=analysis.get(client,anchor);
        Map<String,Object> u=products.understanding(client,anchor);
        Map<String,List<String>> understanding=u.get("understanding") instanceof Map<?,?> m?(Map<String,List<String>>)m:Map.of();
        List<ProductLibraryService.Persona> personas=u.get("personas") instanceof List<?> l?l.stream().filter(ProductLibraryService.Persona.class::isInstance).map(ProductLibraryService.Persona.class::cast).toList():List.of();
        Object report=a.get("report");Object risks=report instanceof Map<?,?> r&&r.get("exaggeration_risks") instanceof List<?> rl?rl:List.of();
        // 项目填了这次的活动，就算有价格依据（活动文本作为事实交给 AI）
        return new Material(str(p.config().get("productName")),p.facts(),understanding,personas,risks,report!=null&&hasPrice(s.write(report))||!promo(p).isEmpty(),AdCheck.productWords(risks));
    }
    /** 商品资料只给已核对的商品事实和商品理解（不给原始分析里的待验证内容），外加人群和不能夸大的说法 */
    private Map<String,Object> context(Project p,Material m){
        Map<String,Object> in=new LinkedHashMap<>();
        in.put("product",m.name());in.put("facts",m.facts());in.put("understanding",m.understanding());
        String persona=str(p.config().get("personaName"));
        ProductLibraryService.Persona pr=m.personas().stream().filter(x->x.name().equals(persona)).findFirst().orElse(null);
        in.put("persona",pr!=null?pr:persona.isBlank()?"没指定，按商品的人群挑最合适的":persona);
        in.put("personas",m.personas().stream().map(ProductLibraryService.Persona::name).toList());
        in.put("hasPrice",m.hasPrice());in.put("productRisks",m.risks());
        String promo=promo(p);if(!promo.isEmpty()) in.put("promo",promo);
        return in;
    }

    // ---------- 对话 ----------
    /** 一回合：用户说一句，AI 回一段，必要时改剧本。AI 失败时什么都不存（页面上保留用户这句，点重试再发）。 */
    @Transactional
    public Map<String,Object> turn(String client,String user,String id,int scriptRevision,String raw){
        Project p=project(client,id);
        if(!ai.enabled()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,AiService.STORY_NO_AI);
        String text=str(raw).trim();
        if(text.isEmpty()) throw Store.bad("先说点什么");
        if(text.length()>MESSAGE_LENGTH) throw Store.bad("一次最多说 "+MESSAGE_LENGTH+" 字");
        s.db.queryForObject("SELECT id FROM projects WHERE id=? FOR UPDATE",String.class,id);
        ScriptRow sr=script(client,p);
        if((sr==null?0:sr.revision())!=scriptRevision) throw new ResponseStatusException(HttpStatus.CONFLICT,"剧本刚被改过，请刷新后再说");
        // 贴了抖音、小红书链接：不去抓，也不问模型，直接提示先传到参考视频库
        if(LINK.matcher(text).find()){
            saveTurn(client,user,id,text,LINK_REPLY,null,null,List.of());
            touch(id);s.audit(client,user,"故事对话",p.name()+" / 贴了链接");
            Map<String,Object> out=flow(client,id);out.put("changes",List.of());
            return out;
        }
        Material m=material(client,p);Prop product=productProp(p);
        Script cur=sr==null?StoryScripts.empty(product):sr.data();
        List<Map<String,Object>> history=messages(client,id);
        Map<String,Object> input=context(p,m);
        input.put("script",cur);input.put("scriptConfirmed",sr!=null&&sr.confirmed());
        input.put("style",cur.style());input.put("styles",STYLES.keySet());
        List<Map<String,Object>> material=refMaterial(client,p);
        if(!material.isEmpty()) input.put("references",material);
        List<String> pending=refCards(client,p).stream().filter(c->!Boolean.TRUE.equals(c.get("ready"))).map(c->str(c.get("name"))).toList();
        if(!pending.isEmpty()) input.put("referencesNotReady",pending);
        input.put("history",history.subList(Math.max(0,history.size()-CONTEXT_MESSAGES),history.size()).stream().map(x->Map.of("role",x.get("role"),"content",x.get("content"))).toList());
        input.put("message",text);
        input.put("durations",VideoModels.durations(p));
        input.put("closing",Closing.rule(Closing.of(p)));
        AiService.StoryTurnDraft d=ai.storyTurn(input,m.hasPrice(),m.productWords());
        Script next;
        try{next=StoryScripts.merge(cur,d.patch(),product,s.json);checkDuration(p,next);}
        catch(ResponseStatusException e){throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 给的剧本改动不合格（"+e.getReason()+"），剧本没有改动，再发一次试试");}
        // 有参考视频时，AI 写剧本的这一回合记下参考了哪几条
        List<RefNote> notes=refNotes(client,p);
        if(d.patch()!=null&&!d.patch().isEmpty()&&!notes.isEmpty()) next=next.withAdaptRefs(notes);
        List<String> changes=StoryScripts.diff(sr==null?null:cur,next);
        Integer rev=null;
        if(!changes.isEmpty()) rev=writeScript(client,user,p,sr,next,"AI",true,false);
        saveTurn(client,user,id,text,d.reply(),rev,changes,d.suggestions());
        touch(id);s.audit(client,user,"故事对话",p.name()+(changes.isEmpty()?"":" / 改了剧本 "+changes.size()+" 处"));
        Map<String,Object> out=flow(client,id);out.put("changes",changes);
        return out;
    }
    private void saveTurn(String client,String user,String id,String text,String reply,Integer rev,List<String> changes,List<String> suggestions){
        int seq=s.db.queryForObject("SELECT COALESCE(MAX(seq),0) FROM project_story_messages WHERE project_id=?",Integer.class,id);
        var now=Store.now();
        s.db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",Store.id(),id,client,seq+1,"user",text,null,null,user,now);
        s.db.update("INSERT INTO project_story_messages(id,project_id,client_id,seq,role,content,script_revision,changes_json,created_by,created_at,suggestions_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)",Store.id(),id,client,seq+2,"assistant",reply,rev,
            changes==null||changes.isEmpty()?null:s.write(changes),user,now.plusNanos(1000),suggestions==null||suggestions.isEmpty()?null:s.write(suggestions));
    }
    /** 写一版剧本（对话里 AI 改的或手动改的），留快照；剧本变了，分镜要重新确认 */
    private int writeScript(String client,String user,Project p,ScriptRow sr,Script next,String source,boolean fromAi,boolean confirmed){
        var now=Store.now();int rev;
        if(sr==null){
            rev=1;
            s.db.update("INSERT INTO project_story_scripts(project_id,client_id,script_json,origin_json,source,confirmed,revision,updated_by,updated_at) VALUES(?,?,?,?,?,?,1,?,?)",p.id(),client,s.write(next),fromAi?s.write(next):null,source,confirmed,user,now);
        } else {
            rev=sr.revision()+1;
            int n=fromAi?s.db.update("UPDATE project_story_scripts SET script_json=?,origin_json=?,source=?,confirmed=?,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=? AND revision=?",s.write(next),s.write(next),source,confirmed,user,now,p.id(),sr.revision())
                :s.db.update("UPDATE project_story_scripts SET script_json=?,source=?,confirmed=?,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=? AND revision=?",s.write(next),source,confirmed,user,now,p.id(),sr.revision());
            if(n==0) throw new ResponseStatusException(HttpStatus.CONFLICT,"剧本刚被改过，请刷新后再改");
        }
        if(sr==null||!sr.data().equals(next)){
            s.db.update("INSERT INTO project_story_script_snapshots(project_id,revision,client_id,script_json,source,created_by,created_at) VALUES(?,?,?,?,?,?,?)",p.id(),rev,client,s.write(next),source,user,now);
            s.db.update("UPDATE project_story_boards SET confirmed=FALSE WHERE project_id=?",p.id());
        }
        return rev;
    }
    /** 剧本时长要在项目出片模型的范围内（Seedance 2.5 到 30 秒、Happy Wan 到 45 秒） */
    private static void checkDuration(Project p,Script sc){
        if(!VideoModels.durations(p).contains(sc.duration())) throw Store.bad(VideoModels.label(VideoModels.family(p))+" 的时长只能选 "+VideoModels.durationText(VideoModels.family(p)));
    }
    /** 手动改剧本 / 确认剧本：整份剧本发过来；改过以后要重新确认 */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String,Object> saveScript(String client,String user,String id,int revision,Map<String,Object> raw,boolean confirmed){
        Project p=project(client,id);ScriptRow sr=script(client,p);
        if((sr==null?0:sr.revision())!=revision) throw new ResponseStatusException(HttpStatus.CONFLICT,"剧本刚被改过，请刷新后再改");
        Script next=StoryScripts.clean(raw==null?Map.of():raw,productProp(p));checkDuration(p,next);
        if(confirmed){String why=StoryScripts.notReady(next);if(why!=null) throw Store.bad(why);}
        if(sr!=null&&sr.data().equals(next)&&sr.confirmed()==confirmed) return flow(client,id);
        writeScript(client,user,p,sr,next,sr!=null&&sr.data().equals(next)?sr.source():"MANUAL",false,confirmed);
        touch(id);s.audit(client,user,confirmed?"确认剧本":"保存剧本",p.name());
        return flow(client,id);
    }

    // ---------- 分镜 ----------
    private ScriptRow confirmedScript(String client,Project p){
        ScriptRow sr=script(client,p);
        if(sr==null||!sr.confirmed()) throw Store.bad("先确认剧本再拆分镜");
        return sr;
    }
    /** 拆分镜：AI 拆并写提示词；manual=true 时按分场排好镜头（每场一镜，时长平分），提示词自己写。重拆会替换现在的分镜。 */
    @Transactional
    public Map<String,Object> generateBoard(String client,String user,String id,int revision,boolean manual){
        Project p=project(client,id);ScriptRow sr=confirmedScript(client,p);BoardRow b=board(client,id);
        if((b==null?0:b.revision())!=revision) throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        Script sc=sr.data();List<BoardShot> shots=new ArrayList<>();String source;
        if(manual){
            int n=sc.scenes().size(),base=sc.duration()/n,extra=sc.duration()%n;
            for(int i=0;i<n;i++){
                Scene x=sc.scenes().get(i);
                ShotText t=new ShotText("","",clip(x.action(),FIELD_LENGTH),"",clip(x.product(),120),x.lines().stream().limit(SHOT_LINES).toList(),"","","","");
                shots.add(StoryScripts.shot("k"+(i+1),x.id(),base+(i<extra?1:0),t,null,List.of(),List.of()));
            }
            source="MANUAL";
        } else {
            if(!ai.enabled()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"还没配置文字模型，AI 拆不了分镜；可以自己写分镜");
            Material m=material(client,p);Map<String,Object> input=context(p,m);
            input.put("script",sc);input.put("duration",sc.duration());input.put("ratio",ratioText(ratio(p)));
            shotContext(client,p,input,true);
            Set<String> ids=new LinkedHashSet<>(sc.scenes().stream().map(Scene::id).toList());
            input.put("closing",Closing.rule(Closing.of(p)));
            AiService.StoryShotsDraft d=ai.storyBoard(input,ids,sc.duration(),m.hasPrice(),m.productWords());
            int i=0;boolean clean=clean(p);
            for(AiService.StoryShotDraft x:d.shots()){
                ShotText t=fromDraft(x,"镜头 "+(i+1),clean);
                shots.add(StoryScripts.shot("k"+(++i),x.sceneId(),x.duration(),t,t,pickImages(x.productImages(),productImages(p)),List.of()));
            }
            source="AI";
        }
        shots=StoryScripts.timed(shots);
        var now=Store.now();
        if(b==null) s.db.update("INSERT INTO project_story_boards(project_id,client_id,script_revision,source,shots_json,confirmed,revision,updated_by,updated_at) VALUES(?,?,?,?,?,FALSE,1,?,?)",id,client,sr.revision(),source,s.write(shots),user,now);
        else if(s.db.update("UPDATE project_story_boards SET script_revision=?,source=?,shots_json=?,confirmed=FALSE,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=? AND revision=?",sr.revision(),source,s.write(shots),user,now,id,revision)==0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        touch(id);s.audit(client,user,manual?"按分场排分镜":"AI 拆分镜",p.name()+" / "+shots.size()+" 镜");
        return flow(client,id);
    }
    /** 拆分镜、单镜重写都给 AI 的：风格、纯净版、商品图（编号和规格），拆分镜时再加参考视频 */
    private void shotContext(String client,Project p,Map<String,Object> input,boolean withRefs){
        input.put("clean",clean(p));input.put("productImages",imageList(p));
        if(withRefs){List<Map<String,Object>> material=refMaterial(client,p);if(!material.isEmpty()) input.put("references",material);}
    }
    /** AI 给的商品图编号（从 1 开始）换成图的 id；超出范围的不要 */
    static List<String> pickImages(List<Integer> nos,List<String> ids){
        List<String> out=new ArrayList<>();
        if(nos!=null) for(Integer n:nos) if(n!=null&&n>=1&&n<=ids.size()&&!out.contains(ids.get(n-1))) out.add(ids.get(n-1));
        return out;
    }
    /** AI 给的一镜：长度超了就截（模型偶尔写长），格式不对的报错；纯净版时不要画面文案 */
    private static ShotText fromDraft(AiService.StoryShotDraft x,String label,boolean clean){
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("camera",clip(x.camera(),60));m.put("light",clip(x.light(),60));m.put("visual",clip(x.visual(),FIELD_LENGTH));m.put("action",clip(x.action(),FIELD_LENGTH));
        m.put("product",clip(x.product(),120));m.put("sound",clip(x.sound(),120));m.put("prompt",clip(x.prompt(),SHOT_PROMPT));
        m.put("caption",clean?"":clip(x.caption(),CAPTION_LENGTH));m.put("captionLook",clean?"":clip(x.captionLook(),CAPTION_LOOK));
        List<Map<String,Object>> lines=new ArrayList<>();
        if(x.lines()!=null) for(AiService.StoryLineDraft l:x.lines()) if(l!=null&&!str(l.text()).isBlank()&&lines.size()<SHOT_LINES) lines.add(Map.of("who",clip(str(l.who()),12),"text",clip(str(l.text()),SAY_LENGTH)));
        m.put("lines",lines);
        try{return StoryScripts.shotText(m,label);}catch(ResponseStatusException e){throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 写的"+label+"不合格（"+e.getReason()+"），分镜没有改动");}
    }
    /** 保存 / 确认分镜：可以改每镜的各项和时长，也可以加、删镜头（新镜头不带 id） */
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String,Object> saveBoard(String client,String user,String id,int revision,List<Map<String,Object>> edits,boolean confirmed){
        Project p=project(client,id);ScriptRow sr=script(client,p);BoardRow b=board(client,id);
        if(b==null) throw Store.bad("还没有分镜");
        if(b.revision()!=revision) throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        if(edits==null||edits.isEmpty()) throw Store.bad("至少要有一个镜头");
        if(edits.size()>MAX_SHOTS) throw Store.bad("最多 "+MAX_SHOTS+" 个镜头");
        Set<String> scenes=new HashSet<>(sr==null?List.of():sr.data().scenes().stream().map(Scene::id).toList());
        List<String> productIds=productImages(p);
        Map<String,BoardShot> old=new HashMap<>();b.shots().forEach(x->old.put(x.id(),x));
        Set<String> used=new HashSet<>();List<BoardShot> next=new ArrayList<>();int k=0;
        for(Map<String,Object> e:edits){
            k++;String label="镜头 "+k;
            String sid=str(e.get("id")).trim();BoardShot o=old.get(sid);
            if(o==null||used.contains(sid)){int n=1;while(old.containsKey("k"+n)||used.contains("k"+n)) n++;sid="k"+n;}
            used.add(sid);
            String scene=str(e.get("sceneId")).trim();
            if(!scenes.contains(scene)) throw Store.bad(label+"要属于剧本里的某一场");
            int d=e.get("duration") instanceof Number num?num.intValue():0;
            if(d<1||d>SHOT_MAX) throw Store.bad(label+"的时长要在 1 到 "+SHOT_MAX+" 秒之间");
            ShotText t=StoryScripts.shotText(e,label);
            next.add(StoryScripts.shot(sid,scene,d,t,o==null?null:o.origin(),shotImages(e.get("productImages"),productIds),shotRefs(client,e.get("refs"),label)));
        }
        next=StoryScripts.timed(next);
        int images=imageOrder(productIds,next).size();
        if(images>MAX_IMAGES) throw Store.bad("商品图加每镜参考图一共 "+images+" 张，最多 "+MAX_IMAGES+" 张");
        if(confirmed){
            if(sr==null||!sr.confirmed()) throw Store.bad("先确认剧本");
            if(b.scriptRevision()!=sr.revision()) throw Store.bad("剧本改过了，先按新剧本重拆分镜");
            String why=StoryScripts.boardNotReady(sr.data(),next);if(why!=null) throw Store.bad(why);
        }
        if(s.db.update("UPDATE project_story_boards SET shots_json=?,confirmed=?,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=? AND revision=?",s.write(next),confirmed,user,Store.now(),id,revision)==0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        touch(id);s.audit(client,user,confirmed?"确认分镜":"保存分镜",p.name());
        if(confirmed) s.db.update("UPDATE work_flow SET phase='PRODUCTION',revision=revision+1,updated_at=? WHERE project_id=? AND phase='PLAN'",Store.now(),id);
        return flow(client,id);
    }
    /** 每镜指定的商品图：只认这个商品现在的图 */
    private static List<String> shotImages(Object raw,List<String> productIds){
        List<String> out=new ArrayList<>();
        if(raw instanceof List<?> l) for(Object o:l){String v=str(o).trim();if(productIds.contains(v)&&!out.contains(v)) out.add(v);}
        return out;
    }
    /** 每镜的参考图：资产库里这个客户的图片，最多 3 张，每张一句用途 */
    private List<ShotRef> shotRefs(String client,Object raw,String label){
        List<ShotRef> out=new ArrayList<>();
        if(raw==null) return out;
        if(!(raw instanceof List<?> l)) throw Store.bad(label+" 的参考图格式不对");
        for(Object o:l){
            if(!(o instanceof Map<?,?> r)) throw Store.bad(label+" 的参考图格式不对");
            String rid=str(r.get("id")).trim(),note=str(r.get("note")).trim();
            if(rid.isEmpty()||out.stream().anyMatch(x->x.id().equals(rid))) continue;
            if(note.length()>REF_NOTE) throw Store.bad(label+" 参考图的用途最多 "+REF_NOTE+" 字");
            Models.Asset a;
            try{a=s.asset(client,rid);}catch(ResponseStatusException e){throw Store.bad(label+" 的参考图找不到了，换一张");}
            if(!a.mime().startsWith("image/")) throw Store.bad(label+" 的参考图要是图片");
            out.add(new ShotRef(rid,note));
        }
        if(out.size()>SHOT_REFS) throw Store.bad(label+" 最多 "+SHOT_REFS+" 张参考图");
        return out;
    }
    /** 单镜重写：分场和时长不变，这一镜的各项和 AI 原文都换成新写的；分镜要重新确认 */
    @Transactional
    public Map<String,Object> rewriteShot(String client,String user,String id,String shotId,int revision,String instruction){
        Project p=project(client,id);ScriptRow sr=script(client,p);BoardRow b=board(client,id);
        if(b==null) throw Store.bad("还没有分镜");
        if(b.revision()!=revision) throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        int at=-1;for(int i=0;i<b.shots().size();i++) if(b.shots().get(i).id().equals(shotId)) at=i;
        if(at<0) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"这一镜不在分镜里");
        String ask=str(instruction).trim();if(ask.length()>300) throw Store.bad("一句话最多 300 字");
        if(!ai.enabled()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"还没配置文字模型，AI 重写不了；这一镜可以直接改");
        Material m=material(client,p);Map<String,Object> input=context(p,m);
        BoardShot cur=b.shots().get(at);
        input.put("script",sr==null?null:sr.data());input.put("shot",cur.text());input.put("sceneId",cur.sceneId());input.put("duration",cur.duration());
        input.put("prev",at>0?b.shots().get(at-1).text():null);input.put("next",at+1<b.shots().size()?b.shots().get(at+1).text():null);
        if(!ask.isEmpty()) input.put("instruction",ask);
        shotContext(client,p,input,false);
        AiService.StoryShotDraft d=ai.storyShot(input,m.hasPrice(),m.productWords());
        ShotText t=fromDraft(d,"镜头 "+(at+1),clean(p));
        BoardShot redone=cur.with(t,t);
        List<String> picked=pickImages(d.productImages(),productImages(p));
        if(!picked.isEmpty()) redone=new BoardShot(redone.id(),redone.sceneId(),redone.duration(),redone.start(),redone.end(),redone.camera(),redone.light(),redone.visual(),redone.action(),redone.product(),redone.lines(),redone.sound(),redone.prompt(),redone.origin(),redone.caption(),redone.captionLook(),picked,redone.refs());
        List<BoardShot> next=new ArrayList<>(b.shots());next.set(at,redone);
        if(s.db.update("UPDATE project_story_boards SET shots_json=?,confirmed=FALSE,revision=revision+1,updated_by=?,updated_at=? WHERE project_id=? AND revision=?",s.write(next),user,Store.now(),id,revision)==0)
            throw new ResponseStatusException(HttpStatus.CONFLICT,"分镜刚被改过，请刷新后再改");
        touch(id);s.audit(client,user,"AI 重写一镜",p.name()+" / 镜头 "+(at+1));
        return flow(client,id);
    }

    // ---------- 出片 ----------
    /**
     * 出片词：开头写明每张参考图是什么（图1~N 是商品、后面是第几镜的参考图），风格、纯净版或画面文案的要求，人物 / 场景 / 道具设定（每镜保持一致）；
     * 每一镜的提示词、用哪张商品图、参考图、画面文案（纯净版不写）和台词；声音；之前审片说差的原因。
     * productIds 是商品图（按出片时的顺序），参考图接在后面，编号按 StoryScripts.imageOrder。
     */
    static List<Segment> compose(Script sc,List<BoardShot> shots,String ratio,String productName,List<String> productIds,Map<String,String> labels,boolean clean,List<String> avoid){
        List<Segment> out=new ArrayList<>();int duration=sc.duration();
        List<String> order=imageOrder(productIds,shots);int n=Math.max(1,productIds.size());
        java.util.function.Function<String,String> no=idx->"图"+(order.indexOf(idx)+1);
        StringBuilder style=new StringBuilder("制作"+ratioText(ratio)+"商品短剧，时长 "+duration+" 秒，按"+ratioText(ratio)+"构图。");
        style.append("参考图按提交顺序编号：").append(n>1?"图1至图"+n+" 是商品「"+productName+"」，都是同一件商品":"图1 是商品「"+productName+"」");
        List<String> spec=new ArrayList<>();
        for(String pid:productIds) if(labels!=null&&!str(labels.get(pid)).isBlank()) spec.add(no.apply(pid)+"："+labels.get(pid));
        if(!spec.isEmpty()) style.append("（").append(String.join("；",spec)).append("）");
        for(String rid:order){
            List<String> where=new ArrayList<>();List<String> notes=new ArrayList<>();
            for(int i=0;i<shots.size();i++) for(ShotRef r:shots.get(i).refs()) if(r.id().equals(rid)){where.add(String.valueOf(i+1));if(!str(r.note()).isBlank()&&!notes.contains(r.note())) notes.add(r.note());}
            if(where.isEmpty()) continue;
            style.append("；").append(no.apply(rid)).append(productIds.contains(rid)?" 同时也是第 ":" 是第 ")
                .append(String.join("、",where)).append(" 镜的参考图").append(notes.isEmpty()?"":"（"+String.join("、",notes)+"）");
        }
        style.append("。每一镜里商品的外形、颜色、材质和标识位置都要和商品图一致；参考图只照它的场景、人物或标识来画，参考图里别的商品不要画进来。");
        style.append(clean?"这是纯净版：画面上不要出现任何字幕、文字、花字（商品包装上本来的印字照商品图保留）。"
            :"不要把商品上的印字放大成字幕或花字；画面上的文字只按每一镜写的「画面文案」出现，没写的镜头不加字幕和花字。");
        String look=str(sc.style()).trim();
        if(!look.isEmpty()) style.append("\n风格：").append(STYLES.containsKey(look)?STYLES.get(look):look).append("。每一镜都保持这个风格。");
        if(!sc.characters().isEmpty()){
            style.append("\n人物（每一镜都保持同样的长相、发型或毛色和穿着）：");
            style.append(String.join("；",sc.characters().stream().map(c->c.name()+(c.role().isBlank()?"":"（"+c.role()+"）")+(c.look().isBlank()?"":"："+c.look())).toList())).append("。");
        }
        if(!sc.places().isEmpty()) style.append("\n场景：").append(String.join("；",sc.places().stream().map(x->x.name()+(x.look().isBlank()?"":"："+x.look())).toList())).append("。");
        List<Prop> props=sc.props().stream().filter(x->!x.product()).toList();
        if(!props.isEmpty()) style.append("\n道具：").append(String.join("；",props.stream().map(x->x.name()+(x.look().isBlank()?"":"："+x.look())).toList())).append("。");
        out.add(new Segment("style","画面、商品和人物",style.toString()));
        for(int i=0;i<shots.size();i++){
            BoardShot x=shots.get(i);
            StringBuilder t=new StringBuilder(String.format(Locale.ROOT,"第 %d 镜（第 %.1f~%.1f 秒）：",i+1,x.start(),x.end()));
            t.append(x.prompt().trim());
            List<Line> said=x.lines()==null?List.of():x.lines();
            List<String> talk=said.stream().filter(l->!l.who().equals(NARRATOR)).map(l->l.who()+"：「"+l.text()+"」").toList();
            List<String> voice=said.stream().filter(l->l.who().equals(NARRATOR)).map(l->"「"+l.text()+"」").toList();
            List<String> imgs=x.productImages().stream().filter(productIds::contains).map(pid->no.apply(pid)+(labels!=null&&!str(labels.get(pid)).isBlank()?"（"+labels.get(pid)+"）":"")).toList();
            if(!imgs.isEmpty()) t.append("\n这一镜的商品照").append(String.join("、",imgs)).append("画。");
            List<String> refsHere=x.refs().stream().map(r->no.apply(r.id())+(str(r.note()).isBlank()?"":"（"+r.note()+"）")).toList();
            if(!refsHere.isEmpty()) t.append("\n这一镜参考").append(String.join("、",refsHere)).append("。");
            if(!clean&&!str(x.caption()).isBlank()) t.append("\n画面文案（画面上要出现的文字，").append(str(x.captionLook()).isBlank()?"画面中下方，醒目的大号花字":x.captionLook()).append("）：「").append(x.caption()).append("」");
            if(!talk.isEmpty()) t.append("\n人物对白（口型自然）：").append(String.join("",talk));
            if(!voice.isEmpty()) t.append("\n画外音（声音来自画面之外，不生成字幕）：").append(String.join("",voice));
            out.add(new Segment("shot-"+(i+1),"镜头 "+(i+1),t.toString()));
        }
        List<String> sounds=shots.stream().map(BoardShot::sound).filter(x->x!=null&&!x.isBlank()).distinct().toList();
        out.add(new Segment("sound","声音",(sounds.isEmpty()?"":"环境音和声音："+String.join("；",sounds)+"。")+"人物对白口型自然；画外音只作为声音，语气自然、吐字清楚，不生成对白字幕。"+(clean?"整条视频不出现任何字幕。":"")));
        if(avoid!=null&&!avoid.isEmpty()) out.add(new Segment("avoid","要避开的问题","之前审片说差的地方，这一版要避开："+String.join("；",avoid)));
        return out;
    }
    private List<String> carried(String client,String project){
        List<String> out=new ArrayList<>();
        s.db.query("SELECT v.reason FROM job_verdicts v JOIN jobs j ON j.id=v.job_id WHERE j.client_id=? AND j.project_id=? AND v.rating='BAD' ORDER BY j.created_at",rs->{String r=str(rs.getString(1)).trim();if(!r.isEmpty()&&!out.contains(r)) out.add(r);},client,project);
        return out;
    }
    @Transactional
    public Map<String,Object> createVersion(String client,String user,String id,VersionInput in){
        if(!in.confirmed()) throw Store.bad("先确认出片");
        Project p=project(client,id);ScriptRow sr=script(client,p);BoardRow b=board(client,id);
        if(sr==null||!sr.confirmed()) throw Store.bad("先确认剧本");
        if(b==null||!b.confirmed()||stale(sr,b)) throw Store.bad("先确认分镜再出片");
        s.db.queryForObject("SELECT id FROM clients WHERE id=? FOR UPDATE",String.class,client);
        List<JobRow> jobs=flow.jobRows(client,id);
        if(jobs.stream().anyMatch(j->Set.of("QUEUED","RUNNING").contains(j.status()))) throw new ResponseStatusException(HttpStatus.CONFLICT,"有一版正在出片，等它出好或先取消");
        if(jobs.stream().anyMatch(ProjectFlowService::uncertain)) throw new ResponseStatusException(HttpStatus.CONFLICT,"有一版的提交结果还不确定，先去核对那一版（核对完可以点“取消这一版”）再出新的");
        int duration=sr.data().duration();
        List<Segment> segments=new ArrayList<>(cleanSegments(in.segments()));
        List<String> avoid=carried(client,id);
        if(!avoid.isEmpty()) segments.add(new Segment("avoid","要避开的问题","之前审片说差的地方，这一版要避开："+String.join("；",avoid)));
        String prompt=String.join("\n\n",segments.stream().map(Segment::text).toList());
        if(prompt.length()>PROMPT_LENGTH) throw Store.bad("出片词超过 "+PROMPT_LENGTH+" 字，删掉一些再出");
        String basedOn=str(in.basedOn()).trim();
        if(!basedOn.isEmpty()&&jobs.stream().noneMatch(j->j.id().equals(basedOn))) throw Store.bad("要改的那一版不在这个项目里");
        String note=str(in.note()).trim();
        if(note.isEmpty()) note=jobs.isEmpty()?"首版：按已确认的剧本和分镜出片":"";
        if(note.isEmpty()) throw Store.bad("写一句这一版改了什么");
        if(note.length()>200) throw Store.bad("改动说明最多 200 字");
        List<String> images=orderedImages(media.productMembers(client,anchorOf(p))).stream().map(Asset::id).toList();
        if(images.isEmpty()||images.size()>30) throw Store.bad("商品需要 1 到 30 张图片");
        // 每镜参考图接在商品图后面一起发（和出片词里写的编号一致），一共不超过 30 张
        List<String> all=imageOrder(images,b.shots());
        if(all.size()>MAX_IMAGES) throw Store.bad("商品图加每镜参考图一共 "+all.size()+" 张，最多 "+MAX_IMAGES+" 张；去分镜里删掉一些参考图");
        List<String> extra=new ArrayList<>(all.subList(images.size(),all.size()));
        for(String rid:extra){Asset a;try{a=s.asset(client,rid);}catch(ResponseStatusException e){throw Store.bad("有一张参考图已经删掉了，去分镜里换一张");}if(!a.mime().startsWith("image/")) throw Store.bad("视频参考素材必须是图片");}
        Map<String,Object> config=new LinkedHashMap<>(p.config());
        config.put("productAssetIds",images);config.put("generationPrompt",prompt);config.put("promptSegments",segments);
        if(extra.isEmpty()) config.remove("storyReferenceImageIds"); else config.put("storyReferenceImageIds",extra);
        config.put("changeNote",note);config.put("carriedReasons",avoid);
        if(basedOn.isEmpty()) config.remove("basedOnJobId"); else config.put("basedOnJobId",basedOn);
        config.put("storyTitle",sr.data().title());config.put("storyScene",sr.data().scenes().isEmpty()?"":sr.data().scenes().get(0).place());
        config.put("storyScriptRevision",sr.revision());
        List<StoryShot> said=b.shots().stream().map(x->new StoryShot(x.id(),x.start(),x.end(),"","",List.of(),"",x.prompt(),x.lines()==null?List.of():x.lines().stream().map(Line::text).toList(),"")).toList();
        config.put("confirmedDialogue",dialogue(said,duration));
        List<Models.Shot> shots=List.of(new Models.Shot(duration,"按已确认的分镜和出片词生成；完整时间轴见出片词","",images.get(0),0,true));
        if(s.write(config).length()>20000) throw Store.bad("出片词和项目配置太长了");
        if(s.db.update("UPDATE projects SET shots=?,config=?,duration=?,facts_confirmed=TRUE,status='SCRIPT_READY',revision=revision+1,updated_at=? WHERE client_id=? AND id=? AND revision=?",s.write(shots),s.write(config),duration,Store.now(),client,id,p.revision())==0) throw conflict();
        Project snap=s.project(client,id);
        if(video.enabled()) for(String image:images) if(!s.asset(client,image).mime().startsWith("image/")) throw Store.bad("视频参考素材必须是图片");
        String jobId=Store.id();var now=Store.now();
        int no=s.db.queryForObject("SELECT COALESCE(MAX(revision),0)+1 FROM jobs WHERE project_id=?",Integer.class,id);
        String status=video.enabled()?"QUEUED":"BLOCKED";
        String message=video.enabled()?"已排队：用 "+VideoModels.label(VideoModels.family(snap))+" 出片":"视频供应商"+NOT_CONFIGURED+"；未发出请求";
        s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",jobId,client,id,p.name(),"VIDEO_API",status,0,s.write(snap),message,null,no,now,now,user);
        s.db.update("UPDATE work_flow SET phase='PRODUCTION',revision=revision+1,updated_at=? WHERE project_id=? AND phase='PLAN'",now,id);
        s.audit(client,user,"出片",p.name()+" 第 "+no+" 版 / "+note);
        return flow.versions(client,id).stream().filter(v->v.get("id").equals(jobId)).findFirst().orElseThrow();
    }
    private void touch(String id){s.db.update("UPDATE projects SET updated_at=? WHERE id=?",Store.now(),id);}
}
