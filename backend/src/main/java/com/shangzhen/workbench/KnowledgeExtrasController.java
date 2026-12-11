package com.shangzhen.workbench;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Principal;
import java.util.*;
import java.util.HexFormat;

/**
 * 知识库扩展（V19）：原文档、AI 问答（真实检索当前客户规则/黑名单/热梗并落日志）、
 * 知识图谱（真实数据节点边）、客户 API 密钥（库内只存 SHA-256 摘要与前缀，全文只在创建时返回一次）。
 */
@RestController
@RequestMapping("/api/clients/{client}/knowledge")
public class KnowledgeExtrasController {
    private final Store s; private final BillingService billing;
    public KnowledgeExtrasController(Store s, BillingService billing) { this.s = s; this.billing = billing; }

    // ---------- 原文档 ----------
    public record DocInput(@NotBlank @Size(max = 200) String name, @NotBlank @Size(max = 10000) String content) {}

    @GetMapping("/documents")
    List<Map<String, Object>> documents(Principal u, @PathVariable String client) {
        s.access(client, u.getName());
        return s.db.query("SELECT id,name,size_bytes,created_by,created_at FROM knowledge_documents WHERE client_id=? ORDER BY created_at DESC",
                (rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getString(1)); m.put("name", rs.getString(2)); m.put("sizeBytes", rs.getLong(3));
                    m.put("by", rs.getString(4)); m.put("at", String.valueOf(rs.getTimestamp(5)));
                    return m;
                }, client);
    }

    @PostMapping("/documents")
    Map<String, Object> addDocument(Principal u, @PathVariable String client, @Valid @RequestBody DocInput in) {
        s.access(client, u.getName());
        String id = Store.id();
        String content = in.content().trim();
        s.db.update("INSERT INTO knowledge_documents VALUES(?,?,?,?,?,?,?)", id, client, in.name().trim(), content, content.length(), u.getName(), Store.now());
        s.audit(client, u.getName(), "上传原文档", in.name().trim());
        return Map.of("id", id);
    }

    @GetMapping("/documents/{id}")
    Map<String, Object> document(Principal u, @PathVariable String client, @PathVariable String id) {
        s.access(client, u.getName());
        List<Map<String, Object>> rows = s.db.queryForList("SELECT name,content FROM knowledge_documents WHERE client_id=? AND id=?", client, id);
        if (rows.isEmpty()) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "没有找到这条记录");
        return rows.get(0);
    }

    @DeleteMapping("/documents/{id}")
    void deleteDocument(Principal u, @PathVariable String client, @PathVariable String id) {
        s.access(client, u.getName());
        if (s.db.update("DELETE FROM knowledge_documents WHERE client_id=? AND id=?", client, id) == 0) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "没有找到这条记录");
    }

    // ---------- AI 问答（真实检索，落日志） ----------
    public record AskInput(@NotBlank @Size(max = 500) String question) {}

    @PostMapping("/ask")
    Map<String, Object> ask(Principal u, @PathVariable String client, @Valid @RequestBody AskInput in) {
        s.access(client, u.getName());
        long t0 = System.currentTimeMillis();
        String q = in.question().trim();
        String needle = q.toLowerCase(Locale.ROOT);
        List<String> found = new ArrayList<>();
        List<String> hitRules = new ArrayList<>();
        s.db.query("SELECT name,content,id FROM presets WHERE client_id=? AND kind='RULE' AND enabled=TRUE", rs -> {
            if ((rs.getString(1) + rs.getString(2)).toLowerCase(Locale.ROOT).contains(firstWord(needle))) {
                found.add("规则「" + rs.getString(1) + "」：" + clip(rs.getString(2)));
                hitRules.add(rs.getString(3));
            }
        }, client);
        // 召回次数：问答命中一次记一次（知识卡右上角的「召回 N」）
        for (String rid : hitRules)
            if (s.db.update("UPDATE preset_meta SET recalls=recalls+1 WHERE preset_id=? AND client_id=?", rid, client) == 0)
                s.db.update("INSERT INTO preset_meta(preset_id,client_id,category,recalls,level,updated_at) VALUES(?,?,?,?,?,?)", rid, client, "", 1, "", Store.now());
        s.db.query("SELECT word,note FROM client_guard_words WHERE client_id=?", rs -> {
            if (needle.contains(rs.getString(1).toLowerCase(Locale.ROOT)))
                found.add("防串牌黑名单命中「" + rs.getString(1) + "」" + (rs.getString(2) != null ? "：" + rs.getString(2) : ""));
        }, client);
        s.db.query("SELECT name,meaning,fit FROM client_hot_memes WHERE client_id=?", rs -> {
            if ((rs.getString(1) + Objects.toString(rs.getString(2), "") + Objects.toString(rs.getString(3), "")).toLowerCase(Locale.ROOT).contains(firstWord(needle)))
                found.add("热梗「" + rs.getString(1) + "」：" + clip(Objects.toString(rs.getString(2), rs.getString(3))));
        }, client);
        long elapsed = System.currentTimeMillis() - t0;
        String answer = found.isEmpty()
                ? "在当前客户的规则、黑名单和热梗里没找到相关内容。可以上传话术文档或新建规则后再问。"
                : "基于当前客户空间的真实知识，共 " + found.size() + " 条相关：\n" + String.join("\n", found);
        s.db.update("INSERT INTO knowledge_qa_logs VALUES(?,?,?,?,?,?,?,?)", Store.id(), client, q, answer, found.size(), (int) Math.min(elapsed, Integer.MAX_VALUE), u.getName(), Store.now());
        billing.record(client, u.getName(), "KNOWLEDGE_QA", "知识库问答", 0);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("answer", answer); out.put("hits", found.size()); out.put("elapsedMs", elapsed);
        return out;
    }

    @GetMapping("/qa-logs")
    List<Map<String, Object>> qaLogs(Principal u, @PathVariable String client) {
        s.access(client, u.getName());
        return s.db.query("SELECT question,answer,hits,elapsed_ms,created_by,created_at FROM knowledge_qa_logs WHERE client_id=? ORDER BY created_at DESC LIMIT 50",
                (rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("question", rs.getString(1)); m.put("answer", rs.getString(2)); m.put("hits", rs.getInt(3));
                    m.put("elapsedMs", rs.getInt(4)); m.put("by", rs.getString(5)); m.put("at", String.valueOf(rs.getTimestamp(6)));
                    return m;
                }, client);
    }

    // ---------- 知识图谱（真实数据节点与边） ----------
    @GetMapping("/graph")
    Map<String, Object> graph(Principal u, @PathVariable String client) {
        s.access(client, u.getName());
        List<Map<String, Object>> nodes = new ArrayList<>();
        List<Map<String, Object>> edges = new ArrayList<>();
        Map<String, String> ruleNames = new LinkedHashMap<>();
        s.db.query("SELECT id,name FROM presets WHERE client_id=? AND kind='RULE'", rs -> { ruleNames.put(rs.getString(1), rs.getString(2)); }, client);
        ruleNames.forEach((id, name) -> nodes.add(Map.of("id", "rule:" + id, "label", name, "kind", "规则")));
        List<String[]> guards = s.db.query("SELECT id,word FROM client_guard_words WHERE client_id=?", (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, client);
        guards.forEach(g -> nodes.add(Map.of("id", "guard:" + g[0], "label", g[1], "kind", "黑名单")));
        s.db.query("SELECT id,name FROM client_hot_memes WHERE client_id=?", rs -> { nodes.add(Map.of("id", "meme:" + rs.getString(1), "label", rs.getString(2), "kind", "热梗")); }, client);
        s.db.query("SELECT id,name FROM knowledge_documents WHERE client_id=?", rs -> { nodes.add(Map.of("id", "doc:" + rs.getString(1), "label", rs.getString(2), "kind", "原文档")); }, client);
        // 真实关联：规则正文里提到黑名单词/热梗名就连边
        s.db.query("SELECT id,content FROM presets WHERE client_id=? AND kind='RULE'", rs -> {
            String rid = rs.getString(1), content = rs.getString(2).toLowerCase(Locale.ROOT);
            for (String[] g : guards)
                if (content.contains(g[1].toLowerCase(Locale.ROOT)))
                    edges.add(Map.of("from", "rule:" + rid, "to", "guard:" + g[0], "label", "提及"));
        }, client);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("nodes", nodes); out.put("edges", edges);
        return out;
    }

    // ---------- 客户 API 密钥（只存摘要） ----------
    public record KeyInput(@NotBlank @Size(max = 100) String name) {}
    private static final SecureRandom RANDOM = new SecureRandom();

    @GetMapping("/api-keys")
    List<Map<String, Object>> apiKeys(Principal u, @PathVariable String client) {
        s.access(client, u.getName());
        return s.db.query("SELECT id,name,key_prefix,created_at,last_used_at FROM client_api_keys WHERE client_id=? ORDER BY created_at DESC",
                (rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getString(1)); m.put("name", rs.getString(2)); m.put("prefix", rs.getString(3));
                    m.put("createdAt", String.valueOf(rs.getTimestamp(4)));
                    m.put("lastUsedAt", rs.getTimestamp(5) == null ? null : String.valueOf(rs.getTimestamp(5)));
                    return m;
                }, client);
    }

    @PostMapping("/api-keys")
    Map<String, Object> createKey(Principal u, @PathVariable String client, @Valid @RequestBody KeyInput in) {
        s.access(client, u.getName());
        byte[] raw = new byte[24]; RANDOM.nextBytes(raw);
        String key = "gy-" + HexFormat.of().formatHex(raw);
        String id = Store.id();
        s.db.update("INSERT INTO client_api_keys VALUES(?,?,?,?,?,?,NULL)", id, client, in.name().trim(), key.substring(0, 11), sha256(key), Store.now());
        s.audit(client, u.getName(), "创建 API 密钥", in.name().trim());
        return Map.of("id", id, "key", key, "note", "完整密钥只显示这一次，请立即保存");
    }

    @DeleteMapping("/api-keys/{id}")
    void deleteKey(Principal u, @PathVariable String client, @PathVariable String id) {
        s.access(client, u.getName());
        if (s.db.update("DELETE FROM client_api_keys WHERE client_id=? AND id=?", client, id) == 0) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "没有找到这条记录");
    }

    private static String firstWord(String q) {
        for (String w : q.split("[,，。？?、\\s]+")) if (w.length() >= 1) return w;
        return q;
    }
    private static String clip(String t) { return t.length() > 120 ? t.substring(0, 120) + "…" : t; }
    private static String sha256(String text) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
}