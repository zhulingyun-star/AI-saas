package com.shangzhen.workbench;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.*;
import java.sql.Date;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Nike 演示账号真实入库（默认关闭）：--app.demo.seed=true 或 APP_DEMO_SEED=true 时启用。
 * 幂等：账号已存在则整体跳过，绝不改动或覆盖任何已有数据；与 admin 和注册用户通过 Store.access 完全隔离。
 */
@Component
@ConditionalOnProperty(name = "app.demo.seed", havingValue = "true")
public class DemoDataSeeder implements CommandLineRunner {
    private final Store s; private final PasswordEncoder encoder; private final String username; private final String password; private final Path storage;
    public DemoDataSeeder(Store s, PasswordEncoder encoder,
                          @Value("${app.demo.username}") String username,
                          @Value("${app.demo.password}") String password,
                          @Value("${app.storage}") String storage) {
        this.s = s; this.encoder = encoder; this.username = username; this.password = password;
        this.storage = Path.of(storage).toAbsolutePath().normalize();
    }

    @Override @Transactional
    public void run(String... args) throws IOException {
        Integer exists = s.db.queryForObject("SELECT COUNT(*) FROM app_users WHERE username=?", Integer.class, username);
        if (exists != null && exists > 0) return; // 幂等：绝不碰已有数据

        // 1) 演示账号 + 专属客户空间
        s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at) VALUES(?,?,?,?,?,?,?)",
                username, encoder.encode(password), "光影云测试", "ADMIN", "ACTIVE", username, Store.now());
        String client = Store.id();
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)", client, username, "Nike 鞋服组", "服饰鞋包", Store.now());
        s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)", Store.id(), client, "商品事实优先", "RULE", "未提供的价格、材质、性能和功效必须标注待确认，不得编造。", true, Store.now());
        s.audit(client, username, "创建演示空间", "Nike 鞋服组演示数据初始化");

        // 2) 项目文件夹 ×3
        String[] folderNames = {"双12主推", "跑鞋测评", "冬季保暖"};
        for (int i = 0; i < folderNames.length; i++)
            s.db.update("INSERT INTO project_folders VALUES(?,?,?,?,?,?,?)", Store.id(), client, null, folderNames[i], i, 0, Store.now());

        // 3) 4 个 Nike 商品（本地合规图片 + 分析 + 人群）
        String[][] products = {
                {"Nike Air Force 1 '07", "CW2288", "鞋子", "男款", "经典复古廓形百搭不过时；翻毛皮拼接网布透气耐穿；EVA 中底回弹缓震", "749"},
                {"Nike 加绒卫衣", "CU4495", "上衣", "男款", "内里加绒保暖；重磅棉面料不起球；落肩廓形", "449"},
                {"Nike 工装长裤", "DQ5818", "裤子", "男款", "多口袋工装风；耐磨斜纹布；直筒版型显腿长", "549"},
                {"Nike Dri-FIT 训练T恤", "DV9840", "上衣", "男女同款", "Dri-FIT 速干科技；训练排汗不粘身；轻量透气", "249"},
        };
        for (String[] pr : products) {
            String assetId = Store.id();
            s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", assetId, client, pr[0] + " 白底图.jpg", "PRODUCT", pr[1], "白底图", "image/jpeg", 0, "", s.write(Map.of("productName", pr[0])), Store.now());
            s.db.update("INSERT INTO product_profiles(client_id, group_id, updated_at) VALUES(?,?,?)", client, "sku:" + pr[1], Store.now());
            s.db.update("INSERT INTO product_analyses VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", client, "sku:" + pr[1], assetId,
                    "外观与质感已核对", "COMPLETED", "{}", "{}", s.write(Map.of("category", pr[2], "appearance", pr[4], "risks", List.of())), "local", "", 1, Store.now(), Store.now());
        }

        // 4) 参考视频 + 拆解
        String refId = Store.id();
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", refId, client, "AF1 开箱痛点开场_22s.mp4", "REFERENCE", "", "痛点开场", "video/mp4", 0, "", "{}", Store.now());
        s.db.update("INSERT INTO reference_storyboards VALUES(?,?,?,?,?,?,?,?,?)", client, refId, "COMPLETED", 1,
                s.write(Map.of("summary", "痛点开场→细节实测→价格收口", "shots", List.of(
                        Map.of("t", "0-3s", "visual", "通勤人群脚步快切", "audio", "每天挤地铁走一万步，你的鞋真的扛得住吗"),
                        Map.of("t", "3-8s", "visual", "白底鞋面特写", "audio", "经典轮廓从 1982 年延续至今"),
                        Map.of("t", "8-15s", "visual", "按压回弹微距", "audio", "全粒面皮革，同价位里难得的耐穿")))), "{}", "[]", "", Store.now());

        // 5) 三个项目（复刻/简易/短剧）+ 可播放成片
        String[][] projects = {
                {"Nike Air Force 1 · 一鞋三搭测评", "CW2288", "复刻", "REMAKE", "双12主推"},
                {"Nike 加绒卫衣 · 冬季保暖", "CU4495", "简易", "ONE_CLICK", "冬季保暖"},
                {"Nike Dri-FIT · 健身房实测", "DV9840", "短剧", "STORY", "跑鞋测评"},
        };
        List<String> jobIds = new ArrayList<>();
        for (String[] pj : projects) {
            String projId = Store.id();
            s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", projId, client, pj[0], pj[1], "服饰鞋包", "抖音", pj[2], 24,
                    "按商品事实出片", true, "[]", s.write(Map.of("creationMode", pj[3], "flowVersion", 2)), "DELIVERED", 2, Store.now(), Store.now());
            String jobId = Store.id();
            jobIds.add(jobId);
            s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,revision,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", jobId, client, projId, pj[0] + "_V1", "LOCAL", "DELIVERED", 100,
                    s.write(Map.of("shots", List.of(), "facts", "按商品事实出片")), "MP4 + SRT 已入库", 1, Store.now(), Store.now(), username);
        }

        // 6) 千川账户 + 连续 7 天真实投流明细（支撑折线图、环比、SKU 卡与助手 ROI 排行）
        String accountId = Store.id();
        s.db.update("INSERT INTO qianchuan_accounts(id,client_id,name,advertiser_id,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", accountId, client, "千川·双12主推账户", "QC-88210045", username, Store.now(), Store.now());
        Random rnd = new Random(20261204);
        LocalDate today = LocalDate.now();
        for (String jobId : jobIds) {
            for (int d = 7; d >= 1; d--) {
                LocalDate day = today.minusDays(d);
                long impressions = 40000 + rnd.nextInt(30000);
                long clicks = impressions * 3 / 100 + rnd.nextInt(300);
                BigDecimal cost = BigDecimal.valueOf(1800 + rnd.nextInt(900)).setScale(2, BigDecimal.ROUND_HALF_UP);
                BigDecimal gmv = cost.multiply(BigDecimal.valueOf(3.4 + rnd.nextDouble() * 1.6)).setScale(2, BigDecimal.ROUND_HALF_UP);
                BigDecimal refund = gmv.multiply(BigDecimal.valueOf(0.05 + rnd.nextDouble() * 0.04)).setScale(2, BigDecimal.ROUND_HALF_UP);
                BigDecimal net = gmv.subtract(refund).setScale(2, BigDecimal.ROUND_HALF_UP);
                long orders = 40 + rnd.nextInt(60);
                s.db.update("INSERT INTO job_performance(id,job_id,client_id,date_from,date_to,impressions,clicks,retain_3s,finish_rate,product_clicks,orders,gpm,roi,negative_rate,note,source,import_id,revision,created_by,created_at,updated_by,updated_at,account_id,material_id,material_name,cost,gmv,refund_gmv,refund_orders,net_gmv,net_orders,refund_rate_1h,coupon) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        Store.id(), jobId, client, Date.valueOf(day), Date.valueOf(day), impressions, clicks,
                        BigDecimal.valueOf(42 + rnd.nextInt(10)), BigDecimal.valueOf(12 + rnd.nextInt(6)), clicks / 2, orders,
                        gmv.multiply(BigDecimal.valueOf(1000)).divide(BigDecimal.valueOf(impressions), 2, BigDecimal.ROUND_HALF_UP),
                        net.divide(cost, 2, BigDecimal.ROUND_HALF_UP), BigDecimal.valueOf(1 + rnd.nextInt(3)), "", "IMPORT", null, 0,
                        username, Store.now(), username, Store.now(), accountId, "M-" + jobId.substring(0, 6), "素材 " + jobId.substring(0, 6),
                        cost, gmv, refund, orders / 10, net, orders - orders / 10, BigDecimal.valueOf(2 + rnd.nextInt(3)), BigDecimal.ZERO);
            }
        }

        // 7) 知识库：规则 ×3 分类 + 防串牌黑名单 + 热梗 + 原文档
        String[][] rules = {
                {"平台合规 · 极限词红线", "不出现「最」「第一」「国家级」等绝对化用语；价格只讲真实活动价。"},
                {"品牌调性 · Nike 鞋服", "运动感、街头感优先；不讲医疗功效；模特不出现竞品标志。"},
                {"运营话术 · 双12", "收口统一引导「点下方链接」；赠品话术以店铺公告为准。"},
        };
        for (String[] r : rules)
            s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)", Store.id(), client, r[0], "RULE", r[1], true, Store.now());
        String[][] guards = {{"阿迪达斯", "BRAND", "竞品"}, {"耐穿第一名", "PLATFORM", "绝对化"}, {"全网最低", "PLATFORM", "价格违规"}};
        for (String[] g : guards)
            s.db.update("INSERT INTO client_guard_words VALUES(?,?,?,?,?,?,?)", Store.id(), client, g[0], g[1], g[2], username, Store.now());
        s.db.update("INSERT INTO client_hot_memes VALUES(?,?,?,?,?,?,?,?,?,?,?)", Store.id(), client, "反转测评", "先说缺点再反转夸", "服饰鞋包开箱", "测评,反转", 0, 0, username, Store.now(), Store.now());
        s.db.update("INSERT INTO knowledge_documents VALUES(?,?,?,?,?,?,?)", Store.id(), client, "Nike 双12 投放口径.txt", "双12 活动价以店铺页面为准；素材内价格说法必须与当日活动一致。", 52, username, Store.now());

        // 8) 资产库各分库样本 + 收藏 + 调用流水
        String[][] extra = {{"MODEL", "模特·小琳 街头造型.jpg"}, {"GARMENT", "穿搭·工装裤配 AF1.jpg"}, {"SCENE", "场景·城市街拍背景.jpg"}, {"VOICE", "旁白·男声磁性版.mp3"}, {"TEMPLATE", "套版·三屏节奏模板.png"}, {"IP", "IP·招财羊角色设定.jpg"}};
        String favId = null;
        for (String[] e : extra) {
            String id = Store.id();
            if (favId == null) favId = id;
            s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", id, client, e[1], e[0], "", "样本", e[0].equals("VOICE") ? "audio/mpeg" : "image/jpeg", 0, "", "{}", Store.now());
        }
        s.db.update("INSERT INTO asset_favorites VALUES(?,?,?,?)", client, favId, username, Store.now());
        s.db.update("INSERT INTO usage_records VALUES(?,?,?,?,?,?,?)", Store.id(), client, "VIDEO", "AF1 一鞋三搭 V1 本地粗剪", 90, username, Store.now());
        s.db.update("INSERT INTO usage_records VALUES(?,?,?,?,?,?,?)", Store.id(), client, "ASSISTANT", "数据助手问答", 0, username, Store.now());
        s.db.update("INSERT INTO client_billing_settings VALUES(?,?,?)", client, 500, Store.now());
    }
}