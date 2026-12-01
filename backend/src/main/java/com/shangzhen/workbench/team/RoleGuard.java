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


/**
 * 按角色拦客户空间里的修改操作（查看不拦）。管理员、客户负责人不受限制；
 * 只读：什么都不能改；内容制作：不能审片、不能填或导入投放数据、不能管理千川账户和处理投放建议（/analytics 下的修改）、不能改客户知识；投手：不能改客户知识。
 * 也就是说：导入、账户管理、处理建议 = 管理员 / 客户负责人 / 投手；看板（GET）所有角色都能看。
 * 能不能进这个客户由各接口里的 Store.access 判断，这里只管角色。
 */
@Component
public class RoleGuard implements HandlerInterceptor {
    private static final Pattern REVIEW=Pattern.compile("^jobs/[^/]+/(verdict|reviews)$");
    private static final Pattern PERFORMANCE=Pattern.compile("^(jobs/[^/]+/performance(/.*)?|performance-imports(/.*)?|metrics/import)$");
    private static final Pattern ANALYTICS=Pattern.compile("^analytics(/.*)?$");
    private static final Pattern KNOWLEDGE=Pattern.compile("^presets(/.*)?$");
    private final TeamService team;
    public RoleGuard(TeamService team){this.team=team;}
    @Override public boolean preHandle(HttpServletRequest req,HttpServletResponse res,Object handler){
        String method=req.getMethod();
        if(method.equals("GET")||method.equals("HEAD")||method.equals("OPTIONS")) return true;
        Principal p=req.getUserPrincipal();
        if(p==null) return true;
        TeamService.Account a=team.account(p.getName());
        if(a==null) return true;
        if(a.disabled()) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"这个账号已停用，请联系管理员");
        String path=req.getRequestURI().substring(req.getContextPath().length());
        String rest=path.replaceFirst("^/api/clients/[^/]+/?","");
        String why=denied(a.role(),rest);
        if(why!=null) throw new ResponseStatusException(HttpStatus.FORBIDDEN,why);
        return true;
    }
    public static String denied(String role,String rest){
        return switch(Objects.toString(role,"")){
            case "VIEWER"->"只读账号只能查看，不能修改";
            case "MAKER"->REVIEW.matcher(rest).matches()?"内容制作不能审片，请让投手或客户负责人来审"
                :PERFORMANCE.matcher(rest).matches()?"内容制作只能查看投放数据，不能填写或导入"
                :ANALYTICS.matcher(rest).matches()?"内容制作只能看投流看板，不能导入、管理千川账户或处理投放建议"
                :KNOWLEDGE.matcher(rest).matches()?"客户知识只有管理员和客户负责人能改":null;
            case "BUYER"->KNOWLEDGE.matcher(rest).matches()?"客户知识只有管理员和客户负责人能改":null;
            default->null;
        };
    }
}

@Configuration
class RoleGuardConfig implements WebMvcConfigurer {
    private final RoleGuard guard;
    RoleGuardConfig(RoleGuard guard){this.guard=guard;}
    @Override public void addInterceptors(InterceptorRegistry registry){registry.addInterceptor(guard).addPathPatterns("/api/clients/*/**");}
}
