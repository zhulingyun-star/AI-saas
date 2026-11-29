package com.shangzhen.workbench;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 广告用语检查的后端版本，规则和前端 fronted/src/adcheck.ts 是同一套（极限词、治病功效、说死的承诺、没依据的价格、商品分析里不能夸大的说法）。
 * 改词表时两边一起改。故事模式用它检查 AI 写出来的台词：
 *  - price（商品资料里没有价格却说了价格）、med（治病功效）算编造商品事实，AI 结果直接不收；
 *  - 其余只提醒，和页面上一样不拦。
 */
final class AdCheck {
    private AdCheck(){}
    record Hit(int at,String word,String cat) {}
    private static final String[][] WORDS={
        {"全网最低","ext"},{"全网第一","ext"},{"全网最火","ext"},{"销量第一","ext"},{"独一无二","ext"},{"绝无仅有","ext"},{"国家级","ext"},{"世界级","ext"},
        {"顶级","ext"},{"史上","ext"},{"首选","ext"},{"极致","ext"},{"第一","ext"},{"最","ext"},
        {"药到病除","med"},{"缓解疼痛","med"},{"治疗","med"},{"根治","med"},{"治愈","med"},{"抗癌","med"},{"疗效","med"},{"消炎","med"},{"杀菌","med"},{"矫正","med"},{"医用","med"},
        {"100%有效","fake"},{"100% 有效","fake"},{"百分百","fake"},{"永不","fake"},{"永久","fake"},{"绝对","fake"},{"保证","fake"},{"零风险","fake"},{"无效退款","fake"},
    };
    private static final Map<String,Pattern> SKIP=Map.of("最",Pattern.compile("^最(近|后|终|初|早|晚|多|少|长|短)"),
        "第一",Pattern.compile("^第一(次|个|句|眼|天|步|版|镜|套|条|集|季|件|段|秒|部分|时间)"));
    /** 「治愈」多半在说情绪（治愈系、很治愈、温暖治愈的画面），只有说能治好什么时才算治病功效 */
    private static final Pattern CURE_BEFORE=Pattern.compile("(能|可以|可|帮你|帮助|有效|快速|彻底|用来|专门)$"),
        CURE_AFTER=Pattern.compile("^治愈.{0,6}?(痛|病|症|炎|伤|失眠|脚气|疾|湿疹|过敏|感染)");
    private static final List<Pattern> PRICE=List.of(Pattern.compile("原价\\s*[¥￥]?\\s*\\d+"),Pattern.compile("[¥￥]\\s*\\d+"),Pattern.compile("\\d+(\\.\\d+)?\\s*(块钱|块|元)"),
        Pattern.compile("只要\\s*\\d+"),Pattern.compile("半价"),Pattern.compile("打\\s*[0-9一二三四五六七八九]\\s*折"),Pattern.compile("秒杀价|清仓价|史低价?|买一送一|拍一发二|拍1发2"));
    private static final List<String> TAILS=List.of("材质","功能","进口","原产","科技","效果","面料");
    private static final Pattern QUOTED=Pattern.compile("[“\"「]([^”\"」]+)[”\"」]"),EXAMPLE=Pattern.compile("如([^）)]+)[）)]");

    /** 商品分析 exaggeration_risks 里的说法（和前端 productRules 一样拆词） */
    static List<String> productWords(Object risks){
        Set<String> out=new LinkedHashSet<>();
        if(!(risks instanceof List<?> l)) return List.of();
        for(Object r:l){
            if(!(r instanceof Map<?,?> m)) continue;
            String point=Objects.toString(m.get("point"),"");List<String> words=new ArrayList<>();
            Matcher q=QUOTED.matcher(point);while(q.find()) words.addAll(Arrays.asList(q.group(1).split("[/／、]")));
            Matcher ex=EXAMPLE.matcher(point);if(ex.find()) words.addAll(Arrays.asList(ex.group(1).split("[、，,]")));
            for(String w:words){String t=w.trim();if(t.length()>=2&&t.length()<=12){out.add(t);for(String tail:TAILS) if(t.length()-tail.length()>=2&&t.endsWith(tail)) out.add(t.substring(0,t.length()-tail.length()));}}
        }
        return out.stream().sorted(Comparator.comparingInt(String::length).reversed()).toList();
    }
    static List<Hit> check(String text,boolean hasPrice,List<String> productWords){
        String t=Objects.toString(text,"");boolean[] used=new boolean[t.length()];List<Hit> out=new ArrayList<>();
        java.util.function.BiConsumer<int[],String> take=(span,cat)->{
            for(int i=span[0];i<span[0]+span[1];i++) if(used[i]) return;
            for(int i=span[0];i<span[0]+span[1];i++) used[i]=true;
            out.add(new Hit(span[0],t.substring(span[0],span[0]+span[1]),cat));
        };
        for(String w:productWords==null?List.<String>of():productWords){int at=t.indexOf(w);while(at>=0){take.accept(new int[]{at,w.length()},"prod");at=t.indexOf(w,at+w.length());}}
        if(!hasPrice) for(Pattern p:PRICE){Matcher m=p.matcher(t);while(m.find()) take.accept(new int[]{m.start(),m.end()-m.start()},"price");}
        for(String[] w:WORDS){
            int at=t.indexOf(w[0]);
            while(at>=0){Pattern skip=SKIP.get(w[0]);boolean mood=w[0].equals("治愈")&&!CURE_BEFORE.matcher(t.substring(Math.max(0,at-4),at)).find()&&!CURE_AFTER.matcher(t.substring(at)).find();if(!mood&&(skip==null||!skip.matcher(t.substring(at)).find())) take.accept(new int[]{at,w[0].length()},w[1]);at=t.indexOf(w[0],at+w[0].length());}
        }
        out.sort(Comparator.comparingInt(Hit::at));
        return out;
    }
    /** 算编造商品事实的命中：价格（没有价格资料时）和治病功效 */
    static boolean fabricated(Hit h){return h.cat().equals("price")||h.cat().equals("med");}
}
