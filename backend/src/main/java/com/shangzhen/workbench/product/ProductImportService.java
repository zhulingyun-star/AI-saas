package com.shangzhen.workbench.product;

import com.shangzhen.workbench.MediaService;
import com.shangzhen.workbench.common.ApiException;
import com.shangzhen.workbench.generation.task.TaskContext;
import com.shangzhen.workbench.generation.task.TaskFatalException;
import com.shangzhen.workbench.generation.task.TaskHandler;
import com.shangzhen.workbench.generation.task.TaskService;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** 商品批量导入：CSV（SPU 列 + SKU 列，按 SPU 名聚合）+ 可选素材 zip（文件名匹配 SKU 编码）。以异步任务执行。 */
@Component
public class ProductImportService implements TaskHandler {
    public static final String TYPE="PRODUCT_IMPORT";
    static final int MAX_ROWS=2000, MAX_CSV=2*1024*1024;
    private static final Map<String,String> HEADERS=new HashMap<>();
    static {
        alias("spu","spu","spu名称","商品名称","商品");alias("category","category","品类");alias("brand","brand","品牌");alias("shop","shop","店铺");
        alias("skuCode","skucode","sku","sku编码","sku编号");alias("skuName","skuname","sku名称");alias("spec","spec","规格");
        alias("sellingPoints","sellingpoints","卖点");alias("listPrice","listprice","标价");alias("promoPrice","promoprice","促销价");
    }
    private static void alias(String key,String... names){for(String n:names) HEADERS.put(n,key);}

    private final TaskService tasks; private final ProductService products; private final DossierService dossiers; private final MediaService media; private final Path storage;
    public ProductImportService(TaskService tasks,ProductService products,DossierService dossiers,MediaService media,@Value("${app.storage}") String storage){
        this.tasks=tasks;this.products=products;this.dossiers=dossiers;this.media=media;this.storage=Path.of(storage).toAbsolutePath().normalize();
    }
    @Override public String type(){return TYPE;}

    /** 受理导入：校验表格后入队，返回 taskId。 */
    public String start(String client,String user,MultipartFile table,MultipartFile assets) throws IOException {
        String name=Objects.toString(table.getOriginalFilename(),"").toLowerCase(Locale.ROOT);
        if(name.endsWith(".xlsx")||name.endsWith(".xls")) throw ApiException.validation("暂仅支持 CSV 表格，请将 Excel 另存为 CSV（UTF-8）后导入");
        if(table.isEmpty()||table.getSize()>MAX_CSV) throw ApiException.validation("表格为空或超过 2MB");
        String csv=new String(table.getBytes(),StandardCharsets.UTF_8);
        parse(csv);
        var payload=new LinkedHashMap<String,Object>();payload.put("csv",csv);payload.put("user",user);
        if(assets!=null&&!assets.isEmpty()){
            Path dir=storage.resolve("imports");Files.createDirectories(dir);
            Path zip=dir.resolve(UUID.randomUUID()+".zip");assets.transferTo(zip);payload.put("zip",zip.toString());
        }
        return tasks.enqueue(client,TYPE,null,payload,1);
    }

    record Row(int line,Map<String,String> v) {}
    static List<Row> parse(String csv){
        if(csv.startsWith("\uFEFF")) csv=csv.substring(1);
        try(CSVParser p=CSVFormat.DEFAULT.builder().setHeader().setSkipHeaderRecord(true).setIgnoreEmptyLines(true).setTrim(true).get().parse(new StringReader(csv))){
            var cols=new HashMap<String,String>();
            for(String h:p.getHeaderNames()){String k=HEADERS.get(h.trim().toLowerCase(Locale.ROOT));if(k!=null) cols.put(k,h);}
            if(!cols.containsKey("spu")) throw ApiException.validation("表格缺少 SPU 名称列（SPU / SPU名称 / 商品名称）");
            var rows=new ArrayList<Row>();
            for(CSVRecord r:p){
                if(rows.size()>=MAX_ROWS) throw ApiException.validation("一次最多导入 "+MAX_ROWS+" 行");
                var v=new HashMap<String,String>();
                cols.forEach((k,h)->v.put(k,r.isSet(h)?r.get(h):""));
                rows.add(new Row((int)r.getRecordNumber()+1,v));
            }
            return rows;
        }catch(IOException|IllegalArgumentException e){throw ApiException.validation("表格无法解析，请确认是 UTF-8 编码的 CSV");}
    }

    @Override public Map<String,Object> run(TaskContext ctx) throws Exception {
        var t=ctx.task();var payload=ctx.payload();String client=t.clientId(),user=String.valueOf(payload.get("user"));
        var rows=parse(String.valueOf(payload.get("csv")));
        int spus=0,skus=0;var errors=new ArrayList<Map<String,Object>>();
        var spuIds=new LinkedHashMap<String,String>();var skuBySpuCode=new LinkedHashMap<String,String[]>();
        int i=0;
        for(Row r:rows){
            if(ctx.canceled()) break;
            ctx.progress(Math.min(70,++i*70/Math.max(1,rows.size())),"导入第 "+r.line()+" 行");
            try{
                String spuName=r.v().getOrDefault("spu","").trim();
                if(spuName.isEmpty()) throw ApiException.validation("SPU 名称为空");
                String spuId=spuIds.get(spuName);
                String code=r.v().getOrDefault("skuCode","").trim();
                var price=new LinkedHashMap<String,Object>();
                if(!r.v().getOrDefault("listPrice","").isBlank()) price.put("list",r.v().get("listPrice"));
                if(!r.v().getOrDefault("promoPrice","").isBlank()) price.put("promo",r.v().get("promoPrice"));
                var facts=new LinkedHashMap<String,Object>();facts.put("price",price);
                String sp=r.v().getOrDefault("sellingPoints","");
                facts.put("sellingPoints",sp.isBlank()?List.of():Arrays.stream(sp.split("[;；|]")).map(String::trim).filter(s->!s.isEmpty()).toList());
                if(spuId==null){
                    var existing=products.findSpuByName(client,spuName);
                    if(existing.isPresent()) spuId=existing.get();
                    else{
                        var d=products.createSpuNoAnalyze(client,new ProductService.SpuInput(spuName,r.v().get("category"),r.v().get("brand"),r.v().get("shop"),null,null,
                            List.of(new ProductService.SkuInput(code.isEmpty()?null:code,r.v().getOrDefault("skuName","").isBlank()?spuName:r.v().get("skuName"),r.v().get("spec"),facts))));
                        spuId=(String)d.get("id");spus++;skus++;spuIds.put(spuName,spuId);
                        if(!code.isEmpty()) skuBySpuCode.put(code.toLowerCase(Locale.ROOT),new String[]{spuId,spuName,code});
                        else for(var k:(List<?>)d.get("skus")){var c=((Map<?,?>)k).get("skuCode").toString();skuBySpuCode.put(c.toLowerCase(Locale.ROOT),new String[]{spuId,spuName,c});}
                        continue;
                    }
                    spuIds.put(spuName,spuId);
                }
                if(!code.isEmpty()&&products.findSkuByCode(client,code).isPresent()) throw ApiException.conflict("CONFLICT","SKU 编码已存在："+code);
                var k=products.createSku(client,spuId,new ProductService.SkuInput(code.isEmpty()?null:code,r.v().getOrDefault("skuName","").isBlank()?spuName:r.v().get("skuName"),r.v().get("spec"),facts));
                skus++;skuBySpuCode.put(k.get("skuCode").toString().toLowerCase(Locale.ROOT),new String[]{spuId,spuName,k.get("skuCode").toString()});
            }catch(ApiException e){errors.add(Map.of("row",r.line(),"message",e.getMessage()));}
        }
        int uploaded=0;
        if(payload.get("zip") instanceof String zip){
            ctx.progress(80,"导入素材");
            try{uploaded=importAssets(client,user,Path.of(zip),skuBySpuCode,errors);}finally{Files.deleteIfExists(Path.of(zip));}
        }
        // 导入后对有主图的 SPU 触发解析
        for(String id:new LinkedHashSet<>(spuIds.values())) if(products.hasCover(client,id)) try{dossiers.startAnalysis(client,DossierService.SPU,id);}catch(ApiException ignored){}
        if(rows.isEmpty()) throw new TaskFatalException("EMPTY_TABLE","表格没有数据行");
        var result=new LinkedHashMap<String,Object>();result.put("spusCreated",spus);result.put("skusCreated",skus);result.put("assetsUploaded",uploaded);result.put("errors",errors);
        return result;
    }

    private int importAssets(String client,String user,Path zip,Map<String,String[]> skus,List<Map<String,Object>> errors) throws IOException {
        int n=0,entries=0;
        try(ZipInputStream in=new ZipInputStream(Files.newInputStream(zip),StandardCharsets.UTF_8)){
            ZipEntry e;
            while((e=in.getNextEntry())!=null){
                if(e.isDirectory()) continue;
                if(++entries>200){errors.add(Map.of("row",0,"message","素材 zip 最多处理 200 个文件"));break;}
                String file=e.getName().replace('\\','/');file=file.substring(file.lastIndexOf('/')+1);
                if(file.startsWith(".")||file.isEmpty()) continue;
                String base=file.contains(".")?file.substring(0,file.lastIndexOf('.')):file;
                String ext=file.contains(".")?file.substring(file.lastIndexOf('.')+1).toLowerCase(Locale.ROOT):"";
                String mime=switch(ext){case "jpg","jpeg"->"image/jpeg";case "png"->"image/png";case "webp"->"image/webp";case "mp4"->"video/mp4";default->null;};
                byte[] data=in.readNBytes(20*1024*1024+1);
                if(mime==null||data.length>20*1024*1024){errors.add(Map.of("row",0,"message","素材已跳过（格式或大小不支持）："+file));continue;}
                String[] hit=skus.get(base.toLowerCase(Locale.ROOT));
                if(hit==null) hit=skus.get(base.replaceAll("[_-]\\d+$","").toLowerCase(Locale.ROOT));
                if(hit==null){errors.add(Map.of("row",0,"message","素材未匹配到 SKU 编码："+file));continue;}
                String group=products.ensureGroup(client,hit[0]);
                var asset=media.upload(client,user,"PRODUCT",hit[2],"",hit[1],group,new Bytes(file,mime,data));
                products.setCoverIfAbsent(client,hit[0],asset.id());n++;
            }
        }
        return n;
    }
    private record Bytes(String name,String mime,byte[] data) implements MultipartFile {
        public String getName(){return "file";}
        public String getOriginalFilename(){return name;}
        public String getContentType(){return mime;}
        public boolean isEmpty(){return data.length==0;}
        public long getSize(){return data.length;}
        public byte[] getBytes(){return data;}
        public InputStream getInputStream(){return new ByteArrayInputStream(data);}
        public void transferTo(File dest) throws IOException {Files.write(dest.toPath(),data);}
    }
}
