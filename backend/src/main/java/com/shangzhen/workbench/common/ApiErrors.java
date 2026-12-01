package com.shangzhen.workbench.common;

import org.springframework.http.*;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.dao.DataIntegrityViolationException;
import java.util.LinkedHashMap;
import java.util.Map;

/** 统一错误体：{code, message, details?}。code 为大写蛇形；message 保持原中文提示，兼容旧前端。 */
@RestControllerAdvice
public class ApiErrors {
    /** 构造错误体，供过滤器等非 MVC 位置复用。 */
    public static Map<String,Object> body(String code,String message,Map<String,Object> details) {
        var m=new LinkedHashMap<String,Object>(); m.put("code",code); m.put("message",message);
        if(details!=null&&!details.isEmpty()) m.put("details",details);
        return m;
    }
    public static String codeFor(int status) {
        return switch(status){
            case 400->"VALIDATION_FAILED"; case 401->"UNAUTHORIZED"; case 403->"FORBIDDEN"; case 404->"NOT_FOUND";
            case 409->"CONFLICT"; case 413->"PAYLOAD_TOO_LARGE"; case 501->"FEATURE_RESERVED"; case 502->"UPSTREAM_FAILED";
            case 503->"SERVICE_UNAVAILABLE"; default->status>=500?"INTERNAL_ERROR":"REQUEST_FAILED";
        };
    }
    @ExceptionHandler(ApiException.class) ResponseEntity<?> api(ApiException e) { return ResponseEntity.status(e.status()).body(body(e.code(),e.getMessage(),e.details())); }
    @ExceptionHandler(ResponseStatusException.class) ResponseEntity<?> status(ResponseStatusException e) { return ResponseEntity.status(e.getStatusCode()).body(body(codeFor(e.getStatusCode().value()),e.getReason()==null?"请求失败":e.getReason(),null)); }
    @ExceptionHandler(AuthenticationException.class) ResponseEntity<?> auth() { return ResponseEntity.status(401).body(body("UNAUTHORIZED","账号或密码错误",null)); }
    @ExceptionHandler(MethodArgumentNotValidException.class) ResponseEntity<?> validation(MethodArgumentNotValidException e) {
        return ResponseEntity.badRequest().body(body("VALIDATION_FAILED",e.getBindingResult().getFieldErrors().stream().map(f->f.getField()+" "+f.getDefaultMessage()).findFirst().orElse("参数不合法"),null));
    }
    @ExceptionHandler(MaxUploadSizeExceededException.class) ResponseEntity<?> upload() {return ResponseEntity.status(413).body(body("PAYLOAD_TOO_LARGE","文件不得超过 100MB",null));}
    @ExceptionHandler({IllegalArgumentException.class,org.springframework.http.converter.HttpMessageNotReadableException.class}) ResponseEntity<?> bad() {return ResponseEntity.badRequest().body(body("VALIDATION_FAILED","请求参数或文件格式不正确",null));}
    @ExceptionHandler(DataIntegrityViolationException.class) ResponseEntity<?> conflict() {return ResponseEntity.status(409).body(body("REVISION_CONFLICT","数据已被其他操作修改，请刷新后重试",null));}
}
