package com.shangzhen.workbench.product;

import com.fasterxml.jackson.core.type.TypeReference;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

/** 商品库：SPU + SKU 两级实体、文件夹归属、完整度（仅展示）与素材视图。 */
@Service
public class ProductService {
    public record SkuInput(String skuCode,String name,String specLabel,Map<String,Object> facts) {}
    public record SpuInput(String name,String category,String brand,String shop,String coverAssetId,Map<String,Object> facts,List<SkuInput> skus) {}
    public record SpuUpdate(String name,String category,String brand,String shop,String coverAssetId,Map<String,Object> facts,Integer revision) {}
    public record SkuUpdate(String skuCode,String name,String specLabel,String coverAssetId,Map<String,Object> facts,Integer revision) {}

    private final JdbcTemplate db; private final DossierService dossiers; private final ObjectProvider<ProductUsage> usages;
    public ProductService(JdbcTemplate db,DossierService dossiers,ObjectProvider<ProductUsage> usages){this.db=db;this.dossiers=dossiers;this.usages=usages;}
    private static LocalDateTime now(){return LocalDateTime.now(java.time.Clock.systemUTC());}
    private static final TypeReference<LinkedHashMap<String,Object>> MAP=new TypeReference<>(){};

    // ---------- 行读取 ----------
    record Spu(String id,String clientId,String name,String category,String brand,String shop,String folderId,Map<String,Object> facts,String cover,String legacyGroup,int revision,LocalDateTime updatedAt) {}
    record Sku(String id,String clientId,String spuId,String code,String name,String spec,Map<String,Object> facts,String cover,int revision,LocalDateTime updatedAt) {}
    private Spu spuRow(java.sql.ResultSet r,int n) throws java.sql.SQLException {
        return new Spu(r.getString("id"),r.getString("client_id"),r.getString("name"),r.getString("category"),r.getString("brand"),r.getString("shop"),r.getString("series_folder_id"),
            Dimensions.read(r.getString("facts_json"),MAP),r.getString("cover_asset_id"),r.getString("legacy_group_id"),r.getInt("revision"),r.getTimestamp("updated_at").toLocalDateTime());
    }
    private Sku skuRow(java.sql.ResultSet r,int n) throws java.sql.SQLException {
        return new Sku(r.getString("id"),r.getString("client_id"),r.getString("spu_id"),r.getString("sku_code"),r.getString("name"),r.getString("spec_label"),
            Dimensions.read(r.getString("facts_json"),MAP),r.getString("cover_asset_id"),r.getInt("revision"),r.getTimestamp("updated_at").toLocalDateTime());
    }
    Spu spu(String client,String id){
        return db.query("SELECT * FROM spus WHERE id=? AND client_id=? AND deleted_at IS NULL",this::spuRow,id,client).stream().findFirst().orElseThrow(()->ApiException.notFound("SPU 不存在"));
    }
    Sku sku(String client,String id){
        return db.query("SELECT * FROM products WHERE id=? AND client_id=? AND deleted_at IS NULL",this::skuRow,id,client).stream().findFirst().orElseThrow(()->ApiException.notFound("商品不存在"));
    }
    List<Sku> skusOf(String spuId){return db.query("SELECT * FROM products WHERE spu_id=? AND deleted_at IS NULL ORDER BY created_at,id",this::skuRow,spuId);}
    /** 对外：SKU 摘要（创作引用、B5 使用）。 */
    public Map<String,Object> skuSummary(String client,String skuId){var k=sku(client,skuId);return skuSummary(k,spu(client,k.spuId()));}

    // ---------- 视图 ----------
    private static String url(String client,String asset){return asset==null?null:"/api/clients/"+client+"/assets/"+asset+"/file";}
    @SuppressWarnings("unchecked")
    private static List<String> strings(Object o){return o instanceof List<?> l?(List<String>)l:List.of();}
    private static boolean hasList(Map<String,Object> facts,String key){return !strings(facts.get(key)).isEmpty();}

    /** 完整度条目（仅展示，不阻断创作）。 */
    List<Map<String,Object>> completenessItems(Sku k,Spu p){
        var counts=assetCounts(p);
        boolean points=hasList(k.facts(),"sellingPoints")||hasList(p.facts(),"sellingPoints");
        boolean specs=k.facts().get("specs") instanceof List<?> l&&!l.isEmpty();
        boolean price=k.facts().get("price") instanceof Map<?,?> m&&m.get("list")!=null&&new BigDecimal(m.get("list").toString()).signum()>0;
        boolean dossier=dossiers.effectiveOfSku(k.id()).isPresent();
        var items=new ArrayList<Map<String,Object>>();
        items.add(item("cover","商品主图",k.cover()!=null||p.cover()!=null,"设置一张商品主图"));
        items.add(item("images","商品图片",(int)counts.get("image")>0,"上传至少一张商品图片"));
        items.add(item("sellingPoints","卖点",points,"补充商品卖点"));
        items.add(item("specs","规格参数",specs,"补充规格参数"));
        items.add(item("price","价格",price,"填写标价"));
        items.add(item("dossier","已审核解析档案",dossier,"完成解析并审核档案"));
        return items;
    }
    private static Map<String,Object> item(String key,String label,boolean done,String hint){
        var m=new LinkedHashMap<String,Object>();m.put("key",key);m.put("label",label);m.put("done",done);m.put("hint",hint);return m;
    }
    private static int percent(List<Map<String,Object>> items){
        long done=items.stream().filter(i->Boolean.TRUE.equals(i.get("done"))).count();return items.isEmpty()?0:(int)Math.round(done*100.0/items.size());
    }
    Map<String,Object> skuSummary(Sku k,Spu p){
        var m=new LinkedHashMap<String,Object>();
        m.put("id",k.id());m.put("spuId",k.spuId());m.put("spuName",p.name());m.put("skuCode",k.code());m.put("name",k.name());m.put("specLabel",k.spec());
        m.put("coverUrl",url(k.clientId(),k.cover()!=null?k.cover():p.cover()));
        m.put("completeness",percent(completenessItems(k,p)));m.put("dossierStatus",dossiers.status(DossierService.SKU,k.id()));
        m.put("effectiveDossier",dossiers.effectiveOfSku(k.id()).map(e->{var x=new LinkedHashMap<String,Object>();x.put("ownerType",e.ownerType());x.put("ownerId",e.ownerId());x.put("version",e.version());return (Object)x;}).orElse(null));
        m.put("updatedAt",Iso.time(k.updatedAt()));
        return m;
    }
    Map<String,Object> spuSummary(Spu p){
        var skus=skusOf(p.id());
        int avg=skus.isEmpty()?0:(int)Math.round(skus.stream().mapToInt(k->percent(completenessItems(k,p))).average().orElse(0));
        var m=new LinkedHashMap<String,Object>();
        m.put("id",p.id());m.put("name",p.name());m.put("category",p.category());m.put("brand",p.brand());m.put("shop",p.shop());m.put("seriesFolderId",p.folderId());
        m.put("coverUrl",url(p.clientId(),p.cover()));m.put("skuCount",skus.size());m.put("dossierStatus",dossiers.status(DossierService.SPU,p.id()));
        m.put("completeness",avg);m.put("updatedAt",Iso.time(p.updatedAt()));
        return m;
    }
    public Map<String,Object> spuDetail(String client,String id){
        var p=spu(client,id);var m=spuSummary(p);
        var facts=new LinkedHashMap<String,Object>();facts.put("sellingPoints",strings(p.facts().get("sellingPoints")));facts.put("bannedWords",strings(p.facts().get("bannedWords")));
        m.put("facts",facts);m.put("skus",skusOf(id).stream().map(k->skuSummary(k,p)).toList());m.put("revision",p.revision());
        return m;
    }
    public Map<String,Object> skuDetail(String client,String id){
        var k=sku(client,id);var p=spu(client,k.spuId());var m=skuSummary(k,p);
        var f=new LinkedHashMap<String,Object>();
        f.put("sellingPoints",strings(k.facts().get("sellingPoints")));f.put("specs",k.facts().get("specs") instanceof List<?> l?l:List.of());
        f.put("price",k.facts().get("price") instanceof Map<?,?> pr?pr:defaultPrice());f.put("bannedWords",strings(k.facts().get("bannedWords")));
        m.put("facts",f);
        var inh=new LinkedHashMap<String,Object>();inh.put("sellingPoints",strings(p.facts().get("sellingPoints")));inh.put("bannedWords",strings(p.facts().get("bannedWords")));
        m.put("inheritedFacts",inh);
        var items=completenessItems(k,p);m.put("completenessItems",items);m.put("assetCounts",assetCounts(p));m.put("revision",k.revision());
        return m;
    }
    private static Map<String,Object> defaultPrice(){var m=new LinkedHashMap<String,Object>();m.put("list","0.00");m.put("promo",null);return m;}

    // ---------- 素材（旧 group 素材；SKU 视图含继承自 SPU 的） ----------
    private List<Map<String,Object>> rawAssets(Spu p){
        var args=new ArrayList<Object>();var sql=new StringBuilder("SELECT id,name,kind,mime,size_bytes,created_at FROM assets WHERE client_id=? AND (");args.add(p.clientId());
        sql.append("1=0");
        if(p.cover()!=null){sql.append(" OR id=?");args.add(p.cover());}
        if(p.legacyGroup()!=null&&p.legacyGroup().matches("[A-Za-z0-9_-]+")){sql.append(" OR (kind='PRODUCT' AND metadata LIKE ?)");args.add("%\"productGroupId\":\""+p.legacyGroup()+"\"%");}
        sql.append(") ORDER BY created_at,id");
        return db.query(sql.toString(),(r,n)->{var m=new LinkedHashMap<String,Object>();m.put("id",r.getString(1));m.put("name",r.getString(2));m.put("kind",r.getString(3));m.put("mime",r.getString(4));
            m.put("sizeBytes",r.getLong(5));m.put("url",url(p.clientId(),r.getString(1)));m.put("createdAt",Iso.time(r.getTimestamp(6)));return (Map<String,Object>)m;},args.toArray());
    }
    private Map<String,Object> assetCounts(Spu p){
        int image=0,video=0;
        for(var a:rawAssets(p)){String mime=String.valueOf(a.get("mime"));if(mime.startsWith("image/"))image++;else if(mime.startsWith("video/"))video++;}
        var m=new LinkedHashMap<String,Object>();m.put("image",image);m.put("video",video);m.put("ref",0);return m;
    }
    public Map<String,Object> assets(String client,String type,String id,int page,int pageSize){
        Spu p=DossierService.SPU.equals(type)?spu(client,id):spu(client,sku(client,id).spuId());
        boolean inherited=DossierService.SKU.equals(type);
        String skuCover=inherited?sku(client,id).cover():null;
        var all=new ArrayList<Map<String,Object>>();
        for(var a:rawAssets(p)){var m=new LinkedHashMap<>(a);m.put("inherited",inherited&&!Objects.equals(a.get("id"),skuCover));all.add(m);}
        return paged(all,page,pageSize);
    }
    static Map<String,Object> paged(List<Map<String,Object>> all,int page,int pageSize){
        int ps=Math.max(1,Math.min(100,pageSize)),pg=Math.max(1,page);int from=Math.min(all.size(),(pg-1)*ps);
        var m=new LinkedHashMap<String,Object>();m.put("items",all.subList(from,Math.min(all.size(),from+ps)));m.put("total",all.size());m.put("page",pg);m.put("pageSize",ps);return m;
    }

    // ---------- 列表 ----------
    private Map<String,Object> pageResult(List<Map<String,Object>> items,int total,int page,int ps){
        var m=new LinkedHashMap<String,Object>();m.put("items",items);m.put("total",total);m.put("page",page);m.put("pageSize",ps);return m;
    }
    public Map<String,Object> listSpus(String client,String q,String folderId,String shop,String dossierStatus,int page,int pageSize){
        int ps=Math.max(1,Math.min(100,pageSize)),pg=Math.max(1,page);
        var where=new StringBuilder(" FROM spus s LEFT JOIN product_dossiers d ON d.owner_type='SPU' AND d.owner_id=s.id WHERE s.client_id=? AND s.deleted_at IS NULL");
        var args=new ArrayList<Object>(List.of(client));
        if(q!=null&&!q.isBlank()){where.append(" AND (LOWER(s.name) LIKE ? OR LOWER(s.brand) LIKE ? OR EXISTS(SELECT 1 FROM products k WHERE k.spu_id=s.id AND k.deleted_at IS NULL AND (LOWER(k.sku_code) LIKE ? OR LOWER(k.name) LIKE ?)))");
            String like="%"+q.trim().toLowerCase(Locale.ROOT)+"%";args.addAll(List.of(like,like,like,like));}
        if("none".equals(folderId)) where.append(" AND s.series_folder_id IS NULL");
        else if(folderId!=null&&!folderId.isBlank()){where.append(" AND s.series_folder_id=?");args.add(folderId);}
        if(shop!=null&&!shop.isBlank()){where.append(" AND s.shop=?");args.add(shop);}
        if(dossierStatus!=null&&!dossierStatus.isBlank()){where.append(" AND COALESCE(d.status,'NONE')=?");args.add(dossierStatus);}
        int total=db.queryForObject("SELECT COUNT(*)"+where,Integer.class,args.toArray());
        var pageArgs=new ArrayList<>(args);pageArgs.add(ps);pageArgs.add((pg-1)*ps);
        var rows=db.query("SELECT s.*"+where+" ORDER BY s.updated_at DESC, s.id LIMIT ? OFFSET ?",this::spuRow,pageArgs.toArray());
        return pageResult(rows.stream().map(this::spuSummary).toList(),total,pg,ps);
    }
    public Map<String,Object> listSkus(String client,String q,String spuId,String folderId,String shop,String dossierStatus,int page,int pageSize){
        int ps=Math.max(1,Math.min(100,pageSize)),pg=Math.max(1,page);
        var where=new StringBuilder(" FROM products k JOIN spus s ON s.id=k.spu_id LEFT JOIN product_dossiers d ON d.owner_type='SKU' AND d.owner_id=k.id WHERE k.client_id=? AND k.deleted_at IS NULL AND s.deleted_at IS NULL");
        var args=new ArrayList<Object>(List.of(client));
        if(q!=null&&!q.isBlank()){where.append(" AND (LOWER(k.name) LIKE ? OR LOWER(k.sku_code) LIKE ? OR LOWER(s.name) LIKE ?)");String like="%"+q.trim().toLowerCase(Locale.ROOT)+"%";args.addAll(List.of(like,like,like));}
        if(spuId!=null&&!spuId.isBlank()){where.append(" AND k.spu_id=?");args.add(spuId);}
        if("none".equals(folderId)) where.append(" AND s.series_folder_id IS NULL");
        else if(folderId!=null&&!folderId.isBlank()){where.append(" AND s.series_folder_id=?");args.add(folderId);}
        if(shop!=null&&!shop.isBlank()){where.append(" AND s.shop=?");args.add(shop);}
        if(dossierStatus!=null&&!dossierStatus.isBlank()){where.append(" AND COALESCE(d.status,'NONE')=?");args.add(dossierStatus);}
        int total=db.queryForObject("SELECT COUNT(*)"+where,Integer.class,args.toArray());
        var pageArgs=new ArrayList<>(args);pageArgs.add(ps);pageArgs.add((pg-1)*ps);
        var rows=db.query("SELECT k.*"+where+" ORDER BY k.updated_at DESC, k.id LIMIT ? OFFSET ?",this::skuRow,pageArgs.toArray());
        var cache=new HashMap<String,Spu>();
        return pageResult(rows.stream().map(k->skuSummary(k,cache.computeIfAbsent(k.spuId(),id->spu(client,id)))).toList(),total,pg,ps);
    }

    // ---------- 写入 ----------
    static String text(String v,int max,String label){
        String t=v==null?"":v.trim();if(t.length()>max) throw ApiException.validation(label+"过长");return t;
    }
    static List<String> stringList(Object o,String label){
        if(o==null) return List.of();
        if(!(o instanceof List<?> l)||l.size()>50) throw ApiException.validation(label+"格式不正确");
        var out=new ArrayList<String>();
        for(Object x:l){if(!(x instanceof String s)||s.length()>200) throw ApiException.validation(label+"条目不合法");if(!s.isBlank()) out.add(s.trim());}
        return out;
    }
    static Map<String,Object> spuFacts(Map<String,Object> raw){
        var m=new LinkedHashMap<String,Object>();var r=raw==null?Map.<String,Object>of():raw;
        m.put("sellingPoints",stringList(r.get("sellingPoints"),"卖点"));m.put("bannedWords",stringList(r.get("bannedWords"),"禁用词"));return m;
    }
    static Map<String,Object> skuFacts(Map<String,Object> raw){
        var r=raw==null?Map.<String,Object>of():raw;var m=new LinkedHashMap<String,Object>();
        m.put("sellingPoints",stringList(r.get("sellingPoints"),"卖点"));
        var specs=new ArrayList<Map<String,String>>();
        if(r.get("specs")!=null){
            if(!(r.get("specs") instanceof List<?> l)||l.size()>50) throw ApiException.validation("规格格式不正确");
            for(Object x:l){if(!(x instanceof Map<?,?> s)) throw ApiException.validation("规格格式不正确");
                specs.add(Map.of("name",text(String.valueOf(s.get("name")==null?"":s.get("name")),60,"规格名"),"value",text(String.valueOf(s.get("value")==null?"":s.get("value")),200,"规格值")));}
        }
        m.put("specs",specs);
        var price=new LinkedHashMap<String,Object>();price.put("list","0.00");price.put("promo",null);
        if(r.get("price") instanceof Map<?,?> p){
            try{
                if(p.get("list")!=null) price.put("list",Iso.money(new BigDecimal(p.get("list").toString())));
                if(p.get("promo")!=null&&!p.get("promo").toString().isBlank()) price.put("promo",Iso.money(new BigDecimal(p.get("promo").toString())));
            }catch(NumberFormatException e){throw ApiException.validation("价格格式不正确");}
        }
        m.put("price",price);m.put("bannedWords",stringList(r.get("bannedWords"),"禁用词"));return m;
    }
    private void requireAsset(String client,String id){
        if(id!=null&&!id.isBlank()&&db.queryForObject("SELECT COUNT(*) FROM assets WHERE id=? AND client_id=?",Integer.class,id,client)==0) throw ApiException.validation("主图素材不存在");
    }
    private void requireFolder(String client,String id){
        if(id!=null&&db.queryForObject("SELECT COUNT(*) FROM product_folders WHERE id=? AND client_id=?",Integer.class,id,client)==0) throw ApiException.notFound("文件夹不存在");
    }
    private String newCode(String client,String wanted){
        String code=wanted==null||wanted.isBlank()?null:text(wanted,100,"SKU 编码");
        if(code==null){do{code="SKU-"+UUID.randomUUID().toString().substring(0,8).toUpperCase(Locale.ROOT);}while(codeTaken(client,code,null));return code;}
        if(codeTaken(client,code,null)) throw ApiException.conflict("CONFLICT","SKU 编码已存在："+code);
        return code;
    }
    private boolean codeTaken(String client,String code,String except){
        return db.queryForObject("SELECT COUNT(*) FROM products WHERE client_id=? AND sku_code=? AND id<>?",Integer.class,client,code,except==null?"":except)>0;
    }
    private String insertSku(String client,String spuId,SkuInput in,String fallbackName){
        String id=Dimensions.id();var t=now();
        String name=in.name()==null||in.name().isBlank()?fallbackName:in.name();
        if(name==null||name.isBlank()) throw ApiException.validation("SKU 名称不能为空");
        db.update("INSERT INTO products(id,client_id,spu_id,sku_code,name,spec_label,facts_json,cover_asset_id,completeness,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,0,0,?,?)",
            id,client,spuId,newCode(client,in.skuCode()),text(name,150,"SKU 名称"),text(in.specLabel(),100,"规格"),Dimensions.write(skuFacts(in.facts())),null,t,t);
        return id;
    }
    /** 创建 SPU（含 SKU）；有主图时自动触发解析。 */
    @Transactional
    public Map<String,Object> createSpu(String client,SpuInput in){
        var d=createSpuNoAnalyze(client,in);
        if(in.coverAssetId()!=null&&!in.coverAssetId().isBlank()) dossiers.startAnalysis(client,DossierService.SPU,(String)d.get("id"));
        return spuDetail(client,(String)d.get("id"));
    }
    boolean hasCover(String client,String spuId){return spu(client,spuId).cover()!=null;}
    @Transactional
    public Map<String,Object> createSpuNoAnalyze(String client,SpuInput in){
        if(in.name()==null||in.name().isBlank()) throw ApiException.validation("名称不能为空");
        requireAsset(client,in.coverAssetId());
        String id=Dimensions.id();var t=now();
        db.update("INSERT INTO spus(id,client_id,name,category,brand,shop,series_folder_id,facts_json,cover_asset_id,legacy_group_id,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,0,?,?)",
            id,client,text(in.name(),150,"名称"),text(in.category(),60,"品类"),text(in.brand(),100,"品牌"),text(in.shop(),100,"店铺"),null,Dimensions.write(spuFacts(in.facts())),
            in.coverAssetId()==null||in.coverAssetId().isBlank()?null:in.coverAssetId(),null,t,t);
        var skus=in.skus()==null||in.skus().isEmpty()?List.of(new SkuInput(null,in.name(),"",null)):in.skus();
        if(skus.size()>200) throw ApiException.validation("一次最多创建 200 个 SKU");
        for(var k:skus) insertSku(client,id,k,in.name());
        return spuDetail(client,id);
    }
    @Transactional
    public Map<String,Object> updateSpu(String client,String id,SpuUpdate in){
        var p=spu(client,id);
        if(in.revision()==null) throw ApiException.validation("缺少 revision");
        if(in.coverAssetId()!=null) requireAsset(client,in.coverAssetId());
        String cover=in.coverAssetId()==null?p.cover():in.coverAssetId().isBlank()?null:in.coverAssetId();
        int n=db.update("UPDATE spus SET name=?,category=?,brand=?,shop=?,facts_json=?,cover_asset_id=?,revision=revision+1,updated_at=? WHERE id=? AND client_id=? AND revision=? AND deleted_at IS NULL",
            in.name()==null?p.name():text(in.name(),150,"名称"),in.category()==null?p.category():text(in.category(),60,"品类"),in.brand()==null?p.brand():text(in.brand(),100,"品牌"),in.shop()==null?p.shop():text(in.shop(),100,"店铺"),
            Dimensions.write(in.facts()==null?p.facts():spuFacts(in.facts())),cover,now(),id,client,in.revision());
        if(n==0) throw ApiException.conflict("REVISION_CONFLICT","数据已被其他操作修改，请刷新后重试");
        return spuDetail(client,id);
    }
    @Transactional
    public Map<String,Object> moveSpu(String client,String id,String folderId){
        spu(client,id);String f=folderId==null||folderId.isBlank()?null:folderId;requireFolder(client,f);
        db.update("UPDATE spus SET series_folder_id=?,updated_at=?,revision=revision+1 WHERE id=? AND client_id=?",f,now(),id,client);
        return spuSummary(spu(client,id));
    }
    private void requireUnused(String client,String skuId){
        for(var u:usages.orderedStream().toList()) if(u.skuInUse(client,skuId)) throw ApiException.conflict("PRODUCT_IN_USE","商品已被创作引用，不能删除");
    }
    @Transactional
    public void deleteSpu(String client,String id){
        spu(client,id);
        for(var k:skusOf(id)) requireUnused(client,k.id());
        var t=now();
        db.update("UPDATE products SET deleted_at=?,sku_code=SUBSTRING(sku_code,1,100)||'#'||id,updated_at=? WHERE spu_id=? AND deleted_at IS NULL",t,t,id);
        db.update("UPDATE spus SET deleted_at=?,updated_at=? WHERE id=? AND client_id=?",t,t,id,client);
    }
    @Transactional
    public Map<String,Object> createSku(String client,String spuId,SkuInput in){
        spu(client,spuId);
        return skuDetail(client,insertSku(client,spuId,in,null));
    }
    @Transactional
    public Map<String,Object> updateSku(String client,String id,SkuUpdate in){
        var k=sku(client,id);
        if(in.revision()==null) throw ApiException.validation("缺少 revision");
        if(in.coverAssetId()!=null) requireAsset(client,in.coverAssetId());
        String code=in.skuCode()==null||in.skuCode().equals(k.code())?k.code():text(in.skuCode(),100,"SKU 编码");
        if(!code.equals(k.code())&&codeTaken(client,code,id)) throw ApiException.conflict("CONFLICT","SKU 编码已存在："+code);
        String cover=in.coverAssetId()==null?k.cover():in.coverAssetId().isBlank()?null:in.coverAssetId();
        int n=db.update("UPDATE products SET sku_code=?,name=?,spec_label=?,facts_json=?,cover_asset_id=?,revision=revision+1,updated_at=? WHERE id=? AND client_id=? AND revision=? AND deleted_at IS NULL",
            code,in.name()==null?k.name():text(in.name(),150,"名称"),in.specLabel()==null?k.spec():text(in.specLabel(),100,"规格"),
            Dimensions.write(in.facts()==null?k.facts():skuFacts(in.facts())),cover,now(),id,client,in.revision());
        if(n==0) throw ApiException.conflict("REVISION_CONFLICT","数据已被其他操作修改，请刷新后重试");
        return skuDetail(client,id);
    }
    @Transactional
    public void deleteSku(String client,String id){
        var k=sku(client,id);
        if(skusOf(k.spuId()).size()<=1) throw ApiException.conflict("CONFLICT","SPU 至少保留一个 SKU");
        requireUnused(client,id);
        var t=now();
        db.update("UPDATE products SET deleted_at=?,sku_code=SUBSTRING(sku_code,1,100)||'#'||id,updated_at=? WHERE id=? AND client_id=?",t,t,id,client);
    }

    // ---------- 解析输入 ----------
    /** 档案所有者的解析输入：名称、事实与素材（封面 + 旧 group 图片）。 */
    public ProductAnalyzer.Input analysisInput(String client,String type,String id,String taskId,java.nio.file.Path storageRoot){
        Spu p;Map<String,Object> facts=new LinkedHashMap<>();String name;
        if(DossierService.SPU.equals(type)){p=spu(client,id);name=p.name();facts.putAll(p.facts());}
        else{var k=sku(client,id);p=spu(client,k.spuId());name=p.name()+" "+k.name();facts.putAll(p.facts());facts.putAll(k.facts());facts.put("spec",k.spec());}
        facts.put("category",p.category());facts.put("brand",p.brand());
        var images=new ArrayList<ProductAnalyzer.Image>();
        for(var a:rawAssets(p)){
            String mime=String.valueOf(a.get("mime"));if(!mime.startsWith("image/")||images.size()>=8) continue;
            String stored=db.queryForObject("SELECT storage_name FROM assets WHERE id=?",String.class,a.get("id"));
            var path=storageRoot.resolve(stored).normalize();
            if(path.startsWith(storageRoot)) images.add(new ProductAnalyzer.Image((String)a.get("id"),(String)a.get("name"),mime,path));
        }
        return new ProductAnalyzer.Input(client,taskId,type,id,name,facts,images);
    }
    /** 供导入服务：按名称查找或创建 SPU。 */
    Optional<String> findSpuByName(String client,String name){
        return db.queryForList("SELECT id FROM spus WHERE client_id=? AND name=? AND deleted_at IS NULL ORDER BY created_at",String.class,client,name).stream().findFirst();
    }
    Optional<String> findSkuByCode(String client,String code){
        return db.queryForList("SELECT id FROM products WHERE client_id=? AND sku_code=? AND deleted_at IS NULL",String.class,client,code).stream().findFirst();
    }
    /** 确保 SPU 有旧 group 标识（供导入的素材挂靠，同时兼容旧 /product-groups 读取）。 */
    String ensureGroup(String client,String spuId){
        var p=spu(client,spuId);
        if(p.legacyGroup()!=null) return p.legacyGroup();
        String g=Dimensions.id();db.update("UPDATE spus SET legacy_group_id=? WHERE id=? AND legacy_group_id IS NULL",g,spuId);return g;
    }
    void setCoverIfAbsent(String client,String spuId,String assetId){
        db.update("UPDATE spus SET cover_asset_id=?,updated_at=? WHERE id=? AND client_id=? AND cover_asset_id IS NULL",assetId,now(),spuId,client);
    }
}
