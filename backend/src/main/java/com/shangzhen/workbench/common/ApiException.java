package com.shangzhen.workbench.common;

import org.springframework.http.HttpStatus;
import java.util.Map;

/** 带业务错误码的异常，统一渲染为 {code,message,details?}。 */
public class ApiException extends RuntimeException {
    private final HttpStatus status; private final String code; private final Map<String,Object> details;
    public ApiException(HttpStatus status,String code,String message){this(status,code,message,null);}
    public ApiException(HttpStatus status,String code,String message,Map<String,Object> details){super(message);this.status=status;this.code=code;this.details=details;}
    public HttpStatus status(){return status;}
    public String code(){return code;}
    public Map<String,Object> details(){return details;}
    public static ApiException notFound(String message){return new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND",message);}
    public static ApiException validation(String message){return new ApiException(HttpStatus.BAD_REQUEST,"VALIDATION_FAILED",message);}
    public static ApiException conflict(String code,String message){return new ApiException(HttpStatus.CONFLICT,code,message);}
    public static ApiException reserved(String message){return new ApiException(HttpStatus.NOT_IMPLEMENTED,"FEATURE_RESERVED",message);}
}
