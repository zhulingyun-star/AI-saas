package com.shangzhen.workbench;

import org.springframework.http.*;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.InternalAuthenticationServiceException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.dao.DataIntegrityViolationException;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@RestControllerAdvice
public class ApiErrors {
    private static final Logger log = LoggerFactory.getLogger(ApiErrors.class);
    @ExceptionHandler(ResponseStatusException.class) ResponseEntity<?> status(ResponseStatusException e) { return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason()==null?"请求失败":e.getReason())); }
    /** 停用账号单独提示（含被 InternalAuthenticationServiceException 包裹的情况），其余登录失败统一口径 */
    @ExceptionHandler({DisabledException.class, InternalAuthenticationServiceException.class}) ResponseEntity<?> disabled(AuthenticationException e) {
        Throwable c = e instanceof InternalAuthenticationServiceException && e.getCause() != null ? e.getCause() : e;
        if (c instanceof DisabledException) return ResponseEntity.status(401).body(Map.of("message", "这个账号已停用，请联系管理员"));
        return ResponseEntity.status(401).body(Map.of("message", "账号或密码错误"));
    }
    @ExceptionHandler(AuthenticationException.class) ResponseEntity<?> auth() { return ResponseEntity.status(401).body(Map.of("message","账号或密码错误")); }
    @ExceptionHandler(MethodArgumentNotValidException.class) ResponseEntity<?> validation(MethodArgumentNotValidException e) {
        return ResponseEntity.badRequest().body(Map.of("message",e.getBindingResult().getFieldErrors().stream().map(f->f.getField()+" "+f.getDefaultMessage()).findFirst().orElse("参数不合法")));
    }
    @ExceptionHandler(MaxUploadSizeExceededException.class) ResponseEntity<?> upload() {return ResponseEntity.status(413).body(Map.of("message","文件不得超过 100MB"));}
    /** 兜底：未覆盖异常统一 500，不向前端泄露内部细节 */
    @ExceptionHandler(Exception.class) ResponseEntity<?> unknown(Exception e) {
        log.error("Unhandled API error", e);
        return ResponseEntity.status(500).body(Map.of("message", "服务暂时异常，请稍后重试"));
    }
    @ExceptionHandler({IllegalArgumentException.class,org.springframework.http.converter.HttpMessageNotReadableException.class}) ResponseEntity<?> bad() {return ResponseEntity.badRequest().body(Map.of("message","请求参数或文件格式不正确"));}
    @ExceptionHandler(DataIntegrityViolationException.class) ResponseEntity<?> conflict() {return ResponseEntity.status(409).body(Map.of("message","数据已被其他操作修改，请刷新后重试"));}
}
