package com.shangzhen.workbench;

import java.util.*;
import static com.shangzhen.workbench.ProjectFlowService.str;
import static com.shangzhen.workbench.ProjectFlowService.clip;

/**
 * 故事模式的剧本和分镜格式（纯函数，不碰数据库）：清洗、按补丁合并、比较改了哪里。
 *
 * 剧本 = 标题、一句话梗概、时长（15 / 30 秒）、设定（人物 / 场景 / 道具，人物带固定外观，商品是一个固定道具 id=product）和分场。
 * 设定这一层借鉴了「先改编剧本，再提取人物、场景、道具，再拆分镜、写提示词」的分工：拆分镜和写提示词时按 id 引用设定，
 * 每镜提示词都带上人物的固定外观，跨镜保持一致。只借思路和字段，没有拷贝任何项目的代码或提示词。
 *
 * 补丁（AI 回复里的 patch，也是手动改剧本时的格式）：
 *  - title / logline / duration：给了就替换；
 *  - characters / places / props / scenes：数组，按 id 合并（已有 id 只改给了的字段，没见过的 id 或没 id 就追加）；
 *  - remove：要删掉的 id（人物、场景、道具、分场都行）；order：分场的新顺序（必须是删完以后全部分场 id 的一个排列）。
 *  商品道具（id=product）由后端按商品库写，补丁改不了也删不掉。
 *  - style：风格（预设或自己写）；adapt：照参考视频改编时保留了什么、改了什么（参考了哪几条由后端按项目选的参考视频写）。
 *
 * 分镜每镜除了文字，还有：画面文案 / 花字（caption，位置和样式写在 captionLook）、用这个商品的哪几张图（productImages）、
 * 这一镜的参考图（refs，0 到 3 张，每张一句用途）。出片时参考图接在商品图后面一起发，按提交顺序编号写进出片词。
 */
final class StoryScripts {
    private StoryScripts(){}
    /** 所有可能的整档时长；具体项目能选哪几档看出片模型（VideoModels.durations），在 StoryFlowService 里再卡一遍 */
    static final List<Integer> DURATIONS=List.of(15,30,45);
    static final String PRODUCT_ID="product",NARRATOR="旁白";
    static final int MAX_CHARACTERS=6,MAX_PLACES=6,MAX_PROPS=8,MAX_SCENES=8,MAX_SCENE_LINES=4,SAY_LENGTH=60;
    static final int MIN_SHOTS=3,MAX_SHOTS=12,SHOT_MIN=2,SHOT_MAX=10,SHOT_LINES=3,SHOT_PROMPT=800,FIELD_LENGTH=300;
    static final int STYLE_LENGTH=40,CAPTION_LENGTH=60,CAPTION_LOOK=40,SHOT_REFS=3,REF_NOTE=30,MAX_IMAGES=30;
    /** 风格预设：名字 → 写进出片词的说明。也可以自己写，不在这里的按原样写进出片词。 */
    static final Map<String,String> STYLES=new LinkedHashMap<>();
    static {
        STYLES.put("真人短剧","真人实拍质感的剧情短剧，自然光影，生活化的表演和场景");
        STYLES.put("AI 短剧（霸总/反转）","AI 短剧风格：霸总、反转剧情，戏剧化的冲突和表情特写，镜头切换快、情绪起伏大");
        STYLES.put("泰式广告","泰式广告风格：先铺垫生活里的小困境，再用夸张、超现实的反转解决，幽默里带温情");
        STYLES.put("微缩小人国","微缩小人国风格：移轴微缩摄影质感，小人在巨大的商品和原料之间劳作，多用俯视和大全景");
        STYLES.put("抽象产品广告","抽象产品广告风格：纯色或极简背景，聚光灯打在商品上，慢动作、颗粒飞溅、超现实变形");
        STYLES.put("动画拟人","动画拟人风格：动物拟人角色，3D 动画质感，表情和动作夸张生动");
    }

    record Person(String id,String name,String role,String look) {}
    record Place(String id,String name,String look) {}
    record Prop(String id,String name,String look,boolean product) {}
    record Line(String who,String text) {}
    record Scene(String id,String place,String time,String action,List<Line> lines,String mood,String product) {}
    /** 参考了哪条参考视频（id 给系统用，name 给人看） */
    record RefNote(String id,String name) {}
    record Adapt(List<RefNote> refs,String keep,String change) {}
    /** style、adapt 是后加的：旧剧本里没有（读出来是 null），一律经 norm() 整理成空串和 null */
    record Script(String title,String logline,int duration,List<Person> characters,List<Place> places,List<Prop> props,List<Scene> scenes,String style,Adapt adapt) {
        Script(String title,String logline,int duration,List<Person> characters,List<Place> places,List<Prop> props,List<Scene> scenes){this(title,logline,duration,characters,places,props,scenes,"",null);}
        Script norm(){
            Adapt a=adapt==null||(adapt.refs()==null||adapt.refs().isEmpty())&&str(adapt.keep()).isBlank()&&str(adapt.change()).isBlank()?null
                :new Adapt(adapt.refs()==null?List.of():adapt.refs(),str(adapt.keep()),str(adapt.change()));
            return new Script(title,logline,duration,characters,places,props,scenes,str(style),a);
        }
        Script withAdaptRefs(List<RefNote> refs){
            Adapt a=adapt==null?new Adapt(List.of(),"",""):adapt;
            return new Script(title,logline,duration,characters,places,props,scenes,style,new Adapt(refs,a.keep(),a.change())).norm();
        }
    }
    /** 一镜的文字部分（AI 原文也是这个格式）；caption 是画面上的文案 / 花字，captionLook 是它的位置和样式 */
    record ShotText(String camera,String light,String visual,String action,String product,List<Line> lines,String sound,String prompt,String caption,String captionLook) {
        ShotText norm(){return new ShotText(str(camera),str(light),str(visual),str(action),str(product),lines==null?List.of():lines,str(sound),str(prompt),str(caption),str(captionLook));}
    }
    /** 这一镜的一张参考图：资产 id 和一句用途（「场景参考」「品牌头像」） */
    record ShotRef(String id,String note) {}
    record BoardShot(String id,String sceneId,int duration,double start,double end,String camera,String light,String visual,String action,String product,List<Line> lines,String sound,String prompt,ShotText origin,
                     String caption,String captionLook,List<String> productImages,List<ShotRef> refs) {
        ShotText text(){return new ShotText(camera,light,visual,action,product,lines,sound,prompt,caption,captionLook);}
        BoardShot with(ShotText t,ShotText o){return new BoardShot(id,sceneId,duration,start,end,t.camera(),t.light(),t.visual(),t.action(),t.product(),t.lines(),t.sound(),t.prompt(),o,t.caption(),t.captionLook(),productImages,refs);}
        BoardShot at(double s,double e){return new BoardShot(id,sceneId,duration,s,e,camera,light,visual,action,product,lines,sound,prompt,origin,caption,captionLook,productImages,refs);}
        /** 旧分镜里没有画面文案、商品图、参考图（读出来是 null） */
        BoardShot norm(){return new BoardShot(id,sceneId,duration,start,end,str(camera),str(light),str(visual),str(action),str(product),lines==null?List.of():lines,str(sound),str(prompt),origin==null?null:origin.norm(),
            str(caption),str(captionLook),productImages==null?List.of():productImages,refs==null?List.of():refs);}
    }
    static BoardShot shot(String id,String sceneId,int duration,ShotText t,ShotText origin,List<String> productImages,List<ShotRef> refs){
        return new BoardShot(id,sceneId,duration,0,0,t.camera(),t.light(),t.visual(),t.action(),t.product(),t.lines(),t.sound(),t.prompt(),origin,t.caption(),t.captionLook(),productImages,refs);
    }

    static Script empty(Prop product){return new Script("","",15,List.of(),List.of(),List.of(product),List.of());}
    static Prop productProp(String name,String look){return new Prop(PRODUCT_ID,clip(str(name).isBlank()?"商品":name.trim(),30),clip(str(look).trim(),200),true);}

    // ---------- 清洗 ----------
    /** 模型有时把内部编号写进给人看的文字里（「新百伦鞋子（id=product）」），去掉 */
    private static final java.util.regex.Pattern INTERNAL_ID=java.util.regex.Pattern.compile("[（(]\\s*id\\s*[=:：]\\s*[A-Za-z0-9_]+\\s*[）)]|\\bid\\s*=\\s*product\\b");
    /** 给人看的文字去掉内部编号（AI 的回复、快捷回复也走这里） */
    static String plain(Object raw){return INTERNAL_ID.matcher(str(raw)).replaceAll("");}
    private static String text(Object raw,int max,String label){
        String v=INTERNAL_ID.matcher(str(raw)).replaceAll("").trim();
        if(v.length()>max) throw Store.bad(label+"最多 "+max+" 字");
        return v;
    }
    @SuppressWarnings("unchecked")
    private static List<Map<String,Object>> maps(Object raw,String label){
        if(raw==null) return List.of();
        if(!(raw instanceof List<?> l)) throw Store.bad(label+"格式不对");
        List<Map<String,Object>> out=new ArrayList<>();
        for(Object o:l){if(!(o instanceof Map<?,?> m)) throw Store.bad(label+"格式不对");out.add((Map<String,Object>)m);}
        return out;
    }
    static List<Line> lines(Object raw,int max,String label){
        List<Line> out=new ArrayList<>();
        if(raw==null) return out;
        if(!(raw instanceof List<?> l)) throw Store.bad(label+"的台词格式不对");
        for(Object o:l){
            String who,t;
            if(o instanceof Map<?,?> m){who=str(m.get("who")).trim();t=str(m.get("text")).trim();}
            else {who=NARRATOR;t=str(o).trim();}
            if(t.isEmpty()) continue;
            if(t.length()>SAY_LENGTH) throw Store.bad(label+"每句台词最多 "+SAY_LENGTH+" 字");
            if(who.length()>12) throw Store.bad(label+"说台词的人名最多 12 字");
            out.add(new Line(who.isEmpty()?NARRATOR:who,t.replaceAll("^[「“\"]|[」”\"]$","")));
        }
        if(out.size()>max) throw Store.bad(label+"最多 "+max+" 句台词");
        return out;
    }
    /** 把一个 Map 洗成剧本；商品道具总是按 product 重写 */
    static Script clean(Map<String,Object> m,Prop product){
        String title=text(m.get("title"),30,"标题"),logline=text(m.get("logline"),120,"一句话梗概");
        int duration=m.get("duration") instanceof Number n?n.intValue():15;
        if(!DURATIONS.contains(duration)) throw Store.bad("时长只能选 15、30 或 45 秒");
        Set<String> ids=new HashSet<>();
        List<Person> cs=new ArrayList<>();
        for(Map<String,Object> x:maps(m.get("characters"),"人物")){
            if(blank(x,"name","role","look")) continue;
            String name=text(x.get("name"),12,"人物名");if(name.isEmpty()) throw Store.bad("人物要有名字");
            cs.add(new Person(id(x,"c",ids),name,text(x.get("role"),40,"人物身份"),text(x.get("look"),200,"人物外观")));
        }
        if(cs.size()>MAX_CHARACTERS) throw Store.bad("人物最多 "+MAX_CHARACTERS+" 个");
        List<Place> ps=new ArrayList<>();
        for(Map<String,Object> x:maps(m.get("places"),"场景设定")){
            if(blank(x,"name","look")) continue;
            String name=text(x.get("name"),40,"场景名");if(name.isEmpty()) throw Store.bad("场景要有名字");
            ps.add(new Place(id(x,"l",ids),name,text(x.get("look"),200,"场景描述")));
        }
        if(ps.size()>MAX_PLACES) throw Store.bad("场景设定最多 "+MAX_PLACES+" 个");
        List<Prop> props=new ArrayList<>();props.add(product);ids.add(PRODUCT_ID);
        for(Map<String,Object> x:maps(m.get("props"),"道具")){
            if(PRODUCT_ID.equals(str(x.get("id")))||Boolean.TRUE.equals(x.get("product"))) continue;
            String name=text(x.get("name"),30,"道具名");if(name.isEmpty()) continue;
            props.add(new Prop(id(x,"d",ids),name,text(x.get("look"),200,"道具描述"),false));
        }
        if(props.size()>MAX_PROPS) throw Store.bad("道具最多 "+MAX_PROPS+" 个（含商品）");
        Map<String,String> placeName=new HashMap<>();for(Place x:ps) placeName.put(x.id(),x.name());
        List<Scene> ss=new ArrayList<>();int k=0;
        for(Map<String,Object> x:maps(m.get("scenes"),"分场")){
            if(blank(x,"place","time","action","mood","product")&&!(x.get("lines") instanceof List<?> l&&!l.isEmpty())) continue;
            k++;String label="第 "+k+" 场";
            String place=text(x.get("place"),40,label+"的场景");place=placeName.getOrDefault(place,place);
            java.util.regex.Matcher code=java.util.regex.Pattern.compile("^[A-Za-z]{1,2}("+"\\d+)$").matcher(place);
            if(code.matches()){int n=Integer.parseInt(code.group(1));if(n>=1&&n<=ps.size()) place=ps.get(n-1).name();}
            ss.add(new Scene(id(x,"s",ids),place,text(x.get("time"),20,label+"的时间"),text(x.get("action"),FIELD_LENGTH,label+"的动作"),
                lines(x.get("lines"),MAX_SCENE_LINES,label),text(x.get("mood"),20,label+"的情绪"),text(x.get("product"),120,label+"的商品出场")));
        }
        if(ss.size()>MAX_SCENES) throw Store.bad("分场最多 "+MAX_SCENES+" 场");
        String style=text(m.get("style"),STYLE_LENGTH,"风格");
        Adapt adapt=null;
        if(m.get("adapt") instanceof Map<?,?> a){
            List<RefNote> refs=new ArrayList<>();
            if(a.get("refs") instanceof List<?> rl) for(Object o:rl) if(o instanceof Map<?,?> r&&str(r.get("id")).matches("[A-Za-z0-9_-]{1,36}")&&refs.size()<2) refs.add(new RefNote(str(r.get("id")),clip(str(r.get("name")).trim(),60)));
            adapt=new Adapt(refs,text(a.get("keep"),200,"保留了参考视频的什么"),text(a.get("change"),200,"改了参考视频的什么"));
        }
        return new Script(title,logline,duration,cs,ps,props,ss,style,adapt).norm();
    }
    /** 整行都空着（页面上点了「加一个」没填）就不要了 */
    private static boolean blank(Map<String,Object> x,String... keys){for(String k:keys) if(!str(x.get(k)).isBlank()) return false;return true;}
    private static String id(Map<String,Object> x,String prefix,Set<String> used){
        String v=str(x.get("id")).trim();
        if(!v.matches("[A-Za-z0-9_-]{1,24}")||used.contains(v)){int n=1;while(used.contains(prefix+n)) n++;v=prefix+n;}
        used.add(v);return v;
    }
    /** 确认剧本前的检查 */
    static String notReady(Script s){
        if(s.title().isBlank()) return "剧本还没有标题";
        if(s.scenes().isEmpty()) return "剧本还没有分场";
        for(int i=0;i<s.scenes().size();i++){Scene x=s.scenes().get(i);if(x.place().isBlank()||x.action().isBlank()) return "第 "+(i+1)+" 场还没写场景或动作";}
        return null;
    }

    // ---------- 合并补丁 ----------
    @SuppressWarnings("unchecked")
    static Map<String,Object> asMap(Script s,com.fasterxml.jackson.databind.ObjectMapper json){return json.convertValue(s,Map.class);}
    @SuppressWarnings("unchecked")
    static Script merge(Script cur,Map<String,Object> patch,Prop product,com.fasterxml.jackson.databind.ObjectMapper json){
        if(patch==null||patch.isEmpty()) return cur;
        Map<String,Object> base=new LinkedHashMap<>(asMap(cur,json));
        for(String k:List.of("title","logline","duration","style")) if(patch.containsKey(k)&&patch.get(k)!=null) base.put(k,patch.get(k));
        // adapt 只收 keep / change（参考了哪几条由后端写）
        if(patch.get("adapt") instanceof Map<?,?> a){
            Map<String,Object> was=base.get("adapt") instanceof Map<?,?> c?new LinkedHashMap<>((Map<String,Object>)c):new LinkedHashMap<>();
            for(String k:List.of("keep","change")) if(a.get(k)!=null) was.put(k,a.get(k));
            base.put("adapt",was);
        }
        // 新条目在这里就编好 id（避开剧本里出现过的所有 id，包括这次删掉的），order 里才能引用新加的分场
        Set<String> seen=new HashSet<>();
        for(String k:List.of("characters","places","props","scenes")) for(Map<String,Object> x:maps(base.get(k),k)) seen.add(str(x.get("id")));
        Map<String,String> prefix=Map.of("characters","c","places","l","props","d","scenes","s");
        Set<String> remove=new HashSet<>();
        if(patch.get("remove") instanceof List<?> l) for(Object o:l) if(!PRODUCT_ID.equals(str(o))) remove.add(str(o));
        for(String k:List.of("characters","places","props","scenes")){
            List<Map<String,Object>> items=new ArrayList<>();
            for(Map<String,Object> x:maps(base.get(k),k)) if(!remove.contains(str(x.get("id")))) items.add(new LinkedHashMap<>(x));
            for(Map<String,Object> x:maps(patch.get(k),k)){
                String id=str(x.get("id"));
                if(PRODUCT_ID.equals(id)) continue;
                Map<String,Object> hit=id.isEmpty()?null:items.stream().filter(y->id.equals(str(y.get("id")))).findFirst().orElse(null);
                if(hit!=null) x.forEach((f,v)->{if(v!=null) hit.put(f,v);});
                else {
                    Map<String,Object> add=new LinkedHashMap<>(x);
                    if(id.isEmpty()||seen.contains(id)||!id.matches("[A-Za-z0-9_-]{1,24}")){int n=1;while(seen.contains(prefix.get(k)+n)) n++;add.put("id",prefix.get(k)+n);}
                    seen.add(str(add.get("id")));items.add(add);
                }
            }
            base.put(k,items);
        }
        if(patch.get("order") instanceof List<?> order&&!order.isEmpty()){
            List<Map<String,Object>> scenes=(List<Map<String,Object>>)base.get("scenes");
            List<String> want=order.stream().map(ProjectFlowService::str).toList();
            List<String> have=scenes.stream().map(x->str(x.get("id"))).toList();
            // 写了的按写的顺序排在前面，没写到的保持原来的先后接在后面；写了不存在的分场算格式不对
            if(!have.containsAll(want)||new HashSet<>(want).size()!=want.size()) throw Store.bad("分场的新顺序对不上");
            List<Map<String,Object>> sorted=new ArrayList<>(scenes);
            sorted.sort(Comparator.comparingInt(x->{int i=want.indexOf(str(x.get("id")));return i<0?want.size()+have.indexOf(str(x.get("id"))):i;}));
            base.put("scenes",sorted);
        }
        return clean(base,product);
    }

    // ---------- 改了哪里（右侧高亮用） ----------
    static List<String> diff(Script a,Script b){
        List<String> out=new ArrayList<>();
        if(a==null){
            if(!b.title().isBlank()) out.add("title");if(!b.logline().isBlank()) out.add("logline");
            if(!str(b.style()).isBlank()) out.add("style");if(b.adapt()!=null) out.add("adapt");
            b.characters().forEach(x->out.add("characters."+x.id()));b.places().forEach(x->out.add("places."+x.id()));
            b.props().stream().filter(x->!x.product()).forEach(x->out.add("props."+x.id()));b.scenes().forEach(x->out.add("scenes."+x.id()));
            return out;
        }
        if(!a.title().equals(b.title())) out.add("title");
        if(!a.logline().equals(b.logline())) out.add("logline");
        if(a.duration()!=b.duration()) out.add("duration");
        if(!str(a.style()).equals(str(b.style()))) out.add("style");
        if(!Objects.equals(a.adapt(),b.adapt())) out.add("adapt");
        list(out,"characters",a.characters(),b.characters(),Person::id);
        list(out,"places",a.places(),b.places(),Place::id);
        list(out,"props",a.props(),b.props(),Prop::id);
        Map<String,Scene> old=new HashMap<>();a.scenes().forEach(x->old.put(x.id(),x));
        for(Scene x:b.scenes()){
            Scene o=old.get(x.id());
            if(o==null){out.add("scenes."+x.id());continue;}
            if(!o.place().equals(x.place())||!o.time().equals(x.time())) out.add("scenes."+x.id()+".place");
            if(!o.action().equals(x.action())) out.add("scenes."+x.id()+".action");
            if(!o.lines().equals(x.lines())) out.add("scenes."+x.id()+".lines");
            if(!o.mood().equals(x.mood())) out.add("scenes."+x.id()+".mood");
            if(!o.product().equals(x.product())) out.add("scenes."+x.id()+".product");
        }
        for(Scene o:a.scenes()) if(b.scenes().stream().noneMatch(x->x.id().equals(o.id()))) out.add("removed.scenes."+o.id());
        List<String> ao=a.scenes().stream().map(Scene::id).filter(id->b.scenes().stream().anyMatch(x->x.id().equals(id))).toList();
        List<String> bo=b.scenes().stream().map(Scene::id).filter(old::containsKey).toList();
        if(!ao.equals(bo)) out.add("scenes.order");
        return out;
    }
    private static <T> void list(List<String> out,String k,List<T> a,List<T> b,java.util.function.Function<T,String> id){
        for(T x:b){T o=a.stream().filter(y->id.apply(y).equals(id.apply(x))).findFirst().orElse(null);if(!x.equals(o)) out.add(k+"."+id.apply(x));}
        for(T o:a) if(b.stream().noneMatch(x->id.apply(x).equals(id.apply(o)))) out.add("removed."+k+"."+id.apply(o));
    }

    // ---------- 分镜 ----------
    static ShotText shotText(Map<String,Object> m,String label){
        return new ShotText(text(m.get("camera"),60,label+"的运镜"),text(m.get("light"),60,label+"的光线"),text(m.get("visual"),FIELD_LENGTH,label+"的画面"),
            text(m.get("action"),FIELD_LENGTH,label+"的人物动作"),text(m.get("product"),120,label+"的商品露出"),lines(m.get("lines"),SHOT_LINES,label),
            text(m.get("sound"),120,label+"的声音"),text(m.get("prompt"),SHOT_PROMPT,label+"的出片提示词"),
            text(m.get("caption"),CAPTION_LENGTH,label+"的画面文案"),text(m.get("captionLook"),CAPTION_LOOK,label+"的文案位置和样式"));
    }
    /** 按每镜时长重新排时间（start / end） */
    static List<BoardShot> timed(List<BoardShot> shots){
        List<BoardShot> out=new ArrayList<>();double t=0;
        for(BoardShot x:shots){out.add(x.at(t,t+x.duration()));t+=x.duration();}
        return out;
    }
    /**
     * 出片时发出去的参考图：商品图在前（按商品库的顺序），后面按镜头顺序接每镜的参考图；同一张图只发一次（和 JobWorker.referenceIds 去重一样），
     * 图的编号就是它在这个列表里的位置 + 1。
     */
    static List<String> imageOrder(List<String> productIds,List<BoardShot> shots){
        LinkedHashSet<String> out=new LinkedHashSet<>(productIds);
        for(BoardShot x:shots) for(ShotRef r:x.refs()==null?List.<ShotRef>of():x.refs()) out.add(r.id());
        return new ArrayList<>(out);
    }
    static String boardNotReady(Script s,List<BoardShot> shots){
        if(shots.size()<1) return "还没有镜头";
        if(shots.size()>MAX_SHOTS) throw Store.bad("最多 "+MAX_SHOTS+" 个镜头");
        int total=0;
        for(int i=0;i<shots.size();i++){
            BoardShot x=shots.get(i);total+=x.duration();
            if(x.prompt().isBlank()) return "镜头 "+(i+1)+" 还没写出片提示词";
        }
        if(total!=s.duration()) return "镜头加起来 "+total+" 秒，要等于剧本的 "+s.duration()+" 秒";
        return null;
    }
}
