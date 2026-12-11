package com.shangzhen.workbench;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.security.Principal;
import java.util.*;

/**
 * 客户自己维护的两份清单：
 * 防串牌黑名单（知识库，广告用语检查会标出来）和热梗（参考视频页，人工维护，不接外部热榜）。
 * 改动权限和「客户知识」一样：管理员和项目负责人能改（见 RoleGuard）。
 */
@RestController
@RequestMapping("/api/clients/{client}")
public class KnowledgeController {
    private final Store s;private final KnowledgeService service;
    public KnowledgeController(Store s,KnowledgeService service){this.s=s;this.service=service;}
    public record WordInput(@NotBlank @Size(max=30) String word,@NotBlank String kind,@Size(max=200) String note) {}
    public record MemeInput(@NotBlank @Size(max=30) String name,@Size(max=300) String meaning,@Size(max=300) String fit,@Size(max=8) List<@Size(max=12) String> tags,@Min(0) int revision) {}

    @GetMapping("/guard-words") List<Map<String,Object>> words(Principal u,@PathVariable String client){s.access(client,u.getName());return service.words(client);}
    @PostMapping("/guard-words") Map<String,Object> addWord(Principal u,@PathVariable String client,@Valid @RequestBody WordInput in){s.access(client,u.getName());return service.addWord(client,u.getName(),in);}
    @DeleteMapping("/guard-words/{id}") void deleteWord(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());service.deleteWord(client,u.getName(),id);}

    @GetMapping("/memes") List<Map<String,Object>> memes(Principal u,@PathVariable String client){s.access(client,u.getName());return service.memes(client);}
    @PostMapping("/memes") Map<String,Object> addMeme(Principal u,@PathVariable String client,@Valid @RequestBody MemeInput in){s.access(client,u.getName());return service.saveMeme(client,u.getName(),null,in);}
    @PutMapping("/memes/{id}") Map<String,Object> saveMeme(Principal u,@PathVariable String client,@PathVariable String id,@Valid @RequestBody MemeInput in){s.access(client,u.getName());return service.saveMeme(client,u.getName(),id,in);}
    /** 爆款选片（人工收录；sample=true 的是演示示例，前端会标出来） */
    @GetMapping("/hot-picks") List<Map<String,Object>> hotPicks(Principal u,@PathVariable String client){
        s.access(client,u.getName());
        return s.db.query("SELECT id,title,source,heat,duration_sec,category,cover_asset_id,sample FROM client_hot_picks WHERE client_id=? ORDER BY sort_order,created_at",(r,n)->{
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("id",r.getString(1));m.put("title",r.getString(2));m.put("source",r.getString(3));m.put("heat",r.getInt(4));
            m.put("duration",r.getInt(5));m.put("category",r.getString(6));m.put("coverId",r.getString(7));m.put("sample",r.getBoolean(8));
            return m;
        },client);
    }
    @DeleteMapping("/memes/{id}") void deleteMeme(Principal u,@PathVariable String client,@PathVariable String id){s.access(client,u.getName());service.deleteMeme(client,u.getName(),id);}
}

@Service
class KnowledgeService {
    static final Map<String,String> KINDS=Map.of("PLATFORM","平台规则","BRAND","品牌规则","USER","团队自定");
    private final Store s;
    KnowledgeService(Store s){this.s=s;}

    // ---------- 防串牌黑名单 ----------
    List<Map<String,Object>> words(String client){
        return s.db.query("SELECT id,word,kind,note,created_by,created_at FROM client_guard_words WHERE client_id=? ORDER BY created_at",(r,n)->{
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("id",r.getString(1));m.put("word",r.getString(2));m.put("kind",r.getString(3));m.put("note",r.getString(4));
            m.put("createdBy",r.getString(5));m.put("createdAt",r.getTimestamp(6).toLocalDateTime().toString());
            return m;
        },client);
    }
    /** 只给广告用语检查用的词表 */
    /** 词表按长短排好，长的先匹配 */
    List<Map<String,String>> guardRules(String client){
        return s.db.query("SELECT word,kind,note FROM client_guard_words WHERE client_id=? ORDER BY LENGTH(word) DESC",(r,n)->Map.of("word",r.getString(1),"kind",r.getString(2),"note",r.getString(3)),client);
    }
    @Transactional Map<String,Object> addWord(String client,String user,KnowledgeController.WordInput in){
        String word=in.word().trim(),kind=in.kind().trim();
        if(word.length()<2) throw Store.bad("黑名单的词至少 2 个字，太短会误伤正常台词");
        if(!KINDS.containsKey(kind)) throw Store.bad("类别只能选平台规则、品牌规则或团队自定");
        if(s.db.queryForObject("SELECT COUNT(*) FROM client_guard_words WHERE client_id=? AND word=?",Integer.class,client,word)>0) throw Store.bad("「"+word+"」已经在黑名单里了");
        if(s.db.queryForObject("SELECT COUNT(*) FROM client_guard_words WHERE client_id=?",Integer.class,client)>=200) throw Store.bad("黑名单最多 200 个词");
        String id=Store.id();
        s.db.update("INSERT INTO client_guard_words(id,client_id,word,kind,note,created_by,created_at) VALUES(?,?,?,?,?,?,?)",id,client,word,kind,Objects.toString(in.note(),"").trim(),user,Store.now());
        s.audit(client,user,"加入防串牌黑名单",word);
        return words(client).stream().filter(m->m.get("id").equals(id)).findFirst().orElseThrow();
    }
    @Transactional void deleteWord(String client,String user,String id){
        List<String> w=s.db.queryForList("SELECT word FROM client_guard_words WHERE client_id=? AND id=?",String.class,client,id);
        if(w.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"这个词已经不在黑名单里了");
        s.db.update("DELETE FROM client_guard_words WHERE client_id=? AND id=?",client,id);
        s.audit(client,user,"移出防串牌黑名单",w.get(0));
    }

    // ---------- 热梗 ----------
    List<Map<String,Object>> memes(String client){
        return s.db.query("SELECT m.id,m.name,m.meaning,m.fit,m.tags,m.revision,m.created_by,m.updated_at,h.heat,h.trend_pct FROM client_hot_memes m LEFT JOIN client_meme_heat h ON h.meme_id=m.id WHERE m.client_id=? ORDER BY m.sort_order,m.created_at",(r,n)->{
            Map<String,Object> m=new LinkedHashMap<>();
            m.put("id",r.getString(1));m.put("name",r.getString(2));m.put("meaning",r.getString(3));m.put("fit",r.getString(4));
            String t=r.getString(5);m.put("tags",t.isBlank()?List.of():Arrays.asList(t.split("\\|")));
            m.put("revision",r.getInt(6));m.put("createdBy",r.getString(7));m.put("updatedAt",r.getTimestamp(8).toLocalDateTime().toString());
            // 热度和周环比（V20 client_meme_heat）；没有记录时不给，前端就不显示
            long heat=r.getLong(9);if(!r.wasNull()){m.put("heat",heat);m.put("trendPct",r.getBigDecimal(10));}
            return m;
        },client);
    }
    @Transactional Map<String,Object> saveMeme(String client,String user,String id,KnowledgeController.MemeInput in){
        String name=in.name().trim();
        List<String> tags=(in.tags()==null?List.<String>of():in.tags()).stream().map(t->t.replace("|","").trim()).filter(t->!t.isEmpty()).distinct().toList();
        String meaning=Objects.toString(in.meaning(),"").trim(),fit=Objects.toString(in.fit(),"").trim();
        Integer dup=s.db.queryForObject("SELECT COUNT(*) FROM client_hot_memes WHERE client_id=? AND name=? AND id<>?",Integer.class,client,name,id==null?"":id);
        if(dup>0) throw Store.bad("「"+name+"」已经在热梗里了");
        if(id==null){
            if(s.db.queryForObject("SELECT COUNT(*) FROM client_hot_memes WHERE client_id=?",Integer.class,client)>=50) throw Store.bad("热梗最多 50 条，先删掉过时的");
            id=Store.id();
            Integer order=s.db.queryForObject("SELECT COALESCE(MAX(sort_order),0)+1 FROM client_hot_memes WHERE client_id=?",Integer.class,client);
            s.db.update("INSERT INTO client_hot_memes(id,client_id,name,meaning,fit,tags,sort_order,revision,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,0,?,?,?)",
                id,client,name,meaning,fit,String.join("|",tags),order,user,Store.now(),Store.now());
            s.audit(client,user,"新增热梗",name);
        } else {
            int n=s.db.update("UPDATE client_hot_memes SET name=?,meaning=?,fit=?,tags=?,revision=revision+1,updated_at=? WHERE client_id=? AND id=? AND revision=?",
                name,meaning,fit,String.join("|",tags),Store.now(),client,id,in.revision());
            if(n==0) throw new ResponseStatusException(HttpStatus.CONFLICT,"这条热梗刚被别人改过，刷新后再改");
            s.audit(client,user,"修改热梗",name);
        }
        String key=id;
        return memes(client).stream().filter(m->m.get("id").equals(key)).findFirst().orElseThrow();
    }
    @Transactional void deleteMeme(String client,String user,String id){
        List<String> w=s.db.queryForList("SELECT name FROM client_hot_memes WHERE client_id=? AND id=?",String.class,client,id);
        if(w.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"这条热梗已经删掉了");
        s.db.update("DELETE FROM client_meme_heat WHERE client_id=? AND meme_id=?",client,id);
        s.db.update("DELETE FROM client_hot_memes WHERE client_id=? AND id=?",client,id);
        s.audit(client,user,"删除热梗",w.get(0));
    }
}
