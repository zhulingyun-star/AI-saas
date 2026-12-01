package com.shangzhen.workbench.asset;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.shangzhen.workbench.Models;
import com.shangzhen.workbench.common.AccessGuard;
import com.shangzhen.workbench.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.Principal;
import java.util.*;

/** 契约 §4 资产库。同路径的旧接口（WorkbenchController 已移交）按旧参数形态返回旧结构，见各方法注释。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class AssetController {
    private final AccessGuard guard; private final AssetService assets; private final AssetExportService exports; private final AssetFolderService folders; private final LegacyAssets legacy; private final ObjectMapper json;
    public AssetController(AccessGuard guard,AssetService assets,AssetExportService exports,AssetFolderService folders,LegacyAssets legacy,ObjectMapper json){
        this.guard=guard;this.assets=assets;this.exports=exports;this.folders=folders;this.legacy=legacy;this.json=json;
    }

    /** 带 tab / section / page 任一参数 → 契约分页；都没有 → 旧数组（兼容尚未切换的旧前端）。 */
    @GetMapping("/assets") Object list(Principal u,@PathVariable String client,@RequestParam Map<String,String> p){
        guard.check(client,u.getName());
        if(!p.containsKey("tab")&&!p.containsKey("section")&&!p.containsKey("page")) return legacy.list(client);
        return assets.list(client,query(p));
    }
    @GetMapping("/assets/groups") List<Map<String,Object>> groups(Principal u,@PathVariable String client,@RequestParam(defaultValue="OUTPUT") String section,@RequestParam(required=false) String by){
        guard.check(client,u.getName());return assets.groups(client,section,by);
    }
    @GetMapping("/assets/counts") Map<String,Object> counts(Principal u,@PathVariable String client){guard.check(client,u.getName());return assets.counts(client);}

    /** 含 kind/sku/productName/productGroupId 任一 → 旧上传（单文件、返回旧 Asset）；否则契约上传（可多文件，返回 [Asset]）。 */
    @PostMapping("/assets") @ResponseStatus(HttpStatus.CREATED) Object upload(Principal u,@PathVariable String client,HttpServletRequest req,@RequestParam("file") List<MultipartFile> files,
        @RequestParam(required=false) String section,@RequestParam(required=false) String category,@RequestParam(required=false) String spuId,@RequestParam(required=false) String skuId,
        @RequestParam(required=false) String folderId,@RequestParam(required=false) String tags,
        @RequestParam(required=false) String kind,@RequestParam(required=false) String sku,@RequestParam(required=false) String productName,@RequestParam(required=false) String productGroupId) throws IOException {
        guard.check(client,u.getName());
        if(kind!=null||sku!=null||productName!=null||productGroupId!=null){
            if(files.size()!=1) throw ApiException.validation("旧上传一次只能一个文件");
            return ResponseEntity.ok(legacy.upload(client,u.getName(),kind==null?"PRODUCT":kind,sku==null?"":sku,tags==null?"":tags,productName==null?"":productName,productGroupId==null?"":productGroupId,files.get(0)));
        }
        return assets.upload(client,u.getName(),files,section,category,spuId,skuId,folderId,tags);
    }

    @GetMapping("/assets/{id}") Map<String,Object> detail(Principal u,@PathVariable String client,@PathVariable String id,@RequestParam Map<String,String> p){
        guard.check(client,u.getName());return assets.detail(client,id,query(p));
    }
    /** 体含 kind 或 metadata → 旧编辑（AssetInput）；否则契约编辑（带 revision）。 */
    @PutMapping("/assets/{id}") Object update(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody Map<String,Object> body){
        guard.check(client,u.getName());
        if(body.containsKey("kind")||body.containsKey("metadata")) return legacy.edit(client,id,json.convertValue(body,Models.AssetInput.class));
        return assets.update(client,u.getName(),id,body);
    }
    public record FavoriteInput(boolean favorite) {}
    @PutMapping("/assets/{id}/favorite") Map<String,Object> favorite(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody FavoriteInput b){
        guard.check(client,u.getName());return assets.favorite(client,u.getName(),id,b.favorite());
    }
    public record BatchInput(List<String> ids,String action,Map<String,Object> params) {}
    @PostMapping("/assets/batch") Map<String,Object> batch(Principal u,@PathVariable String client,@RequestBody BatchInput b){
        guard.check(client,u.getName());return assets.batch(client,u.getName(),b.ids(),b.action(),b.params());
    }
    @DeleteMapping("/assets/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) void delete(Principal u,@PathVariable String client,@PathVariable String id){
        guard.check(client,u.getName());assets.delete(client,u.getName(),id);
    }
    /** 原文件预览，不计入导出。 */
    @GetMapping("/assets/{id}/file") ResponseEntity<Resource> file(Principal u,@PathVariable String client,@PathVariable String id,@RequestParam(defaultValue="false") boolean download) throws IOException {
        guard.check(client,u.getName());
        var f=assets.find(client,id).orElseThrow(()->ApiException.notFound("素材不存在"));
        Path p=f.path();if(!Files.isRegularFile(p)) throw ApiException.notFound("文件不存在");
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(f.mime())).contentLength(Files.size(p))
            .header(HttpHeaders.CONTENT_DISPOSITION,(download?ContentDisposition.attachment():ContentDisposition.inline()).filename(f.name(),java.nio.charset.StandardCharsets.UTF_8).build().toString())
            .header(HttpHeaders.CACHE_CONTROL,"private, no-store").body(new FileSystemResource(p));
    }

    // ---- 导出 ----
    @GetMapping("/assets/{id}/export") ResponseEntity<Resource> exportOne(Principal u,@PathVariable String client,@PathVariable String id,@RequestParam(defaultValue="FILE") String format) throws IOException {
        guard.check(client,u.getName());return exports.exportOne(client,u.getName(),id,format);
    }
    public record ExportInput(List<String> ids,String format) {}
    @PostMapping("/assets/export") @ResponseStatus(HttpStatus.ACCEPTED) Map<String,Object> exportBatch(Principal u,@PathVariable String client,@RequestBody ExportInput b){
        guard.check(client,u.getName());return exports.startBatch(client,u.getName(),b.ids(),b.format());
    }
    @GetMapping("/assets/export/{taskId}") Map<String,Object> exportStatus(Principal u,@PathVariable String client,@PathVariable String taskId){
        guard.check(client,u.getName());return exports.batchStatus(client,taskId);
    }
    @GetMapping("/assets/export/{taskId}/download") ResponseEntity<Resource> exportDownload(Principal u,@PathVariable String client,@PathVariable String taskId) throws IOException {
        guard.check(client,u.getName());return exports.batchFile(client,taskId);
    }

    // ---- 分类树 ----
    public record FolderInput(String name,String parentId) {}
    public record FolderRename(String name,int revision) {}
    @GetMapping("/asset-folders") List<AssetFolderService.Folder> listFolders(Principal u,@PathVariable String client){guard.check(client,u.getName());return folders.list(client);}
    @PostMapping("/asset-folders") @ResponseStatus(HttpStatus.CREATED) AssetFolderService.Folder createFolder(Principal u,@PathVariable String client,@RequestBody FolderInput b){guard.check(client,u.getName());return folders.create(client,b.name(),b.parentId());}
    @PutMapping("/asset-folders/{id}") AssetFolderService.Folder renameFolder(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody FolderRename b){guard.check(client,u.getName());return folders.rename(client,id,b.name(),b.revision());}
    @DeleteMapping("/asset-folders/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) void deleteFolder(Principal u,@PathVariable String client,@PathVariable String id){guard.check(client,u.getName());folders.delete(client,id);}

    private static AssetService.Query query(Map<String,String> p){
        return new AssetService.Query(p.get("tab"),p.get("section"),p.get("category"),p.get("folderId"),p.get("spuId"),p.get("skuId"),p.get("projectId"),p.get("creationMode"),p.get("type"),p.get("q"),p.get("shop"),
            p.get("createdFrom"),p.get("createdTo"),p.get("deliveredFrom"),p.get("deliveredTo"),p.get("exportStatus"),p.get("sort"),num(p.get("page"),1),num(p.get("pageSize"),24));
    }
    private static int num(String s,int d){try{return s==null||s.isBlank()?d:Integer.parseInt(s.trim());}catch(NumberFormatException e){throw ApiException.validation("分页参数无效");}}
}
