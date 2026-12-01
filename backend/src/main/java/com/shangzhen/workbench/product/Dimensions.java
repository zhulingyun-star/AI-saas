package com.shangzhen.workbench.product;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.common.ApiException;
import java.util.*;

/** 档案维度：默认键、规整与旧分析报告转换。dimension = {key,label,items:[{id,text,source,confidence,confirmed}]}。 */
final class Dimensions {
    private Dimensions(){}
    static final ObjectMapper JSON=new ObjectMapper();
    static final LinkedHashMap<String,String> DEFAULTS=new LinkedHashMap<>();
    static {
        DEFAULTS.put("sellingPoints","卖点");DEFAULTS.put("audience","目标人群");DEFAULTS.put("scenes","使用场景");
        DEFAULTS.put("specs","规格与外观");DEFAULTS.put("visuals","视觉特征");DEFAULTS.put("compliance","合规风险");DEFAULTS.put("usableAssets","可用素材");
    }
    static String label(String key){return DEFAULTS.getOrDefault(key,key);}
    static String id(){return UUID.randomUUID().toString();}

    static Map<String,Object> item(String text,String source,double confidence,boolean confirmed){
        var m=new LinkedHashMap<String,Object>();
        m.put("id",id());m.put("text",text);m.put("source",source);m.put("confidence",confidence);m.put("confirmed",confirmed);return m;
    }
    static Map<String,Object> dim(String key,List<Map<String,Object>> items){
        var m=new LinkedHashMap<String,Object>();m.put("key",key);m.put("label",label(key));m.put("items",items);return m;
    }
    /** 解析器输出 → 维度列表（AI 来源、未确认）；默认维度即使为空也输出，保证前端稳定。 */
    static List<Map<String,Object>> fromOutput(Map<String,List<ProductAnalyzer.Item>> out){
        var result=new ArrayList<Map<String,Object>>();var keys=new LinkedHashSet<>(DEFAULTS.keySet());keys.addAll(out.keySet());
        for(String k:keys){
            var items=new ArrayList<Map<String,Object>>();
            for(var it:out.getOrDefault(k,List.of())){
                String t=it.text()==null?"":it.text().trim();
                if(!t.isEmpty()) items.add(item(t.substring(0,Math.min(600,t.length())),"AI",Math.max(0,Math.min(1,it.confidence())),false));
            }
            result.add(dim(k,items));
        }
        return result;
    }
    static String write(Object v){try{return JSON.writeValueAsString(v);}catch(Exception e){throw new IllegalStateException(e);}}
    static <T> T read(String json,TypeReference<T> type){try{return JSON.readValue(json,type);}catch(Exception e){throw new IllegalStateException("档案数据损坏",e);}}
    static Map<String,Object> readMap(String json){return json==null||json.isBlank()?new LinkedHashMap<>():read(json,new TypeReference<LinkedHashMap<String,Object>>(){});}

    /** 读取已存 dimensions_json：数组为新格式；对象为旧 product_analyses 报告，转换为维度（条目来源 AI）。 */
    static List<Map<String,Object>> parse(String json,boolean confirmed){
        JsonNode n;try{n=JSON.readTree(json);}catch(Exception e){throw new IllegalStateException("档案数据损坏",e);}
        if(n.isArray()) return read(json,new TypeReference<List<Map<String,Object>>>(){});
        var out=new LinkedHashMap<String,List<Map<String,Object>>>();
        for(String k:DEFAULTS.keySet()) out.put(k,new ArrayList<>());
        legacy(out,"sellingPoints",n.path("provable_points"),confirmed,"claim");
        legacy(out,"sellingPoints",n.path("showcase_points"),confirmed,"part","what");
        legacy(out,"audience",n.path("fit_types"),confirmed,"type","why");
        scalar(out,"audience",n.path("audience"),confirmed);
        scalar(out,"scenes",n.path("usage"),confirmed);scalar(out,"scenes",n.path("styling"),confirmed);
        scalar(out,"specs",n.path("appearance"),confirmed);scalar(out,"specs",n.path("material"),confirmed);
        for(JsonNode c:n.path("colors")) scalar(out,"specs",c,confirmed);
        legacy(out,"visuals",n.path("image_views"),confirmed,"view");
        legacy(out,"compliance",n.path("exaggeration_risks"),confirmed,"point","why");
        for(JsonNode c:n.path("confirm")) scalar(out,"compliance",c,confirmed);
        var dims=new ArrayList<Map<String,Object>>();
        out.forEach((k,v)->dims.add(dim(k,v)));
        return dims;
    }
    private static void scalar(Map<String,List<Map<String,Object>>> out,String key,JsonNode v,boolean confirmed){
        String t=v.asText("").trim();if(!t.isEmpty()) out.get(key).add(item(t,"AI",0.6,confirmed));
    }
    private static void legacy(Map<String,List<Map<String,Object>>> out,String key,JsonNode rows,boolean confirmed,String... fields){
        for(JsonNode r:rows){
            var parts=new ArrayList<String>();
            for(String f:fields){String t=r.path(f).asText("").trim();if(!t.isEmpty()) parts.add(t);}
            if(!parts.isEmpty()) out.get(key).add(item(String.join("：",parts),"AI",0.6,confirmed));
        }
    }

    /** 校验并规整前端提交的维度；沿用旧条目 id，改过文字的 AI 条目转为 USER。 */
    @SuppressWarnings("unchecked")
    static List<Map<String,Object>> sanitize(Object raw,List<Map<String,Object>> previous){
        if(!(raw instanceof List<?> list)||list.size()>30) throw ApiException.validation("dimensions 格式不正确");
        var old=new HashMap<String,Map<String,Object>>();
        for(var d:previous) for(var i:(List<Map<String,Object>>)d.get("items")) old.put((String)i.get("id"),i);
        var result=new ArrayList<Map<String,Object>>();var seen=new HashSet<String>();
        for(Object o:list){
            if(!(o instanceof Map<?,?> d)||!(d.get("key") instanceof String key)||key.isBlank()||key.length()>40||!seen.add(key)) throw ApiException.validation("维度 key 缺失或重复");
            var items=new ArrayList<Map<String,Object>>();
            Object rawItems=d.get("items");
            if(rawItems!=null){
                if(!(rawItems instanceof List<?> li)||li.size()>60) throw ApiException.validation("维度条目过多");
                for(Object io:li){
                    if(!(io instanceof Map<?,?> i)||!(i.get("text") instanceof String text)||text.isBlank()||text.length()>600) throw ApiException.validation("条目文字需为 1-600 字");
                    String id=i.get("id") instanceof String s&&!s.isBlank()?s:id();
                    var prev=old.get(id);
                    String source=prev==null?"USER":(String)prev.get("source");
                    if(prev!=null&&!Objects.equals(prev.get("text"),text.trim())) source="USER";
                    double conf=prev!=null?((Number)prev.get("confidence")).doubleValue():1.0;
                    var m=new LinkedHashMap<String,Object>();
                    m.put("id",id);m.put("text",text.trim());m.put("source",source);m.put("confidence",conf);m.put("confirmed",Boolean.TRUE.equals(i.get("confirmed")));
                    items.add(m);
                }
            }
            var dm=dim(key,items);
            if(d.get("label") instanceof String l&&!l.isBlank()&&l.length()<=40) dm.put("label",l);
            result.add(dm);
        }
        return result;
    }
    @SuppressWarnings("unchecked")
    static boolean allConfirmed(List<Map<String,Object>> dims){
        for(var d:dims) for(var i:(List<Map<String,Object>>)d.get("items")) if(!Boolean.TRUE.equals(i.get("confirmed"))) return false;
        return true;
    }
    @SuppressWarnings("unchecked")
    static void confirmAll(List<Map<String,Object>> dims){
        for(var d:dims) for(var i:(List<Map<String,Object>>)d.get("items")) i.put("confirmed",true);
    }
}
