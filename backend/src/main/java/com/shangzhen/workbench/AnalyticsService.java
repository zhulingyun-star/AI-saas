package com.shangzhen.workbench;

import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import static com.shangzhen.workbench.ProjectFlowService.str;

/**
 * 投流看板（PRD F4 / F5 / F6 / F7 / F9）：按成片（素材）、商品、千川账户聚合 job_performance 里的真实数字。
 * 聚合都在 SQL 里做（按 client_id + 日期走索引）。只算有消耗或成交金额的记录（千川报表或手填了这两项的），只有曝光点击的记录不进看板。
 * 净成交 ROI = Σ净成交金额 ÷ Σ消耗、净结算率 = Σ净成交金额 ÷ Σ成交金额、整体 ROI = Σ成交金额 ÷ Σ消耗（都只用两项都有的记录）；
 * 1 小时退款率取记录的平均；比例都是百分数。没有数据就是 null，不估算、不预测。
 * 日期筛选：记录整段都落在 [start, end] 里才算（手填的一段日期不拆）。数据天数 = 有数据的不同开始日期数。
 */
@Service
public class AnalyticsService {
    static final int PAGE=50,EXPORT_MAX=20000;
    private final Store s;private final VideoLibraryService library;private final AccountService accounts;
    public AnalyticsService(Store s,VideoLibraryService library,AccountService accounts){this.s=s;this.library=library;this.accounts=accounts;}

    public record Filter(LocalDate start,LocalDate end,String accountId,String product,String creator,String job) {
        static Filter of(String start,String end,String accountId,String product,String creator,String job){
            return new Filter(day(start,"开始日期"),day(end,"结束日期"),blank(accountId),blank(product),blank(creator),blank(job));
        }
        private static String blank(String v){String t=str(v).trim();return t.isEmpty()?null:t;}
        private static LocalDate day(String v,String label){
            String t=str(v).trim();if(t.isEmpty()) return null;
            try{return LocalDate.parse(t);}catch(DateTimeParseException e){throw Store.bad(label+"要写成 2026-11-15 这样");}
        }
        Map<String,Object> view(){
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("start",start==null?null:start.toString());m.put("end",end==null?null:end.toString());
            m.put("accountId",accountId);m.put("product",product);m.put("creator",creator);m.put("job",job);
            return m;
        }
    }
    private record Where(String sql,List<Object> args) {}
    private static Where where(String client,Filter f){
        StringBuilder w=new StringBuilder(" WHERE p.client_id=? AND (p.cost IS NOT NULL OR p.gmv IS NOT NULL)");List<Object> a=new ArrayList<>(List.of(client));
        if(f.start()!=null){w.append(" AND p.date_from>=?");a.add(f.start());}
        if(f.end()!=null){w.append(" AND p.date_to<=?");a.add(f.end());}
        if(f.accountId()!=null){w.append(" AND p.account_id=?");a.add(f.accountId());}
        if(f.product()!=null){w.append(" AND n.product_anchor=?");a.add(f.product());}
        if(f.creator()!=null){w.append(" AND n.creator_user=?");a.add(f.creator());}
        if(f.job()!=null){w.append(" AND p.job_id=?");a.add(f.job());}
        return new Where(w.toString(),a);
    }
    /** 同一组聚合列（按成片、按商品、按账户、汇总共用） */
    static final String MEASURES="SUM(p.cost) cost,SUM(p.gmv) gmv,SUM(p.orders) orders,SUM(p.net_gmv) net_gmv,SUM(p.net_orders) net_orders,SUM(p.coupon) coupon,"
        +"SUM(CASE WHEN p.net_gmv IS NOT NULL THEN p.cost END) nr_cost,SUM(CASE WHEN p.cost IS NOT NULL THEN p.net_gmv END) nr_gmv,"
        +"SUM(CASE WHEN p.net_gmv IS NOT NULL THEN p.gmv END) st_gmv,SUM(CASE WHEN p.gmv IS NOT NULL THEN p.net_gmv END) st_net,"
        +"SUM(CASE WHEN p.gmv IS NOT NULL THEN p.cost END) ov_cost,SUM(CASE WHEN p.cost IS NOT NULL THEN p.gmv END) ov_gmv,"
        +"AVG(p.refund_rate_1h) refund_rate,COUNT(DISTINCT p.date_from) days,MIN(p.date_from) first_day,MAX(p.date_to) last_day";
    /** MEASURES 加上千川 25 维（要配 FROM_ALL，用到 V21 的 job_performance_ext） */
    static final String MEASURES_ALL=MEASURES+","
        // 千川 25 维（V21 job_performance_ext 补齐播放、互动、加购、转化）
        +"SUM(p.impressions) imps,SUM(p.clicks) clicks,AVG(p.finish_rate) finish,SUM(p.refund_gmv) refund_gmv,"
        +"SUM(e.plays) plays,SUM(e.likes) likes,SUM(e.comments) comments,SUM(e.shares) shares,SUM(e.follows) follows,SUM(e.carts) carts,SUM(e.conversions) conversions,"
        // 1 小时退款率按成交金额加权（汇总卡用；各行仍给记录平均）
        +"SUM(CASE WHEN p.refund_rate_1h IS NOT NULL AND p.gmv IS NOT NULL THEN p.refund_rate_1h*p.gmv END)/NULLIF(SUM(CASE WHEN p.refund_rate_1h IS NOT NULL THEN p.gmv END),0) w_refund,"
        +"MAX(p.material_name) material_name";
    static final String RATIOS="a.nr_gmv/NULLIF(a.nr_cost,0) net_roi,a.st_net*100/NULLIF(a.st_gmv,0) settle,a.ov_gmv/NULLIF(a.ov_cost,0) overall_roi";
    static final String FROM=" FROM job_performance p LEFT JOIN job_names n ON n.job_id=p.job_id";
    static final String FROM_ALL=FROM+" LEFT JOIN job_performance_ext e ON e.perf_id=p.id";
    /** 能排序的列（接口参数 → SQL 列名） */
    static final Map<String,String> SORTS=Map.ofEntries(Map.entry("netRoi","net_roi"),Map.entry("netGmv","net_gmv"),Map.entry("netOrders","net_orders"),Map.entry("netSettleRate","settle"),
        Map.entry("refundRate1h","refund_rate"),Map.entry("overallRoi","overall_roi"),Map.entry("totalGmv","gmv"),Map.entry("totalCost","cost"),Map.entry("dataDays","days"),
        Map.entry("standardName","sname"),Map.entry("lastDay","last_day"));

    private static Double d(Object v){return v==null?null:((Number)v).doubleValue();}
    private static Double r(Object v,int scale){return VideoLibraryService.round(d(v),scale);}
    private static Long l(Object v){return v==null?null:((Number)v).longValue();}
    private static String day(Object v){return v==null?null:v instanceof java.sql.Date x?x.toLocalDate().toString():v.toString().substring(0,10);}
    /** 一行聚合结果 → 接口字段 */
    static Map<String,Object> measures(Map<String,Object> row){
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("netRoi",r(row.get("net_roi"),2));m.put("netGmv",r(row.get("net_gmv"),2));m.put("netOrders",l(row.get("net_orders")));
        m.put("netSettleRate",r(row.get("settle"),2));m.put("refundRate1h",r(row.get("refund_rate"),2));
        m.put("overallRoi",r(row.get("overall_roi"),2));m.put("totalGmv",r(row.get("gmv"),2));m.put("totalCost",r(row.get("cost"),2));m.put("totalOrders",l(row.get("orders")));
        m.put("coupon",r(row.get("coupon"),2));
        m.put("dataDays",l(row.get("days")));m.put("from",day(row.get("first_day")));m.put("to",day(row.get("last_day")));
        for(String[] k:new String[][]{{"impressions","imps"},{"clicks","clicks"},{"plays","plays"},{"likes","likes"},{"comments","comments"},{"shares","shares"},
                {"follows","follows"},{"carts","carts"},{"conversions","conversions"}}) m.put(k[0],l(row.get(k[1])));
        m.put("finishRate",r(row.get("finish"),2));m.put("refundGmv",r(row.get("refund_gmv"),2));m.put("weightedRefundRate1h",r(row.get("w_refund"),2));
        m.put("materialName",row.get("material_name")==null?null:row.get("material_name").toString());
        return m;
    }
    private static Map<String,Object> lower(Map<String,Object> row){Map<String,Object> m=new HashMap<>();row.forEach((k,v)->m.put(k.toLowerCase(Locale.ROOT),v));return m;}

    /** 成片的展示信息（命名、封面、商品、创作者），来自资产库列表 */
    private Map<String,Map<String,Object>> meta(String client,Collection<String> jobIds){
        Map<String,Map<String,Object>> out=new HashMap<>();
        Set<String> ids=new HashSet<>();for(String id:jobIds) if(id!=null) ids.add(id);
        if(ids.isEmpty()) return out;
        for(Map<String,Object> v:(List<Map<String,Object>>)library.library(client,ids).get("videos")) out.put(v.get("id").toString(),v);
        return out;
    }
    private static Map<String,Object> material(String jobId,Map<String,Object> v){
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("jobId",jobId);
        if(v==null){m.put("standardName",null);m.put("title","成片不在了");return m;}
        Map<?,?> product=(Map<?,?>)v.get("product");Map<?,?> naming=(Map<?,?>)v.get("naming");
        m.put("standardName",v.get("standardName"));
        m.put("title",v.get("projectName")+" · 第 "+v.get("no")+" 版");
        m.put("productId",product==null?null:product.get("anchorId"));m.put("productName",product==null?"商品不在了":product.get("name"));
        m.put("coverId",product==null?null:product.get("coverId"));
        m.put("creator",naming==null?null:naming.get("creator"));
        m.put("ratio",v.get("ratio"));m.put("duration",v.get("duration"));
        return m;
    }

    // ---------- 素材维度 ----------
    public Map<String,Object> materials(String client,Filter f,String sort,String order,int page,int size){
        String col=SORTS.getOrDefault(str(sort),"net_gmv");
        String dir="asc".equalsIgnoreCase(str(order))?"ASC":"DESC";
        int pageSize=Math.max(1,Math.min(size<=0?PAGE:size,500));int p=Math.max(1,page);
        Where w=where(client,f);
        String agg="SELECT p.job_id,MAX(n.standard_name) sname,"+MEASURES_ALL+FROM_ALL+w.sql()+" GROUP BY p.job_id";
        Long total=s.db.queryForObject("SELECT COUNT(*) FROM ("+agg+") t",Long.class,w.args().toArray());
        List<Object> args=new ArrayList<>(w.args());args.add(pageSize);args.add((p-1)*pageSize);
        List<Map<String,Object>> rows=s.db.queryForList("SELECT a.*,"+RATIOS+" FROM ("+agg+") a ORDER BY "+col+" "+dir+" NULLS LAST,a.job_id LIMIT ? OFFSET ?",args.toArray());
        // 只给这一页的素材、SKU 概览和筛选下拉要用到的成片配名字和商品
        List<Map<String,Object>> skuRows=skuRows(client,f);Map<String,String> productSamples=productSamples(client);
        List<String> need=new ArrayList<>();
        rows.forEach(r->need.add(str(lower(r).get("job_id"))));skuRows.forEach(r->need.add(str(lower(r).get("sample"))));need.addAll(productSamples.values());
        Map<String,Map<String,Object>> meta=meta(client,need);
        List<Map<String,Object>> items=new ArrayList<>();
        for(Map<String,Object> raw:rows){Map<String,Object> x=lower(raw);String jid=x.get("job_id").toString();Map<String,Object> m=material(jid,meta.get(jid));m.putAll(measures(x));m.put("phase",phase(client,jid,f));m.put("spu",m.get("productId")==null?null:s.db.query("SELECT sku FROM assets WHERE client_id=? AND id=?",(rs,n)->rs.getString(1),client,m.get("productId")).stream().findFirst().orElse(null));m.put("launchedAt",day(s.db.queryForObject("SELECT MIN(date_from) FROM job_performance WHERE client_id=? AND job_id=?",Object.class,client,jid)));items.add(m);}
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("summary",summary(client,f));
        // 环比：筛选了起止日期时，再算紧挨着的上一段同样长的日期
        if(f.start()!=null&&f.end()!=null){
            long len=java.time.temporal.ChronoUnit.DAYS.between(f.start(),f.end())+1;
            out.put("previous",summary(client,new Filter(f.start().minusDays(len),f.start().minusDays(1),f.accountId(),f.product(),f.creator(),f.job())));
        }
        out.put("items",items);out.put("total",total==null?0:total);out.put("page",p);out.put("pageSize",pageSize);
        out.put("sort",SORTS.entrySet().stream().filter(e->e.getValue().equals(col)).map(Map.Entry::getKey).findFirst().orElse("netGmv"));out.put("order",dir.toLowerCase(Locale.ROOT));
        out.put("filter",f.view());out.put("options",options(client,productSamples,meta));
        out.put("trend",trend(client,f));out.put("skus",skus(skuRows,meta));
        return out;
    }
    /**
     * 看板的净成交 ROI 趋势：截至筛选范围内最后一天有数据的日期，往前 7 天，每天一个点。
     * 只用按天的记录（date_from = date_to）；手填的一段日期不拆，不进趋势。没数据的天是 null，不补、不估。
     */
    public List<Map<String,Object>> trend(String client,Filter f){
        Where w=where(client,f);
        Object lastRaw=s.db.queryForObject("SELECT MAX(p.date_from)"+FROM_ALL+w.sql()+" AND p.date_from=p.date_to",Object.class,w.args().toArray());
        if(lastRaw==null) return List.of();
        LocalDate last=LocalDate.parse(day(lastRaw));
        Map<String,Map<String,Object>> days=new HashMap<>();
        List<Object> args=new ArrayList<>(w.args());args.add(last.minusDays(6));args.add(last);
        for(Map<String,Object> r:s.db.queryForList("SELECT a.*,"+RATIOS+" FROM (SELECT p.date_from d,"+MEASURES_ALL+FROM_ALL+w.sql()+" AND p.date_from=p.date_to AND p.date_from BETWEEN ? AND ? GROUP BY p.date_from) a",args.toArray())){
            Map<String,Object> y=lower(r);days.put(day(y.get("d")),y);
        }
        List<Map<String,Object>> out=new ArrayList<>();
        for(int i=6;i>=0;i--){
            String dd=last.minusDays(i).toString();Map<String,Object> y=days.get(dd);
            Map<String,Object> m=new LinkedHashMap<>();m.put("date",dd);
            m.put("netRoi",y==null?null:r(y.get("net_roi"),2));m.put("cost",y==null?null:r(y.get("cost"),2));m.put("netGmv",y==null?null:r(y.get("net_gmv"),2));
            out.add(m);
        }
        return out;
    }
    /** SKU 投流概览：按商品合计本系统成片的消耗、净成交金额、净成交 ROI（只算本系统做的素材），按净成交金额取前 4 个 */
    private List<Map<String,Object>> skuRows(String client,Filter f){
        Where w=where(client,new Filter(f.start(),f.end(),f.accountId(),null,f.creator(),null));
        return s.db.queryForList("SELECT a.*,"+RATIOS+" FROM (SELECT n.product_anchor,COUNT(DISTINCT p.job_id) materials,MAX(p.job_id) sample,"+MEASURES_ALL+FROM_ALL+w.sql()
            +" AND n.product_anchor IS NOT NULL GROUP BY n.product_anchor) a ORDER BY net_gmv DESC NULLS LAST LIMIT 4",w.args().toArray());
    }
    /** 商品建档里的规格行数（SKU 卡副标题「N 个规格」）；没建档是 0 */
    private int specCount(String anchor){
        List<String> meta=s.db.queryForList("SELECT metadata FROM assets WHERE id=?",String.class,anchor);
        if(meta.isEmpty()) return 0;
        String group=str(s.read(meta.get(0),new com.fasterxml.jackson.core.type.TypeReference<Map<String,Object>>(){}).get("productGroupId"));
        List<String> spec=s.db.queryForList("SELECT p.spec_json FROM product_profiles p JOIN assets a ON a.client_id=p.client_id WHERE a.id=? AND p.group_id=?",String.class,anchor,group);
        if(spec.isEmpty()) return 0;
        Object rows=s.read(spec.get(0),new com.fasterxml.jackson.core.type.TypeReference<Map<String,Object>>(){}).get("skus");
        return rows instanceof List<?> l?l.size():0;
    }
    private List<Map<String,Object>> skus(List<Map<String,Object>> rows,Map<String,Map<String,Object>> meta){
        List<Map<String,Object>> out=new ArrayList<>();
        for(Map<String,Object> raw:rows){
            Map<String,Object> x=lower(raw);Map<String,Object> v=meta.get(str(x.get("sample")));
            Map<?,?> product=v==null?null:(Map<?,?>)v.get("product");
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("productId",x.get("product_anchor"));m.put("productName",product==null?"商品不在了":product.get("name"));
            m.put("coverId",product==null?null:product.get("coverId"));m.put("materialCount",l(x.get("materials")));
            m.put("totalCost",r(x.get("cost"),2));m.put("netGmv",r(x.get("net_gmv"),2));m.put("netRoi",r(x.get("net_roi"),2));
            m.put("specCount",specCount(str(x.get("product_anchor"))));
            // SKU 卡副标题「SPU-xxx」：商品锚点素材上的货号
            List<String> sku=s.db.queryForList("SELECT sku FROM assets WHERE id=?",String.class,str(x.get("product_anchor")));
            m.put("sku",sku.isEmpty()?"":Objects.toString(sku.get(0),""));
            out.add(m);
        }
        return out;
    }
    /** 汇总卡：总消耗、净成交金额、净成交订单、平均净 ROI（= Σ净成交 ÷ Σ消耗）、平均 1 小时退款率、素材数 */
    public Map<String,Object> summary(String client,Filter f){
        Where w=where(client,f);
        Map<String,Object> x=lower(s.db.queryForMap("SELECT a.*,"+RATIOS+" FROM (SELECT COUNT(DISTINCT p.job_id) materials,"+MEASURES_ALL+FROM_ALL+w.sql()+") a",w.args().toArray()));
        Map<String,Object> m=new LinkedHashMap<>();
        m.put("totalCost",r(x.get("cost"),2));m.put("netGmv",r(x.get("net_gmv"),2));m.put("netOrders",l(x.get("net_orders")));
        m.put("avgNetRoi",r(x.get("net_roi"),2));m.put("avgRefundRate1h",r(x.get("refund_rate"),2));m.put("materialCount",l(x.get("materials")));
        m.put("totalGmv",r(x.get("gmv"),2));m.put("overallRoi",r(x.get("overall_roi"),2));m.put("netSettleRate",r(x.get("settle"),2));
        m.put("from",day(x.get("first_day")));m.put("to",day(x.get("last_day")));
        m.put("weightedRefundRate1h",r(x.get("w_refund"),1)); // 看板卡片显示一位小数，先按一位四舍五入
        return m;
    }
    /**
     * 素材所处阶段（看板「状态」列）：每天「这条素材的净成交 ROI ÷ 同一天全部素材的净成交 ROI」，
     * 最近 3 天的均值比之前 3 天高 5% 以上「起量中」、低 5% 以上「衰退预警」、其余「稳定」（和大盘一起涨跌不算）；不到 4 天数据就是 null。
     */
    private String phase(String client,String job,Filter f){
        Where mine=where(client,new Filter(f.start(),f.end(),null,null,null,job));
        Where all=where(client,new Filter(f.start(),f.end(),f.accountId(),f.product(),f.creator(),null));
        Map<String,Double> market=new HashMap<>();
        s.db.query("SELECT p.date_from,SUM(p.net_gmv)/NULLIF(SUM(p.cost),0)"+FROM_ALL+all.sql()+" AND p.date_from=p.date_to GROUP BY p.date_from",
            rs->{double v=rs.getDouble(2);if(!rs.wasNull()) market.put(rs.getString(1),v);},all.args().toArray());
        List<Double> ratio=new ArrayList<>();
        s.db.query("SELECT p.date_from,SUM(p.net_gmv)/NULLIF(SUM(p.cost),0)"+FROM_ALL+mine.sql()+" AND p.date_from=p.date_to GROUP BY p.date_from ORDER BY p.date_from DESC LIMIT 6",
            rs->{double v=rs.getDouble(2);Double m=market.get(rs.getString(1));if(!rs.wasNull()&&m!=null&&m>0) ratio.add(v/m);},mine.args().toArray());
        if(ratio.size()<4) return null;
        int k=Math.min(3,ratio.size()-3);
        double recent=ratio.subList(0,3).stream().mapToDouble(Double::doubleValue).average().orElse(0);
        double before=ratio.subList(3,3+k).stream().mapToDouble(Double::doubleValue).average().orElse(0);
        if(before<=0) return null;
        double change=(recent-before)/before;
        return change>0.05?"起量中":change<-0.05?"衰退预警":"稳定";
    }
    /** 筛选下拉：账户、商品、创作者（只列出有数据的商品和创作者） */
    /** 有数据的商品，每个取一条成片（用来拿商品名） */
    private Map<String,String> productSamples(String client){
        Map<String,String> out=new LinkedHashMap<>();
        s.db.query("SELECT n.product_anchor,MIN(p.job_id)"+FROM_ALL+" WHERE p.client_id=? AND (p.cost IS NOT NULL OR p.gmv IS NOT NULL) AND n.product_anchor IS NOT NULL GROUP BY n.product_anchor ORDER BY n.product_anchor",rs->{out.put(rs.getString(1),rs.getString(2));},client);
        return out;
    }
    private Map<String,Object> options(String client,Map<String,String> productSamples,Map<String,Map<String,Object>> meta){
        Map<String,Object> o=new LinkedHashMap<>();
        o.put("accounts",accounts.list(client).stream().map(a->Map.of("id",a.id(),"name",a.name(),"advertiserId",a.advertiserId())).toList());
        Map<String,String> products=new LinkedHashMap<>(),creators=new LinkedHashMap<>();
        productSamples.forEach((a,job)->{Map<String,Object> v=meta.get(job);if(v!=null&&v.get("product") instanceof Map<?,?> pm) products.put(a,str(pm.get("name")));});
        s.db.query("SELECT DISTINCT n.creator_user,n.creator_name"+FROM_ALL+" WHERE p.client_id=? AND (p.cost IS NOT NULL OR p.gmv IS NOT NULL) AND n.creator_user IS NOT NULL ORDER BY n.creator_user",rs->{
            creators.putIfAbsent(rs.getString(1),str(rs.getString(2)));
        },client);
        o.put("products",products.entrySet().stream().map(e->Map.of("id",e.getKey(),"name",e.getValue())).toList());
        o.put("creators",creators.entrySet().stream().map(e->Map.of("id",e.getKey(),"name",e.getValue().isEmpty()?e.getKey():e.getValue())).toList());
        return o;
    }

    // ---------- 商品维度：只给素材数和素材合计净成交（商品整体 ROI 混了不是本系统做的素材，不展示） ----------
    public Map<String,Object> products(String client,Filter f){
        Where w=where(client,new Filter(f.start(),f.end(),f.accountId(),null,f.creator(),null));
        List<Map<String,Object>> rows=s.db.queryForList("SELECT n.product_anchor,COUNT(DISTINCT p.job_id) materials,SUM(p.net_gmv) net_gmv,MAX(p.job_id) sample"+FROM_ALL+w.sql()+" GROUP BY n.product_anchor ORDER BY net_gmv DESC NULLS LAST",w.args().toArray());
        Map<String,Map<String,Object>> meta=meta(client,rows.stream().map(r->str(lower(r).get("sample"))).toList());
        List<Map<String,Object>> items=new ArrayList<>();
        for(Map<String,Object> raw:rows){
            Map<String,Object> x=lower(raw);Map<String,Object> v=meta.get(str(x.get("sample")));
            Map<?,?> product=v==null?null:(Map<?,?>)v.get("product");
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("productId",x.get("product_anchor"));m.put("productName",x.get("product_anchor")==null||product==null?"商品不在了":product.get("name"));
            m.put("coverId",product==null?null:product.get("coverId"));
            m.put("materialCount",l(x.get("materials")));m.put("netGmv",r(x.get("net_gmv"),2));
            items.add(m);
        }
        return Map.of("items",items,"filter",f.view());
    }

    // ---------- 账户维度 ----------
    public Map<String,Object> accounts(String client,Filter f){
        StringBuilder on=new StringBuilder(" AND (p.cost IS NOT NULL OR p.gmv IS NOT NULL)");List<Object> args=new ArrayList<>();
        if(f.start()!=null){on.append(" AND p.date_from>=?");args.add(f.start());}
        if(f.end()!=null){on.append(" AND p.date_to<=?");args.add(f.end());}
        args.add(client);
        List<Map<String,Object>> rows=s.db.queryForList("SELECT a.*,"+RATIOS+" FROM (SELECT q.id,COUNT(DISTINCT p.job_id) materials,"+MEASURES_ALL
            +" FROM qianchuan_accounts q LEFT JOIN job_performance p ON p.account_id=q.id"+on+" LEFT JOIN job_performance_ext e ON e.perf_id=p.id"+" WHERE q.client_id=? AND q.status<>'DELETED' GROUP BY q.id) a",args.toArray());
        Map<String,Map<String,Object>> byId=new HashMap<>();for(Map<String,Object> r:rows){Map<String,Object> x=lower(r);byId.put(x.get("id").toString(),x);}
        String clientName=s.db.queryForObject("SELECT name FROM clients WHERE id=?",String.class,client);
        List<Map<String,Object>> items=new ArrayList<>();
        for(AccountService.Account a:accounts.list(client)){
            Map<String,Object> x=byId.getOrDefault(a.id(),Map.of());
            Map<String,Object> m=AccountService.view(a,clientName,0);m.remove("records");
            m.put("materialCount",l(x.getOrDefault("materials",0L)));m.putAll(measures(x));
            items.add(m);
        }
        items.sort(Comparator.comparing((Map<String,Object> m)->m.get("netGmv")==null?Double.NEGATIVE_INFINITY:(Double)m.get("netGmv")).reversed());
        return Map.of("items",items,"filter",f.view());
    }

    // ---------- 单条成片（资产库详情的「投放表现」） ----------
    public Map<String,Object> jobStats(String client,String jobId){
        s.job(client,jobId);
        Filter f=new Filter(null,null,null,null,null,jobId);Where w=where(client,f);
        Map<String,Object> sum=summary(client,f);
        boolean has=sum.get("materialCount")!=null&&((Long)sum.get("materialCount"))>0;
        Map<String,Object> out=new LinkedHashMap<>();
        out.put("hasData",has);
        if(!has) return out;
        Map<String,Object> x=lower(s.db.queryForMap("SELECT a.*,"+RATIOS+" FROM (SELECT "+MEASURES_ALL+FROM_ALL+w.sql()+") a",w.args().toArray()));
        out.put("summary",measures(x));
        // 最近 7 天（截至最后一天有数据的日期）每天的净成交 ROI；只用按天的记录，没数据的天是 null
        LocalDate last=LocalDate.parse(measures(x).get("to").toString());
        Map<String,Map<String,Object>> days=new HashMap<>();
        List<Object> args=new ArrayList<>(w.args());args.add(last.minusDays(6));args.add(last);
        for(Map<String,Object> r:s.db.queryForList("SELECT a.*,"+RATIOS+" FROM (SELECT p.date_from d,"+MEASURES_ALL+FROM_ALL+w.sql()+" AND p.date_from=p.date_to AND p.date_from BETWEEN ? AND ? GROUP BY p.date_from) a",args.toArray())){
            Map<String,Object> y=lower(r);days.put(day(y.get("d")),y);
        }
        List<Map<String,Object>> trend=new ArrayList<>();
        for(int i=6;i>=0;i--){
            String dd=last.minusDays(i).toString();Map<String,Object> y=days.get(dd);
            Map<String,Object> m=new LinkedHashMap<>();m.put("date",dd);
            m.put("netRoi",y==null?null:r(y.get("net_roi"),2));m.put("cost",y==null?null:r(y.get("cost"),2));m.put("netGmv",y==null?null:r(y.get("net_gmv"),2));
            trend.add(m);
        }
        out.put("trend",trend);out.put("through",last.toString());
        return out;
    }
    /** 每条成片的累计（不看筛选），给投放建议用 */
    List<Map<String,Object>> perJob(String client){
        Where w=where(client,new Filter(null,null,null,null,null,null));
        List<Map<String,Object>> out=new ArrayList<>();
        for(Map<String,Object> r:s.db.queryForList("SELECT a.*,"+RATIOS+" FROM (SELECT p.job_id,"+MEASURES_ALL+FROM_ALL+w.sql()+" GROUP BY p.job_id) a",w.args().toArray())){
            Map<String,Object> x=lower(r);Map<String,Object> m=measures(x);m.put("jobId",x.get("job_id"));out.add(m);
        }
        return out;
    }

    // ---------- 导出 CSV（UTF-8 带 BOM，Excel 直接打开不乱码） ----------
    static String csv(List<String> head,List<List<Object>> rows){
        StringBuilder b=new StringBuilder("﻿");
        b.append(String.join(",",head.stream().map(AnalyticsService::cell).toList())).append("\r\n");
        for(List<Object> r:rows) b.append(String.join(",",r.stream().map(AnalyticsService::cell).toList())).append("\r\n");
        return b.toString();
    }
    /** 一格：数字原样；文字加引号；以 = + - @ 开头的文字前面加 '，免得 Excel 当成公式 */
    static String cell(Object v){
        if(v==null) return "";
        if(v instanceof Number n){
            if(n instanceof Double x) return BigDecimal.valueOf(x).stripTrailingZeros().toPlainString();
            return n.toString();
        }
        String t=v.toString();
        if(!t.isEmpty()&&"=+-@\t\r".indexOf(t.charAt(0))>=0) t="'"+t;
        return "\""+t.replace("\"","\"\"")+"\"";
    }
    public String exportMaterials(String client,Filter f,String sort,String order){
        Map<String,Object> all=materials(client,f,sort,order,1,EXPORT_MAX);
        List<List<Object>> rows=new ArrayList<>();
        for(Map<String,Object> m:(List<Map<String,Object>>)all.get("items")) rows.add(Arrays.asList(m.get("standardName")==null?"未规范化":m.get("standardName"),m.get("title"),m.get("productName"),m.get("creator"),
            m.get("netRoi"),m.get("netGmv"),m.get("netOrders"),m.get("netSettleRate"),m.get("refundRate1h"),m.get("overallRoi"),m.get("totalGmv"),m.get("totalCost"),m.get("dataDays")));
        return csv(List.of("素材命名","成片","商品","创作者","净成交ROI","净成交金额（元）","净成交订单数","净结算率（%）","1小时退款率（%）","整体支付ROI","整体成交金额（元）","整体消耗（元）","数据天数"),rows);
    }
    public String exportProducts(String client,Filter f){
        List<List<Object>> rows=new ArrayList<>();
        for(Map<String,Object> m:(List<Map<String,Object>>)products(client,f).get("items")) rows.add(Arrays.asList(m.get("productName"),m.get("materialCount"),m.get("netGmv")));
        return csv(List.of("商品","关联素材数","素材合计净成交金额（元）"),rows);
    }
    public String exportAccounts(String client,Filter f){
        List<List<Object>> rows=new ArrayList<>();
        for(Map<String,Object> m:(List<Map<String,Object>>)accounts(client,f).get("items")) rows.add(Arrays.asList(m.get("name"),m.get("advertiserId"),m.get("clientName"),m.get("materialCount"),m.get("totalCost"),m.get("netGmv"),m.get("netRoi"),m.get("refundRate1h")));
        return csv(List.of("账户","广告主ID","客户","素材数","总消耗（元）","净成交金额（元）","净成交ROI","1小时退款率（%）"),rows);
    }
}
