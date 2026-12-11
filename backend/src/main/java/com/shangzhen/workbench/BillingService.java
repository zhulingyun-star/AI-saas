package com.shangzhen.workbench;

import org.springframework.stereotype.Service;
import java.util.*;

/**
 * 费用明细（不做支付充值，遵守项目约定）：真实调用流水 + 免确认额度设置。
 * 在 AI 问答、视频出片等关键点记流水；overview 只展示真实记录，不虚构余额。
 */
@Service
public class BillingService {
    private final Store s;
    public BillingService(Store s) { this.s = s; }

    public void record(String client, String user, String kind, String label, int points) {
        s.db.update("INSERT INTO usage_records VALUES(?,?,?,?,?,?,?)", Store.id(), client, kind, label, points, user, Store.now());
    }

    public Map<String, Object> overview(String client, String user) {
        s.access(client, user);
        List<Map<String, Object>> found = s.db.queryForList(
                "SELECT free_confirm_limit FROM client_billing_settings WHERE client_id=?", client);
        Map<String, Object> settings = found.isEmpty()
                ? null
                : Map.of("freeConfirmLimit", found.get(0).get("free_confirm_limit"));
        List<Map<String, Object>> records = s.db.query(
                "SELECT kind,label,points,created_by,created_at FROM usage_records WHERE client_id=? ORDER BY created_at DESC LIMIT 50",
                (rs, n) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("kind", rs.getString(1)); m.put("label", rs.getString(2)); m.put("points", rs.getInt(3));
                    m.put("by", rs.getString(4)); m.put("at", String.valueOf(rs.getTimestamp(5)));
                    return m;
                }, client);
        Map<String, Object> totals = new LinkedHashMap<>();
        totals.put("totalCalls", s.db.queryForObject("SELECT COUNT(*) FROM usage_records WHERE client_id=?", Long.class, client));
        totals.put("totalPoints", s.db.queryForObject("SELECT COALESCE(SUM(points),0) FROM usage_records WHERE client_id=?", Long.class, client));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("settings", settings != null ? settings : Map.of("freeConfirmLimit", 500));
        out.put("totals", totals);
        out.put("records", records);
        return out;
    }

    public Map<String, Object> saveSettings(String client, String user, int freeConfirmLimit) {
        s.access(client, user);
        if (freeConfirmLimit < 0 || freeConfirmLimit > 100000) throw Store.bad("免确认额度需在 0–100000 之间");
        int updated = s.db.update("UPDATE client_billing_settings SET free_confirm_limit=?, updated_at=? WHERE client_id=?", freeConfirmLimit, Store.now(), client);
        if (updated == 0)
            s.db.update("INSERT INTO client_billing_settings VALUES(?,?,?)", client, freeConfirmLimit, Store.now());
        s.audit(client, user, "更新费用设置", "免确认额度 " + freeConfirmLimit);
        return Map.of("freeConfirmLimit", freeConfirmLimit);
    }
}