package com.shangzhen.workbench;

import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.*;
import java.io.IOException;
import static com.shangzhen.workbench.Models.*;

@RestController
@RequestMapping("/api")
public class WorkbenchController {
    private final Store s; private final ProjectService projects; private final MediaService media; private final AiService ai; private final MetricsService metrics; private final VideoApiClient video; private final TeamService team; private final AssistantService assistant; private final BillingService billing;
    public WorkbenchController(Store s,ProjectService projects,MediaService media,AiService ai,MetricsService metrics,VideoApiClient video,TeamService team,AssistantService assistant,BillingService billing) {this.s=s;this.projects=projects;this.media=media;this.ai=ai;this.metrics=metrics;this.video=video;this.team=team;this.assistant=assistant;this.billing=billing;}
    @GetMapping("/system") Map<String,Object> system() {return Map.of("aiMode",ai.mode,"videoProviderConnected",video.enabled(),"videoModel",video.model(),"localExport","FFmpeg / MP4 + SRT","version","0.1.0");}
    @GetMapping("/clients") List<Client> clients(Principal u) {return s.visibleClients(u.getName());}
    /** 新客户记在团队主账号名下，团队里的管理员都能看到；只有管理员能新建 */
    @PostMapping("/clients") Client createClient(Principal u,@Valid @RequestBody ClientInput p) {
        String owner=team.requireAdmin(u.getName()).teamOwner();
        String id=Store.id();s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)",id,owner,p.name(),p.category(),Store.now());return s.db.queryForObject("SELECT * FROM clients WHERE id=?",s.clients,id);
    }
    @GetMapping("/clients/{c}/overview") Map<String,Object> overview(Principal u,@PathVariable String c) {
        s.access(c,u.getName());
        return Map.of("projects",s.db.queryForObject("SELECT COUNT(*) FROM projects WHERE client_id=?",Integer.class,c),"assets",s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=?",Integer.class,c),"activeJobs",s.db.queryForObject("SELECT COUNT(*) FROM jobs WHERE client_id=? AND status IN ('QUEUED','RUNNING')",Integer.class,c),"reviews",s.db.queryForObject("SELECT COUNT(*) FROM jobs WHERE client_id=? AND status='REVIEW'",Integer.class,c),"events",s.db.query("SELECT actor,action,detail,created_at FROM audit_events WHERE client_id=? ORDER BY created_at DESC LIMIT 12",(r,n)->Map.of("actor",r.getString("actor"),"action",r.getString("action"),"detail",r.getString("detail"),"createdAt",r.getTimestamp("created_at").toLocalDateTime()),c));
    }
    @GetMapping("/clients/{c}/projects") List<Project> projects(Principal u,@PathVariable String c) {s.access(c,u.getName());return s.db.query("SELECT * FROM projects WHERE client_id=? ORDER BY updated_at DESC",s.projects,c);}
    @PostMapping("/clients/{c}/projects") Project create(Principal u,@PathVariable String c,@Valid @RequestBody ProjectInput p) {s.access(c,u.getName());return projects.create(c,u.getName(),p);}
    @GetMapping("/clients/{c}/projects/{id}") Project project(Principal u,@PathVariable String c,@PathVariable String id) {s.access(c,u.getName());return s.project(c,id);}
    @PutMapping("/clients/{c}/projects/{id}") Project update(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody ProjectInput p) {s.access(c,u.getName());return projects.update(c,id,u.getName(),p);}
    @PostMapping("/clients/{c}/projects/{id}/draft") Map<String,Object> draft(Principal u,@PathVariable String c,@PathVariable String id) {s.access(c,u.getName());return ai.draft(c,id);}
    @PostMapping("/clients/{c}/projects/{id}/frameworks") List<AiService.FrameworkOption> frameworks(Principal u,@PathVariable String c,@PathVariable String id) {s.access(c,u.getName());return ai.frameworks(c,id);}
    @PostMapping("/clients/{c}/projects/one-click") Map<String,Object> oneClick(Principal u,@PathVariable String c,@Valid @RequestBody OneClickStart body) {s.access(c,u.getName());if(!body.confirmed())throw Store.bad("请先确认一键成片可能产生模型和视频供应商费用");return projects.startOneClick(c,u.getName(),body.project());}
    @GetMapping("/clients/{c}/projects/{id}/export") ResponseEntity<String> export(Principal u,@PathVariable String c,@PathVariable String id) {
        s.access(c,u.getName());return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=script.json").contentType(MediaType.APPLICATION_JSON).body(s.write(s.project(c,id)));
    }
    @PostMapping("/clients/{c}/batch") List<Project> batch(Principal u,@PathVariable String c,@Valid @RequestBody Batch p) {s.access(c,u.getName());return projects.batch(c,u.getName(),p.projects());}
    public record Variants(@jakarta.validation.constraints.NotEmpty @jakarta.validation.constraints.Size(max=3) List<@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=80) String> scenes) {}
    @PostMapping("/clients/{c}/projects/{id}/variants") List<Project> variants(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody Variants p) {s.access(c,u.getName());return projects.variants(c,id,u.getName(),p.scenes());}
    @GetMapping("/clients/{c}/assets") List<Asset> assets(Principal u,@PathVariable String c) {s.access(c,u.getName());return s.db.query("SELECT * FROM assets WHERE client_id=? ORDER BY created_at DESC",s.assets,c);}
    @PostMapping("/clients/{c}/assets") Asset upload(Principal u,@PathVariable String c,@RequestParam(defaultValue="PRODUCT") String kind,@RequestParam(defaultValue="") String sku,@RequestParam(defaultValue="") String tags,@RequestParam(defaultValue="") String productName,@RequestParam(defaultValue="") String productGroupId,@RequestParam MultipartFile file) throws IOException {
        s.access(c,u.getName());return media.upload(c,u.getName(),kind,sku,tags,productName,productGroupId,file);
    }
    public record ProductInput(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=100) String productName,@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Size(max=100) String sku) {}
    @PutMapping("/clients/{c}/product-groups/{id}") List<Asset> editProduct(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody ProductInput p) {
        s.access(c,u.getName());return media.editProduct(c,id,p.productName(),p.sku());
    }
    public record ProductCoverInput(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=100) String assetId) {}
    @PutMapping("/clients/{c}/product-groups/{id}/cover") List<Asset> setProductCover(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody ProductCoverInput p) {
        s.access(c,u.getName());return media.setProductCover(c,id,p.assetId());
    }
    @PutMapping("/clients/{c}/assets/{id}") Asset editAsset(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody AssetInput p) {
        s.access(c,u.getName());s.asset(c,id);if(!MediaService.KINDS.contains(p.kind())||s.write(p.metadata()).length()>20000)throw Store.bad("素材分类或元数据无效");
        s.db.update("UPDATE assets SET name=?,kind=?,sku=?,tags=?,metadata=? WHERE id=?",p.name(),p.kind(),Objects.toString(p.sku(),""),Objects.toString(p.tags(),""),s.write(p.metadata()),id);return s.asset(c,id);
    }
    @GetMapping("/clients/{c}/assets/{id}/file") ResponseEntity<Resource> assetFile(Principal u,@PathVariable String c,@PathVariable String id,@RequestParam(defaultValue="false") boolean download) throws IOException {
        s.access(c,u.getName());Asset asset=s.asset(c,id);return media.file(media.assetPath(c,id),asset.mime(),asset.name(),download);
    }
    @GetMapping("/clients/{c}/jobs") List<Job> jobs(Principal u,@PathVariable String c) {s.access(c,u.getName());return s.db.query("SELECT * FROM jobs WHERE client_id=? ORDER BY created_at DESC",s.jobs,c);}
    @PostMapping("/clients/{c}/jobs") List<Job> submit(Principal u,@PathVariable String c,@Valid @RequestBody Submit p) {s.access(c,u.getName());return projects.submit(c,u.getName(),p);}
    @GetMapping("/clients/{c}/jobs/{id}/file") ResponseEntity<Resource> jobFile(Principal u,@PathVariable String c,@PathVariable String id,@RequestParam(defaultValue="mp4") String type,@RequestParam(defaultValue="false") boolean download) throws IOException {
        s.access(c,u.getName());Job job=s.job(c,id);if(!job.hasOutput())throw Store.bad("产单尚无可交付文件");
        if(!Set.of("mp4","srt").contains(type))throw Store.bad("导出类型无效");return media.file(media.resolve(id+"."+type),type.equals("mp4")?"video/mp4":"application/x-subrip",id+"."+type,download);
    }
    @GetMapping("/clients/{c}/jobs/{id}/script") Project jobScript(Principal u,@PathVariable String c,@PathVariable String id) {s.access(c,u.getName());s.job(c,id);return s.snapshot(s.db.queryForObject("SELECT snapshot FROM jobs WHERE id=?",String.class,id));}
    @GetMapping("/clients/{c}/jobs/{id}/reviews") List<Map<String,Object>> reviews(Principal u,@PathVariable String c,@PathVariable String id) {s.access(c,u.getName());s.job(c,id);return s.db.query("SELECT author,timecode,decision,comment,created_at FROM reviews WHERE job_id=? ORDER BY created_at DESC",(r,n)->Map.<String,Object>of("author",r.getString("author"),"timecode",r.getInt("timecode"),"decision",r.getString("decision"),"comment",r.getString("comment"),"createdAt",r.getTimestamp("created_at").toLocalDateTime()),id);}
    @PostMapping("/clients/{c}/jobs/{id}/reviews") Map<String,String> review(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody ReviewInput p) {s.access(c,u.getName());projects.review(c,id,u.getName(),p);return Map.of("status","ok");}
    private static final Set<String> PRESET_CATEGORIES=Set.of("","ALGO","BRAND","OPS");
    private static final Set<String> PRESET_LEVELS=Set.of("","MUST","ON");
    private Preset readPreset(String c,String id){
        return s.db.queryForObject("SELECT p.*,m.category,m.level,m.recalls,m.updated_at AS meta_at FROM presets p LEFT JOIN preset_meta m ON m.preset_id=p.id WHERE p.client_id=? AND p.id=?",(r,n)->preset(r),c,id);
    }
    private static Preset preset(java.sql.ResultSet r) throws java.sql.SQLException {
        java.sql.Timestamp at=r.getTimestamp("meta_at");
        return new Preset(r.getString("id"),r.getString("name"),r.getString("kind"),r.getString("content"),r.getBoolean("enabled"),
                Objects.toString(r.getString("category"),""),Objects.toString(r.getString("level"),""),r.getInt("recalls"),
                (at!=null?at:r.getTimestamp("created_at")).toLocalDateTime());
    }
    /** 只在请求带了分类或级别时写 preset_meta；召回次数保留原值 */
    private void saveMeta(String c,String id,PresetInput p){
        if(p.category()==null&&p.level()==null)return;
        String cat=Objects.toString(p.category(),""),lvl=Objects.toString(p.level(),"");
        if(!PRESET_CATEGORIES.contains(cat))throw Store.bad("知识分类无效");
        if(!PRESET_LEVELS.contains(lvl))throw Store.bad("约束级别无效");
        if(s.db.update("UPDATE preset_meta SET category=?,level=?,updated_at=? WHERE preset_id=? AND client_id=?",cat,lvl,Store.now(),id,c)==0)
            s.db.update("INSERT INTO preset_meta(preset_id,client_id,category,recalls,level,updated_at) VALUES(?,?,?,?,?,?)",id,c,cat,0,lvl,Store.now());
    }
    @GetMapping("/clients/{c}/presets") List<Preset> presets(Principal u,@PathVariable String c) {s.access(c,u.getName());return s.db.query("SELECT p.*,m.category,m.level,m.recalls,m.updated_at AS meta_at FROM presets p LEFT JOIN preset_meta m ON m.preset_id=p.id WHERE p.client_id=? ORDER BY COALESCE(m.recalls,0) DESC,p.created_at DESC",(r,n)->preset(r),c);}
    @PostMapping("/clients/{c}/presets") @org.springframework.transaction.annotation.Transactional Preset preset(Principal u,@PathVariable String c,@Valid @RequestBody PresetInput p) {
        s.access(c,u.getName());if(!Set.of("RULE","RECIPE","LOOK","FAVORITE").contains(p.kind()))throw Store.bad("预设类型无效");
        String id=Store.id();s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)",id,c,p.name(),p.kind(),p.content(),p.enabled(),Store.now());saveMeta(c,id,p);s.audit(c,u.getName(),"保存客户预设",p.name());return readPreset(c,id);
    }
    @PutMapping("/clients/{c}/presets/{id}") @org.springframework.transaction.annotation.Transactional Preset updatePreset(Principal u,@PathVariable String c,@PathVariable String id,@Valid @RequestBody PresetInput p) {
        s.access(c,u.getName());if(!Set.of("RULE","RECIPE","LOOK","FAVORITE").contains(p.kind()))throw Store.bad("预设类型无效");
        if(s.db.update("UPDATE presets SET name=?,kind=?,content=?,enabled=? WHERE client_id=? AND id=?",p.name(),p.kind(),p.content(),p.enabled(),c,id)==0)throw new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND,"预设不存在");
        saveMeta(c,id,p);return readPreset(c,id);
    }
    @GetMapping("/clients/{c}/metrics") Map<String,Object> metrics(Principal u,@PathVariable String c) {s.access(c,u.getName());return metrics.report(c);}
    public record ChatInput(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=500) String message,String spuId) {}
    /** 首页数据助手：真实查询当前客户空间，记录真实耗时，落问答日志 */
    @PostMapping("/clients/{c}/assistant/chat") Map<String,Object> assistantChat(Principal u,@PathVariable String c,@Valid @RequestBody ChatInput in) {return assistant.chat(c,u.getName(),in.message());}
    /** 收藏：当前客户维度，落库不丢 */
    @GetMapping("/clients/{c}/favorites") List<String> favorites(Principal u,@PathVariable String c) {s.access(c,u.getName());return s.db.queryForList("SELECT asset_id FROM asset_favorites WHERE client_id=?",String.class,c);}
    public record FavoriteInput(@jakarta.validation.constraints.NotBlank String assetId) {}
    @PostMapping("/clients/{c}/favorites") void addFavorite(Principal u,@PathVariable String c,@Valid @RequestBody FavoriteInput in) {s.access(c,u.getName());s.asset(c,in.assetId());if(s.db.queryForObject("SELECT COUNT(*) FROM asset_favorites WHERE client_id=? AND asset_id=?",Integer.class,c,in.assetId())==0)s.db.update("INSERT INTO asset_favorites VALUES(?,?,?,?)",c,in.assetId(),u.getName(),Store.now());}
    @DeleteMapping("/clients/{c}/favorites/{assetId}") void removeFavorite(Principal u,@PathVariable String c,@PathVariable String assetId) {s.access(c,u.getName());if(s.db.update("DELETE FROM asset_favorites WHERE client_id=? AND asset_id=?",c,assetId)==0)throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND,"没有这条收藏");}
    /** 删除素材：被项目或产单引用时 409 */
    @DeleteMapping("/clients/{c}/assets/{id}") void deleteAsset(Principal u,@PathVariable String c,@PathVariable String id) throws IOException {s.access(c,u.getName());media.delete(c,u.getName(),id);}
    /** 费用明细：真实调用流水 + 免确认额度（不做支付充值） */
    @GetMapping("/clients/{c}/billing/overview") Map<String,Object> billingOverview(Principal u,@PathVariable String c) {return billing.overview(c,u.getName());}
    public record BillingSettingsInput(@jakarta.validation.constraints.Min(0) int freeConfirmLimit) {}
    @PutMapping("/clients/{c}/billing/settings") Map<String,Object> billingSettings(Principal u,@PathVariable String c,@Valid @RequestBody BillingSettingsInput in) {return billing.saveSettings(c,u.getName(),in.freeConfirmLimit());}
    @PostMapping("/clients/{c}/metrics/import") Map<String,Integer> importCsv(Principal u,@PathVariable String c,@RequestParam MultipartFile file) throws IOException {s.access(c,u.getName());return Map.of("imported",metrics.importCsv(c,u.getName(),file));}
}
