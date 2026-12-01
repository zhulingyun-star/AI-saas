package com.shangzhen.workbench.generation.render;

import com.shangzhen.workbench.OssReferenceService;
import com.shangzhen.workbench.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import java.nio.file.*;
import java.util.*;

/** 默认解析：读 assets 表登记的本地图片；内联供应商用 data URI，否则经 OSS 发布为 HTTPS 链接。 */
@Component
public class StorageReferenceImageResolver implements ReferenceImageResolver {
    static final long MAX_TOTAL=20L*1024*1024;
    private final JdbcTemplate db; private final OssReferenceService oss; private final Path root;
    public StorageReferenceImageResolver(JdbcTemplate db,OssReferenceService oss,@Value("${app.storage}") String root){this.db=db;this.oss=oss;this.root=Path.of(root).toAbsolutePath().normalize();}
    public List<String> resolve(String client,List<String> ids,boolean inline) throws Exception {
        if(ids==null||ids.isEmpty()||ids.size()>30) throw ApiException.validation("需要1至30张商品参考图");
        List<String> out=new ArrayList<>(); long total=0;
        for(String id:ids){
            var rows=db.queryForList("SELECT mime,storage_name FROM assets WHERE client_id=? AND id=?",client,id);
            if(rows.isEmpty()) throw ApiException.notFound("参考图素材不存在");
            String mime=String.valueOf(rows.get(0).get("mime"));
            if(!mime.matches("image/(jpeg|png|webp)")) throw ApiException.validation("仅支持 jpeg/png/webp 图片参考");
            Path p=root.resolve(String.valueOf(rows.get(0).get("storage_name"))).normalize();
            if(!p.startsWith(root)) throw ApiException.validation("无效文件路径");
            byte[] bytes=Files.readAllBytes(p); total+=bytes.length;
            if(total>MAX_TOTAL) throw ApiException.validation("商品参考图总量超过20MB，请减少图片");
            out.add(inline?"data:"+mime+";base64,"+Base64.getEncoder().encodeToString(bytes):oss.publish(client,bytes));
        }
        return out;
    }
}
