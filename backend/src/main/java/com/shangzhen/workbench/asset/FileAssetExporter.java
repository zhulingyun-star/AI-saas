package com.shangzhen.workbench.asset;

import org.springframework.stereotype.Component;
import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

@Component
class FileAssetExporter implements AssetExporter {
    public String format(){return "FILE";}
    public Result export(List<Source> sources,boolean forceZip,Path workDir) throws IOException {
        if(sources.isEmpty()) throw new IllegalArgumentException("没有可导出的素材");
        if(sources.size()==1&&!forceZip){Source s=sources.get(0);return new Result(s.path(),s.name(),s.mime(),false);}
        Files.createDirectories(workDir);
        Path zip=Files.createTempFile(workDir,"export-",".zip");
        Set<String> used=new HashSet<>();
        try(ZipOutputStream out=new ZipOutputStream(Files.newOutputStream(zip),java.nio.charset.StandardCharsets.UTF_8)){
            for(Source s:sources){
                String name=unique(safe(s.name()),used);
                out.putNextEntry(new ZipEntry(name));Files.copy(s.path(),out);out.closeEntry();
            }
        }
        return new Result(zip,"assets.zip","application/zip",true);
    }
    private static String safe(String n){String x=n==null?"":n.replace((char)92,(char)47);x=x.substring(x.lastIndexOf('/')+1);return x.isBlank()?"asset":x;}
    private static String unique(String name,Set<String> used){
        String n=name;int i=1;int dot=name.lastIndexOf('.');
        while(!used.add(n)){String base=dot>0?name.substring(0,dot):name,ext=dot>0?name.substring(dot):"";n=base+" ("+(i++)+")"+ext;}
        return n;
    }
}
