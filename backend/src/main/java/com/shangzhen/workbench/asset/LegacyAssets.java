package com.shangzhen.workbench.asset;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Models;
import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;

/** 旧 /assets 接口的行为与返回结构（WorkbenchController / MediaService 原逻辑），保留至旧前端全部切换。 */
@Component
class LegacyAssets {
    private final JdbcTemplate db; private final ObjectMapper json; private final AssetService assets;
    LegacyAssets(JdbcTemplate db,ObjectMapper json,AssetService assets){this.db=db;this.json=json;this.assets=assets;}
    private final RowMapper<Models.Asset> mapper=(r,n)->new Models.Asset(r.getString("id"),r.getString("client_id"),r.getString("name"),r.getString("kind"),r.getString("sku"),r.getString("tags"),r.getString("mime"),r.getLong("size_bytes"),meta(r.getString("metadata")),r.getTimestamp("created_at").toLocalDateTime());
    private Map<String,Object> meta(String s){try{return json.readValue(s,new TypeReference<Map<String,Object>>(){});}catch(Exception e){throw new IllegalStateException("存储数据格式错误",e);}}
    private String write(Object o){try{return json.writeValueAsString(o);}catch(Exception e){throw new IllegalArgumentException("无法序列化数据",e);}}
    List<Models.Asset> list(String client){return db.query("SELECT * FROM assets WHERE client_id=? ORDER BY created_at DESC",mapper,client);}
    Models.Asset get(String client,String id){return db.query("SELECT * FROM assets WHERE client_id=? AND id=?",mapper,client,id).stream().findFirst().orElseThrow(()->ApiException.notFound("素材不存在"));}

    Models.Asset upload(String client,String user,String kind,String sku,String tags,String productName,String productGroupId,MultipartFile file) throws IOException {
        if(!AssetService.LEGACY_KINDS.contains(kind)) throw ApiException.validation("未知素材分类");
        String mime=Objects.toString(file.getContentType(),"");
        if(!AssetService.MIMES.containsKey(mime)) throw ApiException.validation("支持 JPG、PNG、WebP、MP4、MOV、WebM、MP3、WAV 和 OGG");
        if(file.isEmpty()) throw ApiException.validation("文件为空");
        if(sku.length()>100||tags.length()>500) throw ApiException.validation("SKU 或标签过长");
        if(productName.length()>100||productGroupId.length()>100) throw ApiException.validation("商品信息过长");
        String id=Store.id(),stored=id+"."+AssetService.MIMES.get(mime),name=AssetService.cleanName(file.getOriginalFilename());
        Path path=assets.resolve(stored);file.transferTo(path);
        Map<String,Object> metadata=new HashMap<>();
        if(!productName.isBlank()) metadata.put("productName",productName.trim());
        if(kind.equals("PRODUCT")&&!productGroupId.isBlank()) metadata.put("productGroupId",productGroupId);
        try{
            db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,client,name,kind,sku,tags,mime,file.getSize(),stored,write(metadata),Store.now());
            db.update("INSERT INTO audit_events VALUES(?,?,?,?,?,?)",Store.id(),client,user,"上传素材",name,Store.now());
        }catch(RuntimeException e){Files.deleteIfExists(path);throw e;}
        return get(client,id);
    }
    Models.Asset edit(String client,String id,Models.AssetInput p){
        get(client,id);
        if(p.name()==null||p.name().isBlank()||p.name().length()>255||p.kind()==null||p.metadata()==null||!AssetService.LEGACY_KINDS.contains(p.kind())||write(p.metadata()).length()>20000) throw ApiException.validation("素材分类或元数据无效");
        db.update("UPDATE assets SET name=?,kind=?,sku=?,tags=?,metadata=? WHERE id=?",p.name(),p.kind(),Objects.toString(p.sku(),""),Objects.toString(p.tags(),""),write(p.metadata()),id);
        return get(client,id);
    }
}
