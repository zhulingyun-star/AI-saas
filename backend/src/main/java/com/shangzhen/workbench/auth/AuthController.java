package com.shangzhen.workbench.auth;

import com.shangzhen.workbench.Models;
import com.shangzhen.workbench.TeamService;
import com.shangzhen.workbench.common.ApiErrors;
import jakarta.servlet.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.context.annotation.*;
import org.springframework.security.authentication.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.*;
import org.springframework.security.core.context.*;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.*;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthenticationManager auth; private final TeamService team;
    public AuthController(AuthenticationManager auth,TeamService team) {this.auth=auth;this.team=team;}
    @GetMapping("/csrf") Map<String,String> csrf(CsrfToken token) { return Map.of("token",token.getToken(),"headerName",token.getHeaderName()); }
    @PostMapping("/login") Map<String,String> login(@Valid @RequestBody Models.Login login,HttpServletRequest req,HttpServletResponse res) {
        Authentication result=auth.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(login.username(),login.password()));
        if(req.getSession(false)!=null) req.changeSessionId();
        var context=SecurityContextHolder.createEmptyContext(); context.setAuthentication(result); SecurityContextHolder.setContext(context);
        new HttpSessionSecurityContextRepository().saveContext(context,req,res);
        team.loggedIn(result.getName());
        return Map.of("username",result.getName());
    }
    /** 当前账号：账号名、显示名、角色。界面右上角和团队管理用 */
    @GetMapping("/me") Map<String,Object> me(Principal user) { return team.me(user.getName()); }
}
