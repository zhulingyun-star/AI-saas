package com.shangzhen.workbench.asset;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/** 资产库核心：成片/生产资料分区、筛选、分组计数、上传、更新、收藏、批量、删除。同时实现对外 Facade。 */
@Service
public class AssetService implements AssetFacade {
    static final Set<String> TABS=Set.of("PLATFORM","UPLOAD","FAVORITE");
    static final Set<String> SECTIONS=Set.of("OUTPUT","MATERIAL");
    static final List<String> CATEGORIES=List.of("GENERAL","MODEL","OUTFIT","SCENE","TEMPLATE","VOICE");
    static final Map<String,String> CATEGORY_LABELS=Map.of("GENERAL","全部素材","MODEL","模特库","OUTFIT","穿搭库","SCENE","场景库","TEMPLATE","套版模板","VOICE","声音");
    static final Map<String,String> MODE_LABELS=Map.of("REMAKE","爆款复刻","QUICK","简易模式","PRO","专业模式");
    static final Map<String,String> MIMES=Map.of("image/jpeg","jpg","image/png","png","image/webp","webp","video/mp4","mp4","video/webm","webm","video/quicktime","mov","audio/mpeg","mp3","audio/wav","wav","audio/x-wav","wav","audio/ogg","ogg");
    static final Set<String> LEGACY_KINDS=Set.of("PRODUCT","REFERENCE","MODEL","GARMENT","VOICE","OTHER");
    static final Map<String,String> CATEGORY_KIND=Map.of("GENERAL","OTHER","MODEL","MODEL","OUTFIT","GARMENT","SCENE","OTHER","TEMPLATE","OTHER","VOICE","VOICE");
    static final Set<String> SORTS=Set.of("createdAt","name","deliveredAt","sizeBytes");

    private static final String BASE="SELECT a.id,a.client_id,a.name,a.kind,a.sku,a.mime,a.size_bytes,a.storage_name,a.metadata,a.created_at,"
        +"COALESCE(m.library,CASE WHEN a.kind='VIDEO' THEN 'PLATFORM' ELSE 'UPLOAD' END) AS lib,"
        +"COALESCE(m.section,CASE WHEN a.kind='VIDEO' THEN 'OUTPUT' ELSE 'MATERIAL' END) AS sec,"
        +"COALESCE(m.category,CASE a.kind WHEN 'MODEL' THEN 'MODEL' WHEN 'GARMENT' THEN 'OUTFIT' WHEN 'VOICE' THEN 'VOICE' ELSE 'GENERAL' END) AS cat,"
        +"COALESCE(m.favorite,FALSE) AS favorite,m.spu_id,m.spu_name,m.sku_id,m.sku_name,m.sku_code,m.folder_id,m.shop,m.project_id,m.project_name,m.creation_id,m.creation_mode,m.creator,"
        +"COALESCE(m.delivered_at,CASE WHEN a.kind='VIDEO' THEN a.created_at END) AS delivered_at,"
        +"COALESCE(m.export_status,'NOT_EXPORTED') AS export_status,m.exported_at,COALESCE(m.export_count,0) AS export_count,m.tags_json,COALESCE(m.revision,0) AS revision,"
        +"CASE WHEN a.mime LIKE 'image/%' THEN 'IMAGE' WHEN a.mime LIKE 'video/%' THEN 'VIDEO' WHEN a.mime LIKE 'audio/%' THEN 'AUDIO' ELSE 'DOC' END AS type "
        +"FROM assets a LEFT JOIN asset_library_meta m ON m.asset_id=a.id";

    record Row(String id,String clientId,String name,String kind,String sku,String mime,long sizeBytes,String storageName,String metadata,LocalDateTime createdAt,
        String lib,String sec,String cat,boolean favorite,String spuId,String spuName,String skuId,String skuName,String skuCode,String folderId,String shop,
        String projectId,String projectName,String creationId,String creationMode,String creator,LocalDateTime deliveredAt,String exportStatus,LocalDateTime exportedAt,
        int exportCount,String tagsJson,int revision,String type) {}
    private static LocalDateTime ts(ResultSet r,String c) throws SQLException {var t=r.getTimestamp(c);return t==null?null:t.toLocalDateTime();}
    static final org.springframework.jdbc.core.RowMapper<Row> ROW=(r,n)->new Row(r.getString("id"),r.getString("client_id"),r.getString("name"),r.getString("kind"),r.getString("sku"),r.getString("mime"),r.getLong("size_bytes"),r.getString("storage_name"),r.getString("metadata"),ts(r,"created_at"),
        r.getString("lib"),r.getString("sec"),r.getString("cat"),r.getBoolean("favorite"),r.getString("spu_id"),r.getString("spu_name"),r.getString("sku_id"),r.getString("sku_name"),r.getString("sku_code"),r.getString("folder_id"),r.getString("shop"),
        r.getString("project_id"),r.getString("project_name"),r.getString("creation_id"),r.getString("creation_mode"),r.getString("creator"),ts(r,"delivered_at"),r.getString("export_status"),ts(r,"exported_at"),
        r.getInt("export_count"),r.getString("tags_json"),r.getInt("revision"),r.getString("type"));

    private final JdbcTemplate db; private final ObjectMapper json; private final AssetLinkResolver links; private final List<AssetUsageChecker> checkers; final Path root;
    public AssetService(JdbcTemplate db,ObjectMapper json,AssetLinkResolver links,List<AssetUsageChecker> checkers,@Value("${app.storage}") String root) throws IOException {
        this.db=db;this.json=json;this.links=links;this.checkers=checkers;this.root=Path.of(root).toAbsolutePath().normalize();Files.createDirectories(this.root);
    }

    // ---------- 视图 ----------
    private Map<String,List<String>> tags(Row r){
        Map<String,List<String>> t=new LinkedHashMap<>();t.put("system",new ArrayList<>());t.put("custom",new ArrayList<>());
        if(r.tagsJson()!=null){try{var p=json.readValue(r.tagsJson(),new TypeReference<Map<String,List<String>>>(){});if(p.get("system")!=null)t.get("system").addAll(p.get("system"));if(p.get("custom")!=null)t.get("custom").addAll(p.get("custom"));}catch(Exception ignored){}}
        if("REFERENCE".equals(r.kind())&&r.type().equals("VIDEO")&&!t.get("system").contains("reference")) t.get("system").add("reference");
        return t;
    }
    private Map<String,Object> meta(Row r){try{return json.readValue(r.metadata()==null?"{}":r.metadata(),new TypeReference<Map<String,Object>>(){});}catch(Exception e){return Map.of();}}
    Map<String,Object> view(Row r){
        String base="/api/clients/"+r.clientId()+"/assets/"+r.id()+"/file";
        Map<String,Object> md=meta(r);
        var m=new LinkedHashMap<String,Object>();
        m.put("id",r.id());m.put("name",r.name());m.put("type",r.type());m.put("library",r.lib());m.put("section",r.sec());
        m.put("category","MATERIAL".equals(r.sec())?r.cat():null);
        m.put("mime",r.mime());m.put("sizeBytes",r.sizeBytes());m.put("width",md.get("width"));m.put("height",md.get("height"));m.put("durationSec",md.get("durationSec"));
        m.put("url",base);m.put("thumbUrl","IMAGE".equals(r.type())?base:null);
        m.put("spu",r.spuId()==null?null:named(r.spuId(),r.spuName()));
        if(r.skuId()==null) m.put("sku",null); else {var s=new LinkedHashMap<String,Object>();s.put("id",r.skuId());s.put("name",r.skuName());s.put("skuCode",r.skuCode());m.put("sku",s);}
        m.put("project",r.projectId()==null?null:named(r.projectId(),r.projectName()));
        m.put("creationMode",r.creationMode());m.put("shop",r.shop());m.put("favorite",r.favorite());m.put("tags",tags(r));m.put("creator",r.creator());
        m.put("createdAt",Iso.time(r.createdAt()));m.put("deliveredAt",Iso.time(r.deliveredAt()));
        var ex=new LinkedHashMap<String,Object>();ex.put("status",r.exportStatus());ex.put("exportedAt",Iso.time(r.exportedAt()));ex.put("count",r.exportCount());m.put("export",ex);
        var src=new LinkedHashMap<String,Object>();src.put("creationId",r.creationId());m.put("source",src);
        m.put("folderId",r.folderId());m.put("revision",r.revision());
        return m;
    }
    private static Map<String,Object> named(String id,String name){var m=new LinkedHashMap<String,Object>();m.put("id",id);m.put("name",name);return m;}

    // ---------- 查询 ----------
    public record Query(String tab,String section,String category,String folderId,String spuId,String skuId,String projectId,String creationMode,String type,String q,String shop,
        String createdFrom,String createdTo,String deliveredFrom,String deliveredTo,String exportStatus,String sort,int page,int pageSize) {}

    private static void filter(String client,Query f,StringBuilder sql,List<Object> args){
        sql.append(" WHERE client_id=?");args.add(client);
        if(f.tab()!=null&&!f.tab().isBlank()){
            if(!TABS.contains(f.tab())) throw ApiException.validation("tab 取值无效");
            if(f.tab().equals("FAVORITE")) sql.append(" AND favorite=TRUE"); else {sql.append(" AND lib=?");args.add(f.tab());}
        }
        if(f.section()!=null&&!f.section().isBlank()){if(!SECTIONS.contains(f.section())) throw ApiException.validation("section 取值无效");sql.append(" AND sec=?");args.add(f.section());}
        if(f.category()!=null&&!f.category().isBlank()){
            if(!CATEGORIES.contains(f.category())) throw ApiException.validation("category 取值无效");
            if(!f.category().equals("GENERAL")){sql.append(" AND sec='MATERIAL' AND cat=?");args.add(f.category());} // GENERAL = 全部素材，不加限制
        }
        if(f.folderId()!=null&&!f.folderId().isBlank()){if(f.folderId().equals("none")) sql.append(" AND folder_id IS NULL"); else {sql.append(" AND folder_id=?");args.add(f.folderId());}}
        eq(sql,args,"spu_id",f.spuId());eq(sql,args,"sku_id",f.skuId());eq(sql,args,"project_id",f.projectId());eq(sql,args,"creation_mode",f.creationMode());eq(sql,args,"type",f.type());eq(sql,args,"shop",f.shop());
        if(f.exportStatus()!=null&&!f.exportStatus().isBlank()){if(!Set.of("NOT_EXPORTED","EXPORTED").contains(f.exportStatus())) throw ApiException.validation("exportStatus 取值无效");sql.append(" AND export_status=?");args.add(f.exportStatus());}
        if(f.q()!=null&&!f.q().isBlank()){sql.append(" AND LOWER(name) LIKE ?");args.add("%"+f.q().trim().toLowerCase(Locale.ROOT)+"%");}
        range(sql,args,"created_at",f.createdFrom(),f.createdTo());range(sql,args,"delivered_at",f.deliveredFrom(),f.deliveredTo());
    }
    private static void eq(StringBuilder sql,List<Object> args,String col,String v){if(v!=null&&!v.isBlank()){sql.append(" AND ").append(col).append("=?");args.add(v);}}
    private static void range(StringBuilder sql,List<Object> args,String col,String from,String to){
        if(from!=null&&!from.isBlank()){sql.append(" AND ").append(col).append(">=?");args.add(parse(from,false));}
        if(to!=null&&!to.isBlank()){boolean date=to.length()==10;sql.append(" AND ").append(col).append(date?"<?":"<=?");args.add(parse(to,date));}
    }
    private static LocalDateTime parse(String s,boolean nextDay){
        try{
            if(s.length()==10){LocalDate d=LocalDate.parse(s);return (nextDay?d.plusDays(1):d).atStartOfDay();}
            return LocalDateTime.parse(s.endsWith("Z")?s.substring(0,s.length()-1):s);
        }catch(Exception e){throw ApiException.validation("时间格式无效："+s);}
    }
    private static String order(String sort){
        String field="createdAt",dir="DESC";
        if(sort!=null&&!sort.isBlank()){String[] p=sort.split(":");field=p[0];if(p.length>1)dir=p[1].equalsIgnoreCase("asc")?"ASC":"DESC";if(!SORTS.contains(field)) throw ApiException.validation("sort 取值无效");}
        String col=switch(field){case "name"->"name";case "deliveredAt"->"delivered_at";case "sizeBytes"->"size_bytes";default->"created_at";};
        return " ORDER BY "+col+" "+dir+", id";
    }

    public Map<String,Object> list(String client,Query f){
        var where=new StringBuilder();var args=new ArrayList<Object>();filter(client,f,where,args);
        int page=Math.max(1,f.page()),size=Math.max(1,Math.min(100,f.pageSize()<=0?24:f.pageSize()));
        long total=db.queryForObject("SELECT COUNT(*) FROM ("+BASE+") x"+where,Long.class,args.toArray());
        var a2=new ArrayList<>(args);a2.add(size);a2.add((page-1)*size);
        List<Map<String,Object>> items=db.query("SELECT * FROM ("+BASE+") x"+where+order(f.sort())+" LIMIT ? OFFSET ?",ROW,a2.toArray()).stream().map(this::view).toList();
        var out=new LinkedHashMap<String,Object>();out.put("items",items);out.put("total",total);out.put("page",page);out.put("pageSize",size);return out;
    }
    public Map<String,Object> detail(String client,String id,Query f){
        Row r=row(client,id);var v=new LinkedHashMap<>(view(r));
        var where=new StringBuilder();var args=new ArrayList<Object>();filter(client,f,where,args);
        List<String> ids=db.queryForList("SELECT id FROM ("+BASE+") x"+where+order(f.sort())+" LIMIT 5000",String.class,args.toArray());
        int i=ids.indexOf(id);v.put("prevId",i>0?ids.get(i-1):null);v.put("nextId",i>=0&&i<ids.size()-1?ids.get(i+1):null);return v;
    }
    Row row(String client,String id){
        return db.query("SELECT * FROM ("+BASE+") x WHERE client_id=? AND id=?",ROW,client,id).stream().findFirst().orElseThrow(()->ApiException.notFound("素材不存在"));
    }
    public Map<String,Object> view(String client,String id){return view(row(client,id));}

    public List<Map<String,Object>> groups(String client,String section,String by){
        String sec=section==null||section.isBlank()?"OUTPUT":section;
        if(!SECTIONS.contains(sec)) throw ApiException.validation("section 取值无效");
        var out=new ArrayList<Map<String,Object>>();
        if("MATERIAL".equals(sec)){
            Map<String,Long> counts=new HashMap<>();long total=0;
            for(var e:db.queryForList("SELECT cat,COUNT(*) AS n FROM ("+BASE+") x WHERE client_id=? AND sec='MATERIAL' GROUP BY cat",client)){long n=((Number)e.get("n")).longValue();counts.put((String)e.get("cat"),n);total+=n;}
            for(String c:CATEGORIES) out.add(group(c,CATEGORY_LABELS.get(c),c.equals("GENERAL")?total:counts.getOrDefault(c,0L)));
            return out;
        }
        String key,label;
        switch(by==null||by.isBlank()?"product":by){
            case "product"->{key="spu_id";label="spu_name";}
            case "project"->{key="project_id";label="project_name";}
            case "mode"->{key="creation_mode";label="creation_mode";}
            default->throw ApiException.validation("by 取值无效");
        }
        out.add(group("ALL","全部成片",db.queryForObject("SELECT COUNT(*) FROM ("+BASE+") x WHERE client_id=? AND sec='OUTPUT'",Long.class,client)));
        for(var e:db.queryForList("SELECT "+key+" AS k,MAX("+label+") AS l,COUNT(*) AS n FROM ("+BASE+") x WHERE client_id=? AND sec='OUTPUT' GROUP BY "+key+" ORDER BY n DESC",client)){
            String k=(String)e.get("k");String l=(String)e.get("l");long n=((Number)e.get("n")).longValue();
            if(k==null) out.add(group("none",key.equals("creation_mode")?"其他":key.equals("spu_id")?"未关联商品":"未归属项目",n));
            else out.add(group(k,key.equals("creation_mode")?MODE_LABELS.getOrDefault(k,k):(l==null||l.isBlank()?k:l),n));
        }
        return out;
    }
    private static Map<String,Object> group(String key,String label,long count){var m=new LinkedHashMap<String,Object>();m.put("key",key);m.put("label",label);m.put("count",count);return m;}

    public Map<String,Object> counts(String client){
        var m=new LinkedHashMap<String,Object>();
        for(String t:List.of("PLATFORM","UPLOAD")) m.put(t,db.queryForObject("SELECT COUNT(*) FROM ("+BASE+") x WHERE client_id=? AND lib=?",Integer.class,client,t));
        m.put("FAVORITE",db.queryForObject("SELECT COUNT(*) FROM ("+BASE+") x WHERE client_id=? AND favorite=TRUE",Integer.class,client));
        m.put("SPU",db.queryForObject("SELECT COUNT(DISTINCT spu_id) FROM asset_library_meta WHERE client_id=? AND spu_id IS NOT NULL",Integer.class,client));
        return m;
    }

    // ---------- 写入 ----------
    private void ensureMeta(Row r,String user){
        if(db.queryForObject("SELECT COUNT(*) FROM asset_library_meta WHERE asset_id=?",Integer.class,r.id())>0) return;
        var now=Store.now();
        db.update("INSERT INTO asset_library_meta(asset_id,client_id,library,section,category,favorite,export_status,export_count,revision,created_at,updated_at,creator) VALUES(?,?,?,?,?,FALSE,'NOT_EXPORTED',0,0,?,?,?)",
            r.id(),r.clientId(),r.lib(),r.sec(),"MATERIAL".equals(r.sec())?r.cat():null,now,now,user);
    }
    private void audit(String client,String user,String action,String detail){
        db.update("INSERT INTO audit_events VALUES(?,?,?,?,?,?)",Store.id(),client,user,action,detail.substring(0,Math.min(500,detail.length())),Store.now());
    }
    static String cleanName(String raw){
        String name=Objects.toString(raw,"未命名素材").replace('\\','/');name=name.substring(name.lastIndexOf('/')+1);
        if(name.isBlank()) name="未命名素材";return name.length()>255?name.substring(name.length()-255):name;
    }

    @Transactional(rollbackFor=Exception.class)
    public List<Map<String,Object>> upload(String client,String user,List<MultipartFile> files,String section,String category,String spuId,String skuId,String folderId,String tags) throws IOException {
        if(files==null||files.isEmpty()) throw ApiException.validation("请选择要上传的文件");
        if(files.size()>20) throw ApiException.validation("一次最多上传 20 个文件");
        String sec=section==null||section.isBlank()?"MATERIAL":section;
        if(!sec.equals("MATERIAL")) throw ApiException.validation("只能上传到生产资料分区");
        String cat=category==null||category.isBlank()?"GENERAL":category;
        if(!CATEGORIES.contains(cat)) throw ApiException.validation("category 取值无效");
        if(!blank(folderId)&&db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=? AND id=?",Integer.class,client,folderId)==0) throw ApiException.validation("文件夹不存在");
        for(MultipartFile f:files){
            if(f.isEmpty()) throw ApiException.validation("文件为空");
            if(!MIMES.containsKey(Objects.toString(f.getContentType(),""))) throw ApiException.validation("支持 JPG、PNG、WebP、MP4、MOV、WebM、MP3、WAV 和 OGG");
        }
        var spu=blank(spuId)?null:links.spu(client,spuId).orElseThrow(()->ApiException.validation("商品不存在"));
        var sku=blank(skuId)?null:links.sku(client,skuId).orElseThrow(()->ApiException.validation("SKU 不存在"));
        List<String> custom=splitTags(tags);
        var created=new ArrayList<String>();var written=new ArrayList<Path>();
        try{
            for(MultipartFile f:files){
                String id=Store.id(),mime=f.getContentType(),stored=id+"."+MIMES.get(mime),name=cleanName(f.getOriginalFilename());
                Path p=root.resolve(stored);f.transferTo(p);written.add(p);
                var now=Store.now();
                db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,client,name,CATEGORY_KIND.get(cat),sku==null||sku.skuCode()==null?"":sku.skuCode(),"",mime,f.getSize(),stored,"{}",now);
                db.update("INSERT INTO asset_library_meta(asset_id,client_id,library,section,category,favorite,spu_id,spu_name,sku_id,sku_name,sku_code,folder_id,creator,export_status,export_count,tags_json,revision,created_at,updated_at) VALUES(?,?,?,?,?,FALSE,?,?,?,?,?,?,?,'NOT_EXPORTED',0,?,0,?,?)",
                    id,client,"UPLOAD","MATERIAL",cat,spu==null?null:spu.id(),spu==null?null:spu.name(),sku==null?null:sku.id(),sku==null?null:sku.name(),sku==null?null:sku.skuCode(),blank(folderId)?null:folderId,user,tagsJson(List.of(),custom),now,now);
                created.add(id);audit(client,user,"上传素材",name);
            }
        }catch(IOException|RuntimeException e){for(Path p:written) Files.deleteIfExists(p);throw e;}
        return created.stream().map(i->view(client,i)).toList();
    }
    private static boolean blank(String s){return s==null||s.isBlank();}
    private static List<String> splitTags(String t){
        if(blank(t)) return List.of();
        return Arrays.stream(t.split("[,，]")).map(String::trim).filter(x->!x.isEmpty()).map(x->x.length()>30?x.substring(0,30):x).distinct().limit(20).toList();
    }
    private String tagsJson(List<String> system,List<String> custom){
        try{return json.writeValueAsString(Map.of("system",system,"custom",custom));}catch(Exception e){throw new IllegalStateException(e);}
    }
    private List<String> list(Object o){
        if(o==null) return List.of();
        if(o instanceof String s) return splitTags(s);
        if(o instanceof Collection<?> c) return c.stream().map(String::valueOf).map(String::trim).filter(x->!x.isEmpty()).map(x->x.length()>30?x.substring(0,30):x).distinct().limit(20).toList();
        throw ApiException.validation("tags 格式无效");
    }
    private Map<String,List<String>> storedTags(Row r){
        var t=tags(r);List<String> sys=new ArrayList<>(t.get("system"));sys.remove("reference");
        return Map.of("system",sys,"custom",t.get("custom"));
    }

    /** 契约 PUT：未出现的字段不修改；revision 必须与当前一致。 */
    @Transactional(rollbackFor=Exception.class)
    public Map<String,Object> update(String client,String user,String id,Map<String,Object> body){
        Row r=row(client,id);
        Object rev=body.get("revision");
        if(!(rev instanceof Number n)) throw ApiException.validation("revision 必填");
        if(n.intValue()!=r.revision()) throw ApiException.conflict("REVISION_CONFLICT","素材已被其他操作修改，请刷新后重试");
        ensureMeta(r,user);
        var sets=new ArrayList<String>();var args=new ArrayList<Object>();
        if(body.containsKey("name")){String name=cleanName(Objects.toString(body.get("name"),""));db.update("UPDATE assets SET name=? WHERE client_id=? AND id=?",name,client,id);}
        if(body.containsKey("spuId")){String v=(String)body.get("spuId");
            if(blank(v)){sets.add("spu_id=NULL,spu_name=NULL");} else {var s=links.spu(client,v).orElseThrow(()->ApiException.validation("商品不存在"));sets.add("spu_id=?,spu_name=?");args.add(s.id());args.add(s.name());}}
        if(body.containsKey("skuId")){String v=(String)body.get("skuId");
            if(blank(v)){sets.add("sku_id=NULL,sku_name=NULL,sku_code=NULL");} else {var s=links.sku(client,v).orElseThrow(()->ApiException.validation("SKU 不存在"));sets.add("sku_id=?,sku_name=?,sku_code=?");args.add(s.id());args.add(s.name());args.add(s.skuCode());}}
        if(body.containsKey("category")){
            String c=Objects.toString(body.get("category"),"");
            if(!r.sec().equals("MATERIAL")||!CATEGORIES.contains(c)) throw ApiException.validation("只有生产资料可以设置有效分类");
            sets.add("category=?");args.add(c);
        }
        if(body.containsKey("folderId")){String v=(String)body.get("folderId");
            if(blank(v)) sets.add("folder_id=NULL"); else {if(db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=? AND id=?",Integer.class,client,v)==0) throw ApiException.validation("文件夹不存在");sets.add("folder_id=?");args.add(v);}}
        if(body.containsKey("shop")){String v=(String)body.get("shop");if(v!=null&&v.length()>100) throw ApiException.validation("店铺名过长");sets.add("shop=?");args.add(blank(v)?null:v.trim());}
        if(body.containsKey("tags")){
            Object t=body.get("tags");
            List<String> custom=t instanceof Map<?,?> mm?list(mm.get("custom")):list(t);
            sets.add("tags_json=?");args.add(tagsJson(storedTags(r).get("system"),custom));
        }
        sets.add("revision=revision+1");sets.add("updated_at=?");args.add(Store.now());args.add(id);
        db.update("UPDATE asset_library_meta SET "+String.join(",",sets)+" WHERE asset_id=?",args.toArray());
        audit(client,user,"编辑素材",r.name());
        return view(client,id);
    }

    @Transactional(rollbackFor=Exception.class)
    public Map<String,Object> favorite(String client,String user,String id,boolean favorite){
        Row r=row(client,id);ensureMeta(r,user);
        db.update("UPDATE asset_library_meta SET favorite=?,revision=revision+1,updated_at=? WHERE asset_id=?",favorite,Store.now(),id);
        return view(client,id);
    }

    public Map<String,Object> batch(String client,String user,List<String> ids,String action,Map<String,Object> params){
        if(ids==null||ids.isEmpty()||ids.size()>200) throw ApiException.validation("ids 数量需为 1–200");
        if(action==null||!Set.of("tag","move","favorite","unfavorite","delete").contains(action)) throw ApiException.validation("action 取值无效");
        Map<String,Object> p=params==null?Map.of():params;
        if(action.equals("move")){String f=(String)p.get("folderId");if(!blank(f)&&db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=? AND id=?",Integer.class,client,f)==0) throw ApiException.validation("文件夹不存在");}
        if(action.equals("tag")&&list(p.get("tags")).isEmpty()) throw ApiException.validation("请提供 tags");
        int ok=0;var failed=new ArrayList<Map<String,Object>>();
        for(String id:new LinkedHashSet<>(ids)){
            try{
                Row r=row(client,id);
                switch(action){
                    case "favorite"->favorite(client,user,id,true);
                    case "unfavorite"->favorite(client,user,id,false);
                    case "move"->update(client,user,id,Map.of("folderId",Objects.toString(p.get("folderId"),""),"revision",r.revision()));
                    case "tag"->{var cus=new LinkedHashSet<>(storedTags(r).get("custom"));cus.addAll(list(p.get("tags")));
                        update(client,user,id,Map.of("tags",new ArrayList<>(cus),"revision",r.revision()));}
                    default->delete(client,user,id);
                }
                ok++;
            }catch(ApiException e){failed.add(Map.of("id",id,"code",e.code()));}
        }
        var out=new LinkedHashMap<String,Object>();out.put("succeeded",ok);out.put("failed",failed);return out;
    }

    public void delete(String client,String user,String id){
        Row r=row(client,id);
        if(inUse(client,id)) throw ApiException.conflict("ASSET_IN_USE","素材已被创作或项目引用，不能删除");
        try{
            new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.datasource.DataSourceTransactionManager(Objects.requireNonNull(db.getDataSource()))).executeWithoutResult(s->{
                db.update("DELETE FROM asset_library_meta WHERE asset_id=?",id);
                db.update("DELETE FROM asset_exports WHERE client_id=? AND asset_id=?",client,id);
                db.update("DELETE FROM assets WHERE client_id=? AND id=?",client,id);
            });
        }catch(DataIntegrityViolationException e){throw ApiException.conflict("ASSET_IN_USE","素材已被其他数据引用，不能删除");}
        try{Files.deleteIfExists(resolve(r.storageName()));}catch(IOException ignored){}
        audit(client,user,"删除素材",r.name());
    }

    // ---------- 文件与 Facade ----------
    Path resolve(String name){
        if(name==null||name.isBlank()) throw ApiException.validation("文件尚未生成");
        Path p=root.resolve(name).normalize();if(!p.startsWith(root)) throw ApiException.validation("无效文件路径");return p;
    }
    public Optional<AssetFile> find(String client,String id){
        return db.query("SELECT id,client_id,name,kind,mime,size_bytes,storage_name FROM assets WHERE client_id=? AND id=?",(r,n)->new AssetFile(r.getString(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getLong(6),resolve(r.getString(7))),client,id).stream().findFirst();
    }
    public boolean inUse(String client,String id){
        for(AssetUsageChecker c:checkers) if(c.inUse(client,id)) return true;
        return false;
    }
    public String registerOutput(OutputSpec s){
        String id=Store.id();var now=Store.now();
        String name=cleanName(s.name());
        db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,s.clientId(),name,"VIDEO","","",s.mime(),s.sizeBytes(),s.storageName(),"{}",now);
        String spuName=null,skuName=null,skuCode=null;
        if(!blank(s.spuId())) spuName=links.spu(s.clientId(),s.spuId()).map(AssetLinkResolver.Spu::name).orElse(null);
        if(!blank(s.skuId())){var k=links.sku(s.clientId(),s.skuId());skuName=k.map(AssetLinkResolver.Sku::name).orElse(null);skuCode=k.map(AssetLinkResolver.Sku::skuCode).orElse(null);}
        db.update("INSERT INTO asset_library_meta(asset_id,client_id,library,section,category,favorite,spu_id,spu_name,sku_id,sku_name,sku_code,shop,project_id,project_name,creation_id,creation_mode,creator,delivered_at,export_status,export_count,tags_json,revision,created_at,updated_at) VALUES(?,?,'PLATFORM','OUTPUT',NULL,FALSE,?,?,?,?,?,?,?,?,?,?,?,?,'NOT_EXPORTED',0,?,0,?,?)",
            id,s.clientId(),blank(s.spuId())?null:s.spuId(),spuName,blank(s.skuId())?null:s.skuId(),skuName,skuCode,s.shop(),s.projectId(),s.projectName(),s.creationId(),s.creationMode(),s.creator(),now,tagsJson(List.of("成片"),List.of()),now,now);
        return id;
    }
    public String store(String client,String user,String name,String kind,String mime,InputStream in,long maxBytes) throws IOException {
        if(!LEGACY_KINDS.contains(kind)) throw ApiException.validation("未知素材分类");
        if(!MIMES.containsKey(mime)) throw ApiException.validation("不支持的文件类型");
        String id=Store.id(),stored=id+"."+MIMES.get(mime);Path p=root.resolve(stored);
        long size;
        try(var out=Files.newOutputStream(p)){
            byte[] buf=new byte[8192];long total=0;int n;
            while((n=in.read(buf))>0){total+=n;if(total>maxBytes){throw ApiException.validation("文件超过大小限制");}out.write(buf,0,n);}
            size=total;
        }catch(IOException|RuntimeException e){Files.deleteIfExists(p);throw e;}
        if(size==0){Files.deleteIfExists(p);throw ApiException.validation("文件为空");}
        db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,client,cleanName(name),kind,"","",mime,size,stored,"{}",Store.now());
        audit(client,user,"导入素材",cleanName(name));
        return id;
    }

    // ---------- 供导出服务使用 ----------
    List<Row> rows(String client,List<String> ids){
        var out=new ArrayList<Row>();for(String id:ids) db.query("SELECT * FROM ("+BASE+") x WHERE client_id=? AND id=?",ROW,client,id).stream().findFirst().ifPresent(out::add);return out;
    }
    void markExported(String client,String user,Row r,String format,String batchId,LocalDateTime at){
        ensureMeta(r,user);
        db.update("UPDATE asset_library_meta SET export_status='EXPORTED',exported_at=?,export_count=export_count+1,revision=revision+1,updated_at=? WHERE asset_id=?",at,at,r.id());
        db.update("INSERT INTO asset_exports(id,client_id,asset_id,format,batch_id,exported_by,exported_at) VALUES(?,?,?,?,?,?,?)",Store.id(),client,r.id(),format,batchId,user,at);
    }
    Path root(){return root;}
    JdbcTemplate db(){return db;}
    ObjectMapper json(){return json;}
}
