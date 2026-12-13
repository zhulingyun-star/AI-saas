package com.shangzhen.workbench;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

/** 新版项目：列表和文件夹、新建、四步详情（视频二创 / 框架模式 / 一键成片 / 故事）、多版本出片和审片。说明见 backend/API.md「项目（新版）」。 */
@RestController
@RequestMapping("/api/clients/{client}")
public class ProjectFlowController {
    private final Store s;private final ProjectFlowService flow;private final DirectionFlowService dirs;private final StoryFlowService story;
    public ProjectFlowController(Store s,ProjectFlowService flow,DirectionFlowService dirs,StoryFlowService story){this.s=s;this.flow=flow;this.dirs=dirs;this.story=story;}
    /** 视频二创走 ProjectFlowService，框架模式 / 一键成片走 DirectionFlowService，故事走 StoryFlowService */
    private String kind(String client,String id){return ProjectFlowService.mode(s.project(client,id));}
    private boolean remake(String client,String id){return kind(client,id).equals("REMAKE");}
    private boolean storyMode(String client,String id){return kind(client,id).equals("STORY");}
    public record FolderInput(@NotNull @Size(max=60) String name,@Size(max=36) String parentId) {}
    public record FolderRename(@NotNull @Size(max=60) String name,@Min(0) int revision) {}
    public record Placement(@Size(max=36) String folderId) {}
    public record Rename(@NotNull @Size(max=200) String name,@Min(0) int revision) {}
    public record Create(@NotBlank @Size(max=20) String mode,@NotBlank @Size(max=36) String productAnchorId,@Size(max=36) String referenceAssetId,
        @NotBlank @Size(max=10) String ratio,@NotBlank @Size(max=10) String resolution,@Size(max=36) String folderId,@Size(max=200) String name,
        @NotNull @Size(max=8000) String facts,boolean factsConfirmed,@Size(max=2) List<@Size(max=36) String> referenceAssetIds,@Size(max=20) String videoFamily) {}
    public record Settings(@Min(0) int revision,@Size(max=200) String name,@Size(max=10) String ratio,@Size(max=10) String resolution,
        @Size(max=36) String personaId,@Size(max=60) String personaName,@Size(max=2000) String approach,Integer duration,@Size(max=12) Map<String,Object> oneClick,@Size(max=10) String closing) {}
    public record ProductChange(@NotBlank @Size(max=36) String anchorId,@Min(0) int revision) {}
    public record ReferenceChange(@NotBlank @Size(max=36) String assetId,@Min(0) int revision) {}
    public record ShotInput(@NotBlank @Size(max=60) String id,@Size(max=400) String camera,@Size(max=2000) String visual,@Size(max=20) List<@Size(max=300) String> lines,@Size(max=20) String task) {}
    public record Storyboard(@Min(0) int revision,@NotNull @Size(max=40) List<@Valid ShotInput> shots,boolean confirmed) {}
    public record Revision(@Min(0) int revision) {}
    public record Ignore(@NotBlank @Size(max=300) String key) {}
    public record SegmentInput(@NotNull @Size(max=40) String key,@Size(max=40) String title,@NotNull @Size(max=3000) String text) {}
    public record Version(@NotNull @Size(max=60) List<@Valid SegmentInput> segments,@Size(max=200) String note,@Size(max=36) String basedOn,boolean confirmed,@Size(max=36) String directionId,@Min(1) @Max(3) Integer count) {}
    public record Generate(@Min(0) int revision,@Size(max=60) String personaName,Integer duration) {}
    public record Pick(@Min(0) int revision,@NotNull @Size(max=12) List<@NotBlank @Size(max=36) String> ids) {}
    public record DirectionEdit(@Min(0) int revision,@NotNull @Size(max=20) Map<String,Object> direction) {}
    public record DirShotInput(@NotBlank @Size(max=60) String id,@Size(max=2000) String visual,@Size(max=20) List<@Size(max=300) String> lines,@Size(max=20) String task) {}
    public record DirBoard(@Min(0) int revision,@NotNull @Size(max=40) List<@Valid DirShotInput> shots,boolean confirmed) {}
    /** count：同一份出片词一次出几版（1–3，不传就是 1） */
    public record Run(@Min(0) int revision,@NotNull @Size(max=12) Map<String,Object> settings,@Size(max=200) String note,@Min(1) @Max(3) Integer count) {}
    public record Rewrite(@NotBlank @Size(max=36) String basedOn,@NotBlank @Size(max=300) String instruction) {}
    public record StoryTurn(@Min(0) int scriptRevision,@NotBlank @Size(max=500) String text) {}
    public record StoryScriptInput(@Min(0) int revision,@NotNull @Size(max=12) Map<String,Object> script,boolean confirmed) {}
    public record StoryBoardGenerate(@Min(0) int revision,boolean manual) {}
    public record StoryBoardInput(@Min(0) int revision,@NotNull @Size(max=12) List<Map<String,Object>> shots,boolean confirmed) {}
    public record StoryShotRewrite(@Min(0) int revision,@Size(max=300) String instruction) {}
    public record StorySetup(@Min(0) int revision,@Size(max=2) List<@Size(max=36) String> referenceIds,@Size(max=400) String promo,Boolean clean,@Size(max=30) Map<String,String> imageLabels) {}
    public record Verdict(@Size(max=10) String rating,@Size(max=300) String reason,@Size(max=12) String use,@Min(0) int revision) {}

    @GetMapping("/project-library") Map<String,Object> library(Principal u,@PathVariable String client){s.access(client,u.getName());return flow.library(client);}
    @PostMapping("/project-library/projects") Map<String,Object> create(Principal u,@PathVariable String client,@Valid @RequestBody Create b){
        s.access(client,u.getName());
        return flow.create(client,u.getName(),new ProjectFlowService.CreateInput(b.mode(),b.productAnchorId(),b.referenceAssetId(),b.ratio(),b.resolution(),b.folderId(),b.name(),b.facts(),b.factsConfirmed(),b.referenceAssetIds(),b.videoFamily()));
    }
    @PostMapping("/project-folders") LibraryFolders.Folder createFolder(Principal u,@PathVariable String client,@Valid @RequestBody FolderInput b){s.access(client,u.getName());return flow.createFolder(client,u.getName(),b.name(),b.parentId());}
    @PutMapping("/project-folders/{id}") LibraryFolders.Folder renameFolder(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody FolderRename b){s.access(client,u.getName());return flow.renameFolder(client,u.getName(),id,b.name(),b.revision());}
    @DeleteMapping("/project-folders/{id}") ResponseEntity<Void> deleteFolder(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());flow.deleteFolder(client,u.getName(),id);return ResponseEntity.noContent().build();}
    @PutMapping("/projects/{id}/folder") Map<String,Object> move(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Placement b){s.access(client,u.getName());return flow.move(client,u.getName(),id,b.folderId());}
    public record Pin(boolean pinned) {}
    /** 置顶项目（首页左栏单独一块）；只改 config.pinned，不动项目版本号 */
    @PutMapping("/projects/{id}/pin") Map<String,Object> pin(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody Pin b){s.access(client,u.getName());return flow.pin(client,u.getName(),id,b.pinned());}
    @PutMapping("/projects/{id}/name") Map<String,Object> rename(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Rename b){s.access(client,u.getName());return flow.rename(client,u.getName(),id,b.name(),b.revision());}
    @GetMapping("/product-groups/{anchor}/projects") List<Map<String,Object>> productProjects(Principal u,@PathVariable String client,@PathVariable String anchor){s.access(client,u.getName());return flow.productProjects(client,anchor);}

    @GetMapping("/projects/{id}/flow") Map<String,Object> detail(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());return remake(client,id)?flow.flow(client,id):storyMode(client,id)?story.flow(client,id):dirs.flow(client,id);}
    @PutMapping("/projects/{id}/settings") Map<String,Object> settings(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Settings b){
        s.access(client,u.getName());
        var in=new ProjectFlowService.SettingsInput(b.revision(),b.name(),b.ratio(),b.resolution(),b.personaId(),b.personaName(),b.approach(),b.closing());
        return remake(client,id)?flow.settings(client,u.getName(),id,in):storyMode(client,id)?story.settings(client,u.getName(),id,in):dirs.settings(client,u.getName(),id,in,b.duration(),b.oneClick());
    }
    @PutMapping("/projects/{id}/product") Map<String,Object> product(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody ProductChange b){
        s.access(client,u.getName());return remake(client,id)?flow.changeProduct(client,u.getName(),id,b.anchorId(),b.revision()):storyMode(client,id)?story.changeProduct(client,u.getName(),id,b.anchorId(),b.revision()):dirs.changeProduct(client,u.getName(),id,b.anchorId(),b.revision());
    }
    // ---------- 框架模式 / 一键成片：方向、每个方向的分镜、一键出片 ----------
    @PostMapping("/projects/{id}/directions/generate") Map<String,Object> generate(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Generate b){s.access(client,u.getName());return dirs.generate(client,u.getName(),id,b.revision(),b.personaName(),b.duration());}
    @PostMapping("/projects/{id}/directions/confirm") Map<String,Object> pick(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Pick b){s.access(client,u.getName());return dirs.confirm(client,u.getName(),id,b.revision(),b.ids());}
    @PostMapping("/projects/{id}/directions/{dir}/regenerate") Map<String,Object> regenerate(Principal u,@PathVariable String client,@PathVariable String id,@PathVariable String dir,@Valid @RequestBody Revision b){s.access(client,u.getName());return dirs.regenerate(client,u.getName(),id,dir,b.revision());}
    @PutMapping("/projects/{id}/directions/{dir}") Map<String,Object> editDirection(Principal u,@PathVariable String client,@PathVariable String id,@PathVariable String dir,@Valid @RequestBody DirectionEdit b){s.access(client,u.getName());return dirs.edit(client,u.getName(),id,dir,b.revision(),b.direction());}
    @PutMapping("/projects/{id}/directions/{dir}/storyboard") Map<String,Object> dirBoard(Principal u,@PathVariable String client,@PathVariable String id,@PathVariable String dir,@Valid @RequestBody DirBoard b){
        s.access(client,u.getName());
        return dirs.saveBoard(client,u.getName(),id,dir,b.revision(),b.shots().stream().map(x->new DirectionFlowService.ShotEdit(x.id(),x.visual(),x.lines(),x.task())).toList(),b.confirmed());
    }
    @PostMapping("/projects/{id}/directions/{dir}/storyboard/rewrite") Map<String,Object> dirBoardRewrite(Principal u,@PathVariable String client,@PathVariable String id,@PathVariable String dir,@Valid @RequestBody Revision b){s.access(client,u.getName());return dirs.rewriteBoard(client,u.getName(),id,dir,b.revision());}
    @PostMapping("/projects/{id}/one-click/plan") Map<String,Object> plan(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Run b){s.access(client,u.getName());return dirs.plan(client,u.getName(),id,b.revision(),b.settings());}
    @PostMapping("/projects/{id}/one-click/run") Map<String,Object> run(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Run b){s.access(client,u.getName());return copies(client,u.getName(),dirs.run(client,u.getName(),id,b.revision(),b.settings(),b.note()),b.count());}
    // ---------- 故事：对话写剧本、拆分镜、单镜重写 ----------
    @PostMapping("/projects/{id}/story/turn") Map<String,Object> storyTurn(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody StoryTurn b){s.access(client,u.getName());return story.turn(client,u.getName(),id,b.scriptRevision(),b.text());}
    @PutMapping("/projects/{id}/story/script") Map<String,Object> storyScript(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody StoryScriptInput b){s.access(client,u.getName());return story.saveScript(client,u.getName(),id,b.revision(),b.script(),b.confirmed());}
    @PostMapping("/projects/{id}/story/board/generate") Map<String,Object> storyBoardGenerate(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody StoryBoardGenerate b){s.access(client,u.getName());return story.generateBoard(client,u.getName(),id,b.revision(),b.manual());}
    @PutMapping("/projects/{id}/story/board") Map<String,Object> storyBoard(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody StoryBoardInput b){s.access(client,u.getName());return story.saveBoard(client,u.getName(),id,b.revision(),b.shots(),b.confirmed());}
    @PutMapping("/projects/{id}/story/setup") Map<String,Object> storySetup(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody StorySetup b){
        s.access(client,u.getName());
        if(!storyMode(client,id)) throw Store.bad("这个项目不是故事模式");
        return story.setup(client,u.getName(),id,new StoryFlowService.SetupInput(b.revision(),b.referenceIds(),b.promo(),b.clean(),b.imageLabels()));
    }
    @PostMapping("/projects/{id}/story/board/shots/{shot}/rewrite") Map<String,Object> storyShot(Principal u,@PathVariable String client,@PathVariable String id,@PathVariable String shot,@Valid @RequestBody StoryShotRewrite b){s.access(client,u.getName());return story.rewriteShot(client,u.getName(),id,shot,b.revision(),b.instruction());}
    @PutMapping("/projects/{id}/reference") Map<String,Object> reference(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody ReferenceChange b){s.access(client,u.getName());return flow.changeReference(client,u.getName(),id,b.assetId(),b.revision());}
    @PutMapping("/projects/{id}/storyboard") Map<String,Object> storyboard(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Storyboard b){
        s.access(client,u.getName());
        return flow.saveStoryboard(client,u.getName(),id,b.revision(),b.shots().stream().map(x->new ProjectFlowService.ShotEdit(x.id(),x.camera(),x.visual(),x.lines(),x.task())).toList(),b.confirmed());
    }
    @PostMapping("/projects/{id}/storyboard/reset") Map<String,Object> reset(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Revision b){s.access(client,u.getName());return flow.resetStoryboard(client,u.getName(),id,b.revision());}
    @PostMapping("/projects/{id}/storyboard/draft") Map<String,Object> draft(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Revision b){s.access(client,u.getName());return flow.draftStoryboard(client,u.getName(),id,b.revision());}
    @PostMapping("/projects/{id}/ad-ignores") List<String> ignore(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Ignore b){s.access(client,u.getName());return flow.ignore(client,u.getName(),id,b.key());}
    @PostMapping("/projects/{id}/versions") Map<String,Object> version(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Version b){
        s.access(client,u.getName());
        var in=new ProjectFlowService.VersionInput(b.segments().stream().map(x->new ProjectFlowService.Segment(x.key(),x.title(),x.text())).toList(),b.note(),b.basedOn(),b.confirmed());
        return copies(client,u.getName(),remake(client,id)?flow.createVersion(client,u.getName(),id,in):storyMode(client,id)?story.createVersion(client,u.getName(),id,in):dirs.createVersion(client,u.getName(),id,in,b.directionId()),b.count());
    }
    /** 一次出多版：第 1 版照常出完，再按同一份出片词复制出其余几版（每版各自生成、各自计费） */
    private Map<String,Object> copies(String client,String user,Map<String,Object> first,Integer count){
        if(count!=null&&count>1&&first.get("id") instanceof String job) flow.copyJob(client,user,job,count-1);
        return first;
    }
    @PostMapping("/projects/{id}/versions/rewrite") Map<String,Object> rewrite(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Rewrite b){s.access(client,u.getName());return flow.rewrite(client,id,b.basedOn(),b.instruction());}
    @PutMapping("/jobs/{id}/verdict") Map<String,Object> verdict(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody Verdict b){s.access(client,u.getName());return flow.verdict(client,u.getName(),id,b.rating(),b.reason(),b.use(),b.revision());}
    @PostMapping("/jobs/{id}/cancel") Models.Job cancel(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());return flow.cancel(client,u.getName(),id);}
}
