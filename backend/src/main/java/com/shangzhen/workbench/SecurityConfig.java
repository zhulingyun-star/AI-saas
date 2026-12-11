package com.shangzhen.workbench;

import jakarta.servlet.http.*;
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
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.security.Principal;
import java.util.Map;

@Configuration
public class SecurityConfig {
    @Bean PasswordEncoder passwords() { return new BCryptPasswordEncoder(); }
    @Bean UserDetailsService users(Store s) {
        return name -> s.db.query("SELECT * FROM app_users WHERE username=?",(r,n)->User.withUsername(r.getString("username")).password(r.getString("password")).roles("USER").disabled("DISABLED".equals(r.getString("status"))).build(),name)
            .stream().findFirst().orElseThrow(()->new UsernameNotFoundException("账号或密码错误"));
    }
    @Bean AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder encoder) {
        var provider=new org.springframework.security.authentication.dao.DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }
    @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.csrf(c->c.csrfTokenRepository(new HttpSessionCsrfTokenRepository()))
            .authorizeHttpRequests(a->a.requestMatchers("/api/auth/csrf","/api/auth/login","/api/auth/register","/api/auth/me","/actuator/health","/error").permitAll().anyRequest().authenticated())
            .exceptionHandling(e->e.authenticationEntryPoint((req,res,ex)->{res.setStatus(401);res.setContentType("application/json;charset=UTF-8");res.getWriter().write("{\"message\":\"请先登录\"}");})
                .accessDeniedHandler((req,res,ex)->{res.setStatus(403);res.setContentType("application/json;charset=UTF-8");res.getWriter().write("{\"message\":\"请求校验失败，请刷新后重试\"}");}))
            .headers(h->h.contentTypeOptions(c->{}).frameOptions(f->f.deny()))
            .logout(l->l.logoutUrl("/api/auth/logout").logoutSuccessHandler((req,res,a)->res.setStatus(204)))
            .build();
    }
}

@RestController
@RequestMapping("/api/auth")
class AuthController {
    public record RegisterInput(@NotBlank @Size(max=20) String phone,@NotBlank @Size(max=200) String password,@Size(max=60) String displayName) {}
    private final AuthenticationManager auth; private final TeamService team; private final RegisterService registers;
    AuthController(AuthenticationManager auth,TeamService team,RegisterService registers) {this.auth=auth;this.team=team;this.registers=registers;}
    /** 自助注册：手机号即账号，事务内建号并创建空白专属空间；与 admin 和演示账号完全隔离 */
    @PostMapping("/register") Map<String,Object> register(@Valid @RequestBody RegisterInput in) {
        return registers.register(in.phone(),in.password(),in.displayName());
    }
    @GetMapping("/csrf") Map<String,String> csrf(CsrfToken token) { return Map.of("token",token.getToken(),"headerName",token.getHeaderName()); }
    @PostMapping("/login") Map<String,String> login(@Valid @RequestBody Models.Login login,HttpServletRequest req,HttpServletResponse res) {
        Authentication result=auth.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(login.username(),login.password()));
        if(req.getSession(false)!=null) req.changeSessionId();
        var context=SecurityContextHolder.createEmptyContext(); context.setAuthentication(result); SecurityContextHolder.setContext(context);
        new HttpSessionSecurityContextRepository().saveContext(context,req,res);
        team.loggedIn(result.getName());
        return Map.of("username",result.getName());
    }
    /** 当前账号：账号名、显示名、角色。没登录时回 204（不是 401），登录页探测登录状态不在浏览器里留报错 */
    @GetMapping("/me") org.springframework.http.ResponseEntity<Map<String,Object>> me(Principal user) {
        if(user==null) return org.springframework.http.ResponseEntity.noContent().build();
        return org.springframework.http.ResponseEntity.ok(team.me(user.getName()));
    }
}
