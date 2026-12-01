package com.shangzhen.workbench.asset;

import com.shangzhen.workbench.Store;
import com.shangzhen.workbench.common.ApiException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import java.util.*;

/** 资产分类树（系列/商品/自定义）：最多两层、同品牌方下名称唯一、改名带 revision、只能删空文件夹。 */
@Service
public class AssetFolderService {
    public record Folder(String id,String parentId,String name,int sortOrder,int revision) {}
    private static final RowMapper<Folder> ROWS=(r,n)->new Folder(r.getString("id"),r.getString("parent_id"),r.getString("name"),r.getInt("sort_order"),r.getInt("revision"));
    private final JdbcTemplate db;
    public AssetFolderService(JdbcTemplate db){this.db=db;}

    public List<Folder> list(String client){return db.query("SELECT * FROM asset_folders WHERE client_id=? ORDER BY sort_order,created_at,id",ROWS,client);}
    private Folder get(String client,String id){return db.query("SELECT * FROM asset_folders WHERE client_id=? AND id=?",ROWS,client,id).stream().findFirst().orElseThrow(()->ApiException.notFound("文件夹不存在"));}
    private String name(String raw){String n=Objects.toString(raw,"").trim();if(n.isEmpty()||n.length()>30) throw ApiException.validation("文件夹名称需要 1 到 30 个字");return n;}
    private void unique(String client,String name,String except){
        if(db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=? AND name=? AND id<>?",Integer.class,client,name,Objects.toString(except,""))>0) throw ApiException.validation("已经有叫「"+name+"」的文件夹");
    }
    public Folder create(String client,String name,String parentId){
        String n=name(name);
        if(db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=?",Integer.class,client)>=200) throw ApiException.validation("文件夹太多了，先整理一下再新建");
        String parent=parentId==null||parentId.isBlank()?null:parentId;
        if(parent!=null&&get(client,parent).parentId()!=null) throw ApiException.validation("文件夹最多两层");
        unique(client,n,null);
        Integer max=db.queryForObject("SELECT MAX(sort_order) FROM asset_folders WHERE client_id=?",Integer.class,client);
        String id=Store.id();
        db.update("INSERT INTO asset_folders(id,client_id,parent_id,name,sort_order,revision,created_at) VALUES(?,?,?,?,?,0,?)",id,client,parent,n,max==null?0:max+1,Store.now());
        return get(client,id);
    }
    public Folder rename(String client,String id,String name,int revision){
        get(client,id);String n=name(name);unique(client,n,id);
        if(db.update("UPDATE asset_folders SET name=?,revision=revision+1 WHERE client_id=? AND id=? AND revision=?",n,client,id,revision)==0) throw ApiException.conflict("REVISION_CONFLICT","文件夹刚被别人改过，请刷新后再改");
        return get(client,id);
    }
    public void delete(String client,String id){
        get(client,id);
        if(db.queryForObject("SELECT COUNT(*) FROM asset_folders WHERE client_id=? AND parent_id=?",Integer.class,client,id)>0) throw ApiException.validation("先移走或删除里面的子文件夹");
        if(db.queryForObject("SELECT COUNT(*) FROM asset_library_meta WHERE client_id=? AND folder_id=?",Integer.class,client,id)>0) throw ApiException.validation("文件夹里还有素材，先把素材移走");
        db.update("DELETE FROM asset_folders WHERE client_id=? AND id=?",client,id);
    }
}
