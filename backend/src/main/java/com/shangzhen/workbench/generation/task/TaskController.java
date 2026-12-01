package com.shangzhen.workbench.generation.task;

import com.shangzhen.workbench.common.AccessGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.*;

/** 契约 §6「任务与进度」。 */
@RestController
@RequestMapping("/api/clients/{client}/tasks")
public class TaskController {
    private final TaskService tasks; private final AccessGuard guard;
    public TaskController(TaskService tasks,AccessGuard guard){this.tasks=tasks;this.guard=guard;}

    @GetMapping List<Map<String,Object>> list(@PathVariable String client,Principal u,@RequestParam(required=false) String creationId,
            @RequestParam(required=false) String status,@RequestParam(required=false) String type){
        guard.check(client,u.getName());
        return tasks.list(client,creationId,status,type).stream().map(tasks::view).toList();
    }
    @GetMapping("/{id}") Map<String,Object> get(@PathVariable String client,@PathVariable String id,Principal u){
        guard.check(client,u.getName());
        return tasks.view(tasks.get(client,id));
    }
    @PostMapping("/{id}/retry") ResponseEntity<Map<String,Object>> retry(@PathVariable String client,@PathVariable String id,Principal u){
        guard.check(client,u.getName());
        var t=tasks.retry(client,id);
        return ResponseEntity.accepted().body(tasks.view(t));
    }
    @PostMapping("/{id}/cancel") Map<String,Object> cancel(@PathVariable String client,@PathVariable String id,Principal u){
        guard.check(client,u.getName());
        return tasks.view(tasks.cancel(client,id));
    }
}
