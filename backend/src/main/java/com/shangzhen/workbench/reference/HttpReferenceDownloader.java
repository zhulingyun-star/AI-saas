package com.shangzhen.workbench.reference;

import org.springframework.stereotype.Component;
import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.time.Duration;

/** 仅允许 http/https、拒绝内网/回环地址、不跟随重定向，避免 SSRF。 */
@Component
class HttpReferenceDownloader implements ReferenceDownloader {
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NEVER).build();
    public Download fetch(String url) throws IOException {
        URI uri;
        try{uri=new URI(url.trim());}catch(URISyntaxException e){throw new IllegalArgumentException("链接格式无效");}
        String scheme=uri.getScheme();
        if(scheme==null||!(scheme.equalsIgnoreCase("http")||scheme.equalsIgnoreCase("https"))||uri.getHost()==null) throw new IllegalArgumentException("仅支持 http/https 链接");
        try{
            for(InetAddress a:InetAddress.getAllByName(uri.getHost()))
                if(a.isAnyLocalAddress()||a.isLoopbackAddress()||a.isSiteLocalAddress()||a.isLinkLocalAddress()||a.isMulticastAddress()) throw new IllegalArgumentException("不允许访问内网地址");
        }catch(UnknownHostException e){throw new IllegalArgumentException("无法解析链接域名");}
        try{
            HttpResponse<java.io.InputStream> res=http.send(HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(60)).GET().build(),HttpResponse.BodyHandlers.ofInputStream());
            if(res.statusCode()!=200){res.body().close();throw new IOException("下载失败 HTTP "+res.statusCode());}
            String mime=res.headers().firstValue("Content-Type").orElse("").split(";")[0].trim().toLowerCase();
            String path=uri.getPath()==null?"":uri.getPath();String name=path.substring(path.lastIndexOf('/')+1);
            return new Download(name.isBlank()?"参考片":name,mime,res.body());
        }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("下载被中断");}
    }
}
