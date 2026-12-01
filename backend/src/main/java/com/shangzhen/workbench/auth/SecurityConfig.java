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

@Configuration
public class SecurityConfig {
    private static String json(String code,String message){
        try{return new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(ApiErrors.body(code,message,null));}catch(Exception e){throw new IllegalStateException(e);}
    }
    @Bean PasswordEncoder passwords() { return new BCryptPasswordEncoder(); }
    @Bean UserDetailsService users(JdbcTemplate db) {
        return name -> db.query("SELECT * FROM app_users WHERE username=?",(r,n)->User.withUsername(r.getString("username")).password(r.getString("password")).roles("USER").disabled("DISABLED".equals(r.getString("status"))).build(),name)
            .stream().findFirst().orElseThrow(()->new UsernameNotFoundException("账号或密码错误"));
    }
    @Bean AuthenticationManager authenticationManager(UserDetailsService users, PasswordEncoder encoder) {
        var provider=new org.springframework.security.authentication.dao.DaoAuthenticationProvider(users);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }
    @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.csrf(c->c.csrfTokenRepository(new HttpSessionCsrfTokenRepository()))
            .authorizeHttpRequests(a->a.requestMatchers("/api/auth/csrf","/api/auth/login","/actuator/health","/error").permitAll().anyRequest().authenticated())
            .exceptionHandling(e->e.authenticationEntryPoint((req,res,ex)->{res.setStatus(401);res.setContentType("application/json;charset=UTF-8");res.getWriter().write(json("UNAUTHORIZED","请先登录"));})
                .accessDeniedHandler((req,res,ex)->{res.setStatus(403);res.setContentType("application/json;charset=UTF-8");res.getWriter().write(json("FORBIDDEN","请求校验失败，请刷新后重试"));}))
            .headers(h->h.contentTypeOptions(c->{}).frameOptions(f->f.deny()))
            .logout(l->l.logoutUrl("/api/auth/logout").logoutSuccessHandler((req,res,a)->res.setStatus(204)))
            .build();
    }
}
