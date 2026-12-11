package com.shangzhen.workbench;

import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * 首页数据助手：只查当前客户空间的真实数据（商品、项目、参考视频、千川投流明细），
 * 记录真实耗时；查不到就如实说没有，绝不编造。问答会落入 knowledge_qa_logs。
 */
@Service
public class AssistantService {
    private final Store s; private final BillingService billing;
    public AssistantService(Store s, BillingService billing) { this.s = s; this.billing = billing; }

    public Map<String, Object> chat(String client, String user, String message) {
        long t0 = System.currentTimeMillis();
        String q = message == null ? "" : message.trim();
        if (q.isEmpty()) throw Store.bad("先输入想问的内容");
        if (q.length() > 500) throw Store.bad("问题最多 500 字");
        String needle = q.toLowerCase(Locale.ROOT).replaceAll("[@＃#\\s]", "");

        // 1) 本地真实检索三库（商品 / 项目 / 参考视频）
        List<Map<String, Object>> hits = new ArrayList<>();
        s.db.query("SELECT id,name FROM projects WHERE client_id=?", rs -> {
            if (matches(rs.getString(2), needle)) hits.add(hit("项目", rs.getString(2), "/p/" + rs.getString(1)));
        }, client);
        s.db.query("SELECT id,name,kind FROM assets WHERE client_id=?", rs -> {
            if (matches(rs.getString(2), needle))
                hits.add(hit("REFERENCE".equals(rs.getString(3)) ? "参考视频" : "素材", rs.getString(2), "/asset-library"));
        }, client);
        s.db.query("SELECT p.anchor_id, a.metadata FROM product_analyses p JOIN assets a ON a.id = p.anchor_id WHERE p.client_id=? AND p.status='COMPLETED'", rs -> {
            String meta = rs.getString(2);
            String pn = meta != null && meta.contains("productName") ? meta : null;
            if (pn != null && matches(pn, needle)) hits.add(hit("商品", pn.replaceAll(".*\"productName\"\\s*:\\s*\"|\".*", ""), "/products"));
        }, client);
        final List<Map<String, Object>> hitsFinal = hits.size() > 8 ? new ArrayList<>(hits.subList(0, 8)) : hits;

        // 2) 投流/数据类提问：真实查千川明细排行
        boolean dataIntent = q.matches(".*(投流|投放|千川|ROI|roi|消耗|成交|复盘|数据|排行|转化).*");
        Map<String, Object> table = null;
        String topLine = "";
        String topProject = "";
        if (dataIntent) {
            // 近 7 天按消耗排序（和 gy-app 示例一致：素材 / 消耗 / 净成交ROI / 热度）
            List<Map<String, Object>> rows = s.db.queryForList(
                    "SELECT j.id id, COALESCE(n.standard_name, j.name) name, j.project_id project_id, SUM(p.cost) cost, SUM(p.net_gmv) net_gmv, SUM(p.clicks) clicks, SUM(p.impressions) imps" +
                    " FROM job_performance p JOIN jobs j ON j.id=p.job_id LEFT JOIN job_names n ON n.job_id=j.id" +
                    " WHERE p.client_id=? AND p.date_to >= ?" +
                    " GROUP BY j.id, n.standard_name, j.name, j.project_id ORDER BY SUM(p.cost) DESC NULLS LAST LIMIT 5",
                    client, java.sql.Date.valueOf(java.time.LocalDate.now().minusDays(7)));
            if (!rows.isEmpty()) {
                // 热度：点击率相对本组最高者的百分位（0–100），只由真实曝光和点击算出
                double best = 0;
                for (Map<String, Object> r : rows) best = Math.max(best, ctr(r));
                List<List<String>> tableRows = new ArrayList<>();
                for (Map<String, Object> r : rows) {
                    BigDecimal cost = bd(r.get("cost")), net = bd(r.get("net_gmv"));
                    String roi = cost.signum() > 0 ? net.divide(cost, 2, RoundingMode.HALF_UP).toPlainString() : "—";
                    String heat = best > 0 ? String.valueOf(Math.round(ctr(r) / best * 100)) : "—";
                    tableRows.add(List.of(String.valueOf(r.get("name")), money(cost), roi, heat));
                }
                table = Map.of("columns", List.of("素材", "消耗", "净成交ROI", "热度"), "rows", tableRows);
                Map<String, Object> first = rows.get(0);
                BigDecimal c0 = bd(first.get("cost"));
                String roi0 = c0.signum() > 0 ? bd(first.get("net_gmv")).divide(c0, 2, RoundingMode.HALF_UP).toPlainString() : "—";
                topLine = "近 7 日消耗 TOP " + rows.size() + "：「" + first.get("name") + "」领跑，消耗 " + money(c0) + "，净成交 ROI " + roi0;
                topProject = Objects.toString(first.get("project_id"), "");
            }
        }

        // 3) 组织回答：全部来自真实查询
        long elapsed = System.currentTimeMillis() - t0;
        String summary;
        List<Map<String, Object>> actions = new ArrayList<>();
        if (table != null) {
            summary = topLine + "。以下为当前客户空间真实投流记录，按消耗排序。";
            if (!topProject.isBlank()) actions.add(Map.of("label", "打开领跑项目", "to", "/p/" + topProject));
            actions.add(Map.of("label", "生成 3 个脚本方向", "to", "/p/new?mode=oneclick"));
            actions.add(Map.of("label", "查看千川明细", "to", "/library/data/materials"));
        } else if (!hits.isEmpty()) {
            summary = "在当前客户空间找到 " + hitsFinal.size() + " 条相关内容，点击可直接跳过去。";
        } else {
            long projects = s.db.queryForObject("SELECT COUNT(*) FROM projects WHERE client_id=?", Long.class, client);
            long assets = s.db.queryForObject("SELECT COUNT(*) FROM assets WHERE client_id=?", Long.class, client);
            summary = (projects + assets == 0)
                    ? "当前空间还没有商品、项目和投放数据。可以先新建商品或上传素材，再来问我。"
                    : "没找到和「" + q + "」相关的内容。空间里现有 " + projects + " 个项目、" + assets + " 条素材，可以换个关键词试试。";
            if (projects + assets == 0) actions.add(Map.of("label", "去新建项目", "to", "/p/new"));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("agent", "数据 Agent");
        out.put("summary", summary);
        out.put("elapsedMs", elapsed);
        out.put("hits", hitsFinal);
        if (table != null) out.put("table", table);
        if (!actions.isEmpty()) out.put("actions", actions);
        billing.record(client, user, "ASSISTANT", "数据助手问答", 0);
        s.db.update("INSERT INTO knowledge_qa_logs VALUES(?,?,?,?,?,?,?,?)", Store.id(), client, q, summary, hitsFinal.size(), (int) Math.min(elapsed, Integer.MAX_VALUE), user, Store.now());
        return out;
    }

    private static double ctr(Map<String, Object> r) {
        double imps = bd(r.get("imps")).doubleValue();
        return imps > 0 ? bd(r.get("clicks")).doubleValue() / imps : 0;
    }
    /** ¥48.2k 这种写法；不足 1 万直接写整数 */
    private static String money(BigDecimal v) {
        if (v.compareTo(BigDecimal.valueOf(10000)) >= 0)
            return "¥" + v.divide(BigDecimal.valueOf(1000), 1, RoundingMode.HALF_UP).toPlainString() + "k";
        return "¥" + v.setScale(0, RoundingMode.HALF_UP).toPlainString();
    }
    private static boolean matches(String name, String needle) {
        if (name == null) return false;
        String n = name.toLowerCase(Locale.ROOT).replaceAll("\\s", "");
        for (String w : needle.split("[,，。？?、]+")) if (w.length() >= 1 && n.contains(w)) return true;
        return false;
    }
    private static Map<String, Object> hit(String kind, String name, String to) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", kind); m.put("name", name); m.put("to", to);
        return m;
    }
    private static BigDecimal bd(Object v) { return v == null ? BigDecimal.ZERO : (BigDecimal) (v instanceof BigDecimal ? v : new BigDecimal(v.toString())); }
}