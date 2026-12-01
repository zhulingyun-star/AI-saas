package com.shangzhen.workbench.product;

import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.common.Iso;
import com.shangzhen.workbench.generation.task.TaskService;
import com.shangzhen.workbench.generation.task.TaskType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.*;

/** 商品解析档案：SPU/SKU 档案、版本（草稿→审核生效）、生效档案回落（SKU 缺失回落所属 SPU）。 */
@Service
public class DossierService {
    public static final String SPU="SPU", SKU="SKU";
    /** 生效档案定位。 */
    public record Effective(String ownerType,String ownerId,int version) {}
    private final JdbcTemplate db; private final TaskService tasks;
    public DossierService(JdbcTemplate db,TaskService tasks){this.db=db;this.tasks=tasks;}
    private static LocalDateTime now(){return LocalDateTime.now(java.time.Clock.systemUTC());}

    record Row(String status,Integer current,Integer draft,LocalDateTime updatedAt) {}
    private Optional<Row> row(String type,String id){
        return db.query("SELECT status,current_version,draft_version,updated_at FROM product_dossiers WHERE owner_type=? AND owner_id=?",
            (r,n)->new Row(r.getString(1),(Integer)r.getObject(2),(Integer)r.getObject(3),r.getTimestamp(4).toLocalDateTime()),type,id).stream().findFirst();
    }
    public String status(String type,String id){return row(type,id).map(Row::status).orElse("NONE");}
    public Integer currentVersion(String type,String id){return row(type,id).map(Row::current).orElse(null);}

    /** 校验归属并返回名称；SKU 同时校验其 SPU 未被删除。 */
    public String requireOwner(String client,String type,String id){
        String sql=SPU.equals(type)?"SELECT name FROM spus WHERE id=? AND client_id=? AND deleted_at IS NULL":"SELECT name FROM products WHERE id=? AND client_id=? AND deleted_at IS NULL";
        return db.query(sql,(r,n)->r.getString(1),id,client).stream().findFirst().orElseThrow(()->ApiException.notFound("商品不存在"));
    }
    private String spuOf(String skuId){return db.queryForObject("SELECT spu_id FROM products WHERE id=?",String.class,skuId);}

    /** SKU 自有已审核档案优先，缺失回落所属 SPU；两者皆无为 empty。 */
    public Optional<Effective> effectiveOfSku(String skuId){
        var own=row(SKU,skuId);
        if(own.isPresent()&&own.get().current()!=null) return Optional.of(new Effective(SKU,skuId,own.get().current()));
        String spu=spuOf(skuId);var up=row(SPU,spu);
        if(up.isPresent()&&up.get().current()!=null) return Optional.of(new Effective(SPU,spu,up.get().current()));
        return Optional.empty();
    }
    public Optional<Effective> effectiveOfSpu(String spuId){return row(SPU,spuId).filter(r->r.current()!=null).map(r->new Effective(SPU,spuId,r.current()));}

    // ---------- 读取 ----------
    public Map<String,Object> get(String client,String type,String id,Integer version,boolean effective){
        requireOwner(client,type,id);
        if(effective&&SKU.equals(type)){
            var e=effectiveOfSku(id);
            if(e.isPresent()&&!SKU.equals(e.get().ownerType())) return view(e.get().ownerType(),e.get().ownerId(),e.get().version());
        }
        return view(type,id,version);
    }
    @SuppressWarnings("unchecked")
    private Map<String,Object> view(String type,String id,Integer wanted){
        var r=row(type,id);
        var m=new LinkedHashMap<String,Object>();
        m.put("ownerType",type);m.put("ownerId",id);m.put("status",r.map(Row::status).orElse("NONE"));
        m.put("currentVersion",r.map(Row::current).orElse(null));m.put("draftVersion",r.map(Row::draft).orElse(null));
        m.put("versions",versions(type,id));
        Integer v=wanted!=null?wanted:r.map(x->x.draft()!=null?x.draft():x.current()).orElse(null);
        var dims=new ArrayList<Map<String,Object>>();
        if(v!=null){
            var row=db.query("SELECT dimensions_json,status FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=?",(rs,n)->new String[]{rs.getString(1),rs.getString(2)},type,id,v).stream().findFirst()
                .orElseThrow(()->ApiException.notFound("档案版本不存在"));
            dims.addAll(Dimensions.parse(row[0],"APPROVED".equals(row[1])||"SUPERSEDED".equals(row[1])));
            m.put("version",v);
        }
        m.put("dimensions",dims);
        return m;
    }
    public List<Map<String,Object>> versions(String type,String id){
        return db.query("SELECT version,status,approved_by,approved_at FROM product_dossier_versions WHERE owner_type=? AND owner_id=? ORDER BY version DESC",(r,n)->{
            var m=new LinkedHashMap<String,Object>();m.put("version",r.getInt(1));m.put("status",r.getString(2));m.put("approvedBy",r.getString(3));
            Timestamp t=r.getTimestamp(4);m.put("approvedAt",t==null?null:Iso.time(t));return (Map<String,Object>)m;},type,id);
    }
    public List<Map<String,Object>> versions(String client,String type,String id){requireOwner(client,type,id);return versions(type,id);}
    /** 指定版本的维度（创作引用快照用）。 */
    public List<Map<String,Object>> dimensions(Effective e){
        return Dimensions.parse(db.queryForObject("SELECT dimensions_json FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=?",String.class,e.ownerType(),e.ownerId(),e.version()),true);
    }

    // ---------- 解析 ----------
    @Transactional
    public String startAnalysis(String client,String type,String id){
        requireOwner(client,type,id);
        var r=row(type,id);
        if(r.isPresent()&&"ANALYZING".equals(r.get().status())&&analysisActive(client,id)) throw ApiException.conflict("STAGE_INVALID","该商品正在解析中");
        touch(client,type,id,"ANALYZING",r.map(Row::current).orElse(null),r.map(Row::draft).orElse(null));
        return tasks.enqueue(client,TaskType.PRODUCT_ANALYZE,null,Map.of("ownerType",type,"ownerId",id));
    }
    private boolean analysisActive(String client,String ownerId){
        for(String st:List.of(TaskType.QUEUED,TaskType.RUNNING))
            for(var t:tasks.list(client,null,st,TaskType.PRODUCT_ANALYZE)) if(t.payloadJson()!=null&&t.payloadJson().contains("\""+ownerId+"\"")) return true;
        return false;
    }
    private void touch(String client,String type,String id,String status,Integer current,Integer draft){
        int n=db.update("UPDATE product_dossiers SET status=?,current_version=?,draft_version=?,updated_at=? WHERE owner_type=? AND owner_id=?",status,current,draft,now(),type,id);
        if(n==0) db.update("INSERT INTO product_dossiers(owner_type,owner_id,client_id,current_version,draft_version,status,updated_at) VALUES(?,?,?,?,?,?,?)",type,id,client,current,draft,status,now());
    }
    /** 解析器产出 → 新草稿（替换旧草稿），状态 PENDING_REVIEW。 */
    @Transactional
    public int saveAnalysisDraft(String client,String type,String id,String analyzer,List<Map<String,Object>> dims){
        var r=row(type,id);
        r.map(Row::draft).ifPresent(d->{if(d!=null) db.update("DELETE FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=? AND status='DRAFT'",type,id,d);});
        int v=nextVersion(type,id);
        insertVersion(client,type,id,v,"DRAFT",analyzer,dims);
        touch(client,type,id,"PENDING_REVIEW",r.map(Row::current).orElse(null),v);
        return v;
    }
    @Transactional
    public void markFailed(String client,String type,String id){
        var r=row(type,id);
        touch(client,type,id,"FAILED",r.map(Row::current).orElse(null),r.map(Row::draft).orElse(null));
    }
    private int nextVersion(String type,String id){
        Integer max=db.queryForObject("SELECT MAX(version) FROM product_dossier_versions WHERE owner_type=? AND owner_id=?",Integer.class,type,id);
        return max==null?1:max+1;
    }
    private void insertVersion(String client,String type,String id,int v,String status,String analyzer,List<Map<String,Object>> dims){
        db.update("INSERT INTO product_dossier_versions(id,client_id,owner_type,owner_id,version,dimensions_json,status,analyzer,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            Dimensions.id(),client,type,id,v,Dimensions.write(dims),status,analyzer,now());
    }

    // ---------- 草稿编辑与审核 ----------
    @Transactional
    public Map<String,Object> saveDraft(String client,String type,String id,Object dimensions,Integer baseVersion){
        requireOwner(client,type,id);
        var r=row(type,id);
        if(r.isPresent()&&"ANALYZING".equals(r.get().status())&&analysisActive(client,id)) throw ApiException.conflict("STAGE_INVALID","解析进行中，暂不能编辑草稿");
        Integer draft=r.map(Row::draft).orElse(null),current=r.map(Row::current).orElse(null);
        if(draft!=null){
            if(!Objects.equals(baseVersion,draft)) throw ApiException.conflict("REVISION_CONFLICT","草稿已更新，请刷新后再编辑");
            String json=db.queryForObject("SELECT dimensions_json FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=?",String.class,type,id,draft);
            var dims=Dimensions.sanitize(dimensions,Dimensions.parse(json,false));
            db.update("UPDATE product_dossier_versions SET dimensions_json=? WHERE owner_type=? AND owner_id=? AND version=?",Dimensions.write(dims),type,id,draft);
            touch(client,type,id,"PENDING_REVIEW",current,draft);
        }else{
            if(!Objects.equals(baseVersion,current)&&!(current==null&&baseVersion==null)) throw ApiException.conflict("REVISION_CONFLICT","生效版本已变化，请刷新后再编辑");
            List<Map<String,Object>> prev=current==null?List.of():Dimensions.parse(db.queryForObject("SELECT dimensions_json FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=?",String.class,type,id,current),false);
            var dims=Dimensions.sanitize(dimensions,prev);
            int v=nextVersion(type,id);
            insertVersion(client,type,id,v,"DRAFT","USER",dims);
            touch(client,type,id,"PENDING_REVIEW",current,v);
        }
        return view(type,id,null);
    }
    @Transactional
    public Map<String,Object> approve(String client,String type,String id,boolean confirmAll,String user){
        requireOwner(client,type,id);
        var r=row(type,id);
        Integer draft=r.map(Row::draft).orElse(null);
        if(draft==null) throw ApiException.conflict("STAGE_INVALID","没有待确认的草稿");
        String json=db.queryForObject("SELECT dimensions_json FROM product_dossier_versions WHERE owner_type=? AND owner_id=? AND version=?",String.class,type,id,draft);
        var dims=Dimensions.parse(json,false);
        if(!Dimensions.allConfirmed(dims)){
            if(!confirmAll) throw ApiException.validation("草稿中还有未确认的条目，请逐条确认或选择全部确认");
            Dimensions.confirmAll(dims);
        }
        db.update("UPDATE product_dossier_versions SET status='SUPERSEDED' WHERE owner_type=? AND owner_id=? AND status='APPROVED'",type,id);
        db.update("UPDATE product_dossier_versions SET status='APPROVED',dimensions_json=?,approved_by=?,approved_at=? WHERE owner_type=? AND owner_id=? AND version=?",Dimensions.write(dims),user,now(),type,id,draft);
        touch(client,type,id,"APPROVED",draft,null);
        return view(type,id,null);
    }
}
