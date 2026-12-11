package com.shangzhen.workbench;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

@RestController
@RequestMapping("/api/clients/{client}")
public class ReferenceLibraryController {
    private final Store s;private final ReferenceLibraryService library;
    public ReferenceLibraryController(Store s,ReferenceLibraryService library){this.s=s;this.library=library;}
    public record FolderInput(@NotNull @Size(max=60) String name,@Size(max=36) String parentId) {}
    public record FolderRename(@NotNull @Size(max=60) String name,@Min(0) int revision) {}
    public record Placement(@Size(max=36) String folderId) {}
    public record Pin(boolean pinned) {}
    public record Rename(@NotNull @Size(max=200) String name,@Min(0) int revision) {}
    public record Labels(@Size(max=20) String hook,@Size(max=40) Map<@Size(max=60) String,@Size(max=20) String> shotTasks,@Min(0) int revision) {}

    @GetMapping("/reference-library") Map<String,Object> library(Principal u,@PathVariable String client){s.access(client,u.getName());Map<String,Object> out=library.library(client);
        out.put("pinnedFolders",s.db.queryForList("SELECT folder_id FROM reference_folder_pins WHERE client_id=? AND username=?",String.class,client,u.getName()));return out;}
    /** 左栏图钉：置顶 / 取消置顶一个文件夹（只影响自己） */
    @PutMapping("/reference-folders/{id}/pin") ResponseEntity<Void> pinFolder(Principal u,@PathVariable String client,@PathVariable String id,@RequestBody Pin body){s.access(client,u.getName());
        if(s.db.queryForObject("SELECT COUNT(*) FROM reference_folders WHERE client_id=? AND id=?",Integer.class,client,id)==0) throw Store.bad("没有找到这个文件夹");
        s.db.update("DELETE FROM reference_folder_pins WHERE client_id=? AND folder_id=? AND username=?",client,id,u.getName());
        if(body.pinned()) s.db.update("INSERT INTO reference_folder_pins VALUES(?,?,?,?)",client,id,u.getName(),Store.now());
        return ResponseEntity.noContent().build();}
    @PostMapping("/reference-folders") LibraryFolders.Folder createFolder(Principal u,@PathVariable String client,@Valid @RequestBody FolderInput body){s.access(client,u.getName());return library.createFolder(client,u.getName(),body.name(),body.parentId());}
    @PutMapping("/reference-folders/{id}") LibraryFolders.Folder renameFolder(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody FolderRename body){s.access(client,u.getName());return library.renameFolder(client,u.getName(),id,body.name(),body.revision());}
    @DeleteMapping("/reference-folders/{id}") ResponseEntity<Void> deleteFolder(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());library.deleteFolder(client,u.getName(),id);return ResponseEntity.noContent().build();}
    @GetMapping("/references/{asset}") Map<String,Object> detail(Principal u,@PathVariable String client,@PathVariable String asset){s.access(client,u.getName());return library.detail(client,asset);}
    @PutMapping("/references/{asset}/folder") Map<String,Object> move(Principal u,@PathVariable String client,@PathVariable String asset,@Valid @RequestBody Placement body){s.access(client,u.getName());return library.move(client,u.getName(),asset,body.folderId());}
    @PutMapping("/references/{asset}/name") Map<String,Object> rename(Principal u,@PathVariable String client,@PathVariable String asset,@Valid @RequestBody Rename body){s.access(client,u.getName());return library.rename(client,u.getName(),asset,body.name(),body.revision());}
    @PutMapping("/references/{asset}/labels") Map<String,Object> labels(Principal u,@PathVariable String client,@PathVariable String asset,@Valid @RequestBody Labels body){s.access(client,u.getName());return library.labels(client,u.getName(),asset,body.hook(),body.shotTasks(),body.revision());}
}
