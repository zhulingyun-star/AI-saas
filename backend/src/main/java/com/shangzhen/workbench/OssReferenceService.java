package com.shangzhen.workbench;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * 给视频供应商用的商品参考图公网链接。配了 Megaviews 素材库令牌（app.storage-api.token）就传到素材库、取直链；
 * 否则传阿里云 OSS、取 24 小时签名链接。
 */
@Service
public class OssReferenceService {
    /** HTTP 日期，日固定两位。Java 自带的 RFC_1123_DATE_TIME 在每月 1–9 号会写成一位（"3 Dec"），OSS 不认，返回 403。 */
    static final DateTimeFormatter HTTP_DATE=DateTimeFormatter.ofPattern("EEE, dd MMM yyyy HH:mm:ss 'GMT'",Locale.US);
    private final String bucket,endpoint,id,secret;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).followRedirects(HttpClient.Redirect.NEVER).build();
    public OssReferenceService(@Value("${app.oss.bucket:}") String bucket,@Value("${app.oss.endpoint:}") String endpoint,@Value("${app.oss.access-key-id:}") String id,@Value("${app.oss.access-key-secret:}") String secret){this.bucket=bucket.trim();this.endpoint=endpoint.trim().replaceAll("/+$","");this.id=id.trim();this.secret=secret.trim();}
    @Value("${app.storage-api.base-url:https://assets.megaviews.top:8443/api/storage/v1}") String storageBase="";
    @Value("${app.storage-api.token:}") String storageToken="";
    @Value("${app.storage-api.folder:/guangyingyun/video-reference}") String storageFolder="/guangyingyun/video-reference";
    private final com.fasterxml.jackson.databind.ObjectMapper json=new com.fasterxml.jackson.databind.ObjectMapper();

    public boolean enabled(){return storageEnabled()||!bucket.isBlank()&&!endpoint.isBlank()&&!id.isBlank()&&!secret.isBlank();}
    boolean storageEnabled(){return storageToken!=null&&!storageToken.isBlank();}
    static String signature(String secret,String value) throws Exception {Mac mac=Mac.getInstance("HmacSHA1");mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8),"HmacSHA1"));return Base64.getEncoder().encodeToString(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));}
    private String base(){
        if(!enabled())throw Store.bad("OSS尚未配置，无法提供商品参考图链接");URI u=URI.create(endpoint);
        if(!"https".equals(u.getScheme())||u.getHost()==null||!u.getHost().endsWith(".aliyuncs.com")||u.getUserInfo()!=null||u.getPort()!=-1||!bucket.matches("[a-z0-9][a-z0-9-]{1,61}[a-z0-9]"))throw Store.bad("OSS端点须为阿里云HTTPS地址");
        return "https://"+(u.getHost().startsWith(bucket+".")?u.getHost():bucket+"."+u.getHost());
    }
    public String publish(String client,byte[] bytes) throws Exception {
        if(!client.matches("[a-zA-Z0-9-]{1,60}")||bytes.length==0||bytes.length>3*1024*1024)throw Store.bad("商品参考图无效");
        String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        if(storageEnabled()) return publishToStorage(client,hash,bytes);
        String object="ai-saas/video-reference/"+client+"/"+hash+".jpg",resource="/"+bucket+"/"+object;
        String date=OssReferenceService.HTTP_DATE.format(ZonedDateTime.now(ZoneOffset.UTC));String canonical="PUT\n\nimage/jpeg\n"+date+"\nx-oss-object-acl:private\n"+resource;
        HttpRequest put=HttpRequest.newBuilder(URI.create(base()+"/"+object)).timeout(Duration.ofSeconds(45)).header("Date",date).header("Content-Type","image/jpeg").header("x-oss-object-acl","private").header("Authorization","OSS "+id+":"+signature(secret,canonical)).PUT(HttpRequest.BodyPublishers.ofByteArray(bytes)).build();
        int status=http.send(put,HttpResponse.BodyHandlers.discarding()).statusCode();if(status<200||status>=300)throw new IllegalStateException("OSS上传失败（HTTP "+status+"），请核对存储配置；未提交视频生成");
        long expiry=Instant.now().getEpochSecond()+86400;String sig=signature(secret,"GET\n\n\n"+expiry+"\n"+resource);
        String url=base()+"/"+object+"?OSSAccessKeyId="+URLEncoder.encode(id,StandardCharsets.UTF_8)+"&Expires="+expiry+"&Signature="+URLEncoder.encode(sig,StandardCharsets.UTF_8);
        var check=http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(30)).header("Range","bytes=0-31").GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        if(check.statusCode()!=200&&check.statusCode()!=206||check.body().length<Math.min(32,bytes.length)||!Arrays.equals(Arrays.copyOf(check.body(),Math.min(32,bytes.length)),Arrays.copyOf(bytes,Math.min(32,bytes.length))))throw new IllegalStateException("OSS参考图链接验证失败，未提交视频生成");
        return url;
    }

    // ---- Megaviews 素材库：POST /uploads 分片直传 R2 → 合并 → 回调确认 → POST /links 取直链 ----
    private String publishToStorage(String client,String hash,byte[] bytes) throws Exception {
        String dir=storageFolder.replaceAll("/+$","")+"/"+client,path=dir+"/"+hash+".jpg";
        // 同一张图传过就直接复用。不能拿 /links 试探：文件不存在时它回 503「暂不可用」而不是 404，要先列目录
        String url=exists(dir,hash+".jpg")?link(path):null;
        if(url==null){
            folders(dir);
            var session=storage("POST","/uploads",Map.of("path",path,"size",bytes.length,"content_type","image/jpeg"));
            if(session.status()>=300)throw new IllegalStateException("素材库上传失败（创建上传 HTTP "+session.status()+"），未提交视频生成");
            var s=json.readTree(session.body());int chunk=Math.max(1,s.path("chunk_size").asInt(bytes.length));
            List<String> etags=new ArrayList<>();int i=0;
            for(var u:s.path("upload_urls")){
                byte[] part=Arrays.copyOfRange(bytes,Math.min(bytes.length,i*chunk),Math.min(bytes.length,(i+1)*chunk));i++;
                var put=http.send(HttpRequest.newBuilder(URI.create(u.asText())).timeout(Duration.ofSeconds(60)).PUT(HttpRequest.BodyPublishers.ofByteArray(part)).build(),HttpResponse.BodyHandlers.discarding());
                String etag=put.headers().firstValue("ETag").orElse("");
                if(put.statusCode()!=200||etag.isBlank())throw new IllegalStateException("素材库上传失败（分片 "+i+" HTTP "+put.statusCode()+"），未提交视频生成");
                etags.add(etag);
            }
            if(etags.isEmpty())throw new IllegalStateException("素材库上传失败（没有上传地址），未提交视频生成");
            StringBuilder xml=new StringBuilder("<CompleteMultipartUpload>");
            for(int n=0;n<etags.size();n++)xml.append("<Part><PartNumber>").append(n+1).append("</PartNumber><ETag>").append(etags.get(n).replace("&","&amp;").replace("<","&lt;")).append("</ETag></Part>");
            xml.append("</CompleteMultipartUpload>");
            var done=http.send(HttpRequest.newBuilder(URI.create(s.path("complete_url").asText())).timeout(Duration.ofSeconds(60)).header("Content-Type","application/xml").POST(HttpRequest.BodyPublishers.ofString(xml.toString())).build(),HttpResponse.BodyHandlers.ofString());
            if(done.statusCode()!=200||done.body().contains("<Error"))throw new IllegalStateException("素材库上传失败（合并分片 HTTP "+done.statusCode()+"），未提交视频生成");
            var callback=http.send(HttpRequest.newBuilder(URI.create(s.path("callback_url").asText())).timeout(Duration.ofSeconds(30)).GET().build(),HttpResponse.BodyHandlers.ofString());
            if(callback.statusCode()!=200||json.readTree(callback.body()).path("code").asInt(-1)!=0)throw new IllegalStateException("素材库上传失败（确认上传 HTTP "+callback.statusCode()+"），未提交视频生成");
            url=link(path);
            if(url==null)throw new IllegalStateException("素材库上传后没能生成直链，未提交视频生成");
        }
        // 直链会 302 到 R2 的临时签名地址（约 1 小时有效）；有的模型上游拉图不跟随跳转，所以交给模型的是跳转后的地址。
        // 每次提交都重新取，生成失败改用下一个模型时也会重新取，不会用到过期地址。
        URI u=resolve(URI.create(url));
        var check=http.send(HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(30)).header("Range","bytes=0-31").GET().build(),HttpResponse.BodyHandlers.ofByteArray());
        int n=Math.min(32,bytes.length);
        if(check.statusCode()!=200&&check.statusCode()!=206||check.body().length<n||!Arrays.equals(Arrays.copyOf(check.body(),n),Arrays.copyOf(bytes,n)))throw new IllegalStateException("素材库直链读回内容不一致，未提交视频生成");
        return u.toString();
    }
    /** 跟随最多 3 次跳转，返回最终地址；只接受 https。 */
    private URI resolve(URI u) throws Exception {
        for(int i=0;i<4;i++){
            if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null)throw new IllegalStateException("素材库返回的直链无效，未提交视频生成");
            // 用 GET：素材库直链对 HEAD 直接回 200，只有 GET 才 302 到 R2
            var r=http.send(HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(30)).header("Range","bytes=0-0").GET().build(),HttpResponse.BodyHandlers.discarding());
            if(r.statusCode()<300||r.statusCode()>=400)return u;
            String next=r.headers().firstValue("Location").orElse("");
            if(next.isBlank())throw new IllegalStateException("素材库直链跳转缺少目标地址，未提交视频生成");
            u=u.resolve(next);
        }
        throw new IllegalStateException("素材库直链跳转次数过多，未提交视频生成");
    }
    /** 目录里有没有这个文件（目录不存在算没有）。列表分页，每页最多 50 条。 */
    private boolean exists(String dir,String name) throws Exception {
        String token="";
        for(int page=0;page<200;page++){
            String q="/files?path="+URLEncoder.encode(dir,StandardCharsets.UTF_8)+(token.isBlank()?"&page="+page:"&next_token="+URLEncoder.encode(token,StandardCharsets.UTF_8));
            var r=storage("GET",q,null);
            if(r.status()==404)return false;
            if(r.status()==401||r.status()==403)throw new IllegalStateException("素材库令牌无效或已过期（HTTP "+r.status()+"），未提交视频生成");
            if(r.status()!=200)throw new IllegalStateException("素材库暂时不可用（列目录 HTTP "+r.status()+"），未提交视频生成");
            var root=json.readTree(r.body());var files=root.path("files");
            for(var f:files)if(name.equals(f.path("name").asText())&&f.path("type").asInt(0)==0)return true;
            token=root.path("pagination").path("next_token").asText("");
            int seen=(page+1)*Math.max(1,root.path("pagination").path("page_size").asInt(50));
            if(files.isEmpty()||token.isBlank()&&seen>=root.path("pagination").path("total_items").asInt(0))return false;
        }
        return false;
    }
    /** 生成直链。只对确定存在的文件调用（不存在时网关回 503）。 */
    private String link(String path) throws Exception {
        var r=storage("POST","/links",Map.of("path",path));
        if(r.status()==200||r.status()==201){String url=json.readTree(r.body()).path("url").asText("");return url.isBlank()?null:url;}
        if(r.status()==401||r.status()==403)throw new IllegalStateException("素材库令牌无效或已过期（HTTP "+r.status()+"），未提交视频生成");
        if(r.status()>=500)throw new IllegalStateException("素材库暂时不可用（HTTP "+r.status()+"），未提交视频生成");
        return null;
    }
    private void folders(String dir) throws Exception {
        StringBuilder p=new StringBuilder();
        for(String part:dir.split("/")){if(part.isBlank())continue;p.append('/').append(part);storage("POST","/folders",Map.of("path",p.toString()));}
    }
    private record Reply(int status,String body){}
    private Reply storage(String method,String path,Object body) throws Exception {
        var r=http.send(HttpRequest.newBuilder(URI.create(storageBase.replaceAll("/+$","")+path)).timeout(Duration.ofSeconds(30))
            .header("Authorization","Bearer "+storageToken).header("Content-Type","application/json")
            .method(method,body==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),HttpResponse.BodyHandlers.ofString());
        return new Reply(r.statusCode(),r.body());
    }
}
