package com.shangzhen.workbench.team;

import com.shangzhen.workbench.TeamService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import java.security.Principal;
import java.util.*;
import java.util.regex.Pattern;

/** 团队管理接口。看成员和工作负荷：团队里没停用的账号都能看；开通、改角色、改负责客户、停用、重设密码：只有管理员。 */
@RestController
@RequestMapping("/api/team")
public class TeamController {
    private final TeamService team;
    public TeamController(TeamService team){this.team=team;}
    public record CreateInput(@NotBlank @Size(max=60) String username,@NotBlank @Size(max=60) String displayName,@NotBlank String role,
        @NotNull @Size(max=200) List<String> clientIds,@NotBlank @Size(max=200) String password) {}
    public record UpdateInput(@NotBlank @Size(max=60) String displayName,@NotBlank String role,@NotNull @Size(max=200) List<String> clientIds,@Min(0) int revision) {}
    public record StatusInput(boolean enabled,@Min(0) int revision) {}
    public record PasswordInput(@NotBlank @Size(max=200) String password,@Min(0) int revision) {}
    public record OwnPasswordInput(@NotBlank @Size(max=200) String current,@NotBlank @Size(max=200) String next) {}

    @GetMapping("/members") Map<String,Object> members(Principal u){return team.members(u.getName());}
    @PostMapping("/members") Map<String,Object> create(Principal u,@Valid @RequestBody CreateInput in){return team.create(u.getName(),in);}
    @PutMapping("/members/{username}") Map<String,Object> update(Principal u,@PathVariable String username,@Valid @RequestBody UpdateInput in){return team.update(u.getName(),username,in);}
    @PutMapping("/members/{username}/status") Map<String,Object> status(Principal u,@PathVariable String username,@Valid @RequestBody StatusInput in){return team.setEnabled(u.getName(),username,in.enabled(),in.revision());}
    @PutMapping("/members/{username}/password") Map<String,Object> password(Principal u,@PathVariable String username,@Valid @RequestBody PasswordInput in){return team.resetPassword(u.getName(),username,in.password(),in.revision());}
    @PutMapping("/me/password") Map<String,String> own(Principal u,@Valid @RequestBody OwnPasswordInput in){team.changeOwnPassword(u.getName(),in.current(),in.next());return Map.of("status","ok");}
    @GetMapping("/events") List<Map<String,Object>> events(Principal u){return team.events(u.getName());}
    @GetMapping("/workload") Map<String,Object> workload(Principal u){return team.workload(u.getName());}
}
