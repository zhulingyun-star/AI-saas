package com.shangzhen.workbench;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.Date;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Nike 演示账号真实入库（默认关闭）：--app.demo.seed=true 或 APP_DEMO_SEED=true 时启用。
 * 幂等：账号已存在则整体跳过，绝不改动或覆盖任何已有数据；与 admin 和注册用户通过 Store.access 完全隔离。
 * 数据按设计稿 gy-app（Nike 鞋服组）各页的数字写入；媒体文件从 demo-data/media 逐个复制进存储目录（每条素材一份文件，删除时互不影响）。
 * 日期：设计稿的「12-08」对应启动当天的前一天，其余日期按相差的天数往前推，所以「本周」「近 7 日」的统计一直有数据。
 */
@Component
@ConditionalOnProperty(name = "app.demo.seed", havingValue = "true")
public class DemoDataSeeder implements CommandLineRunner {
    private final Store s; private final PasswordEncoder encoder;
    private final String username; private final String password; private final Path storage; private final Path mediaSrc;
    public DemoDataSeeder(Store s, PasswordEncoder encoder,
                          @Value("${app.demo.username}") String username,
                          @Value("${app.demo.password}") String password,
                          @Value("${app.storage}") String storage,
                          @Value("${app.demo.media:../demo-data/media}") String mediaDir) {
        this.s = s; this.encoder = encoder; this.username = username; this.password = password;
        this.storage = Path.of(storage).toAbsolutePath().normalize();
        this.mediaSrc = Path.of(mediaDir).toAbsolutePath().normalize();
    }

    // ---------- 工具 ----------
    private static final LocalDate DESIGN_TODAY = LocalDate.of(2026, 12, 8);
    /** 设计稿日期「MM-dd」→ 真实日期（设计稿 12-08 = 昨天） */
    static LocalDate day(String mmdd) {
        LocalDate d = LocalDate.of(2026, Integer.parseInt(mmdd.substring(0, 2)), Integer.parseInt(mmdd.substring(3, 5)));
        return LocalDate.now().minusDays(1).minusDays(ChronoUnit.DAYS.between(d, DESIGN_TODAY));
    }
    /** 设计稿时间「MM-dd HH:mm」（本地时间）→ 库里的 UTC 时间（和 Store.now() 一致，页面按本地时区显示回设计稿的钟点） */
    static LocalDateTime at(String mmddhhmm) {
        LocalDateTime local = day(mmddhhmm).atTime(Integer.parseInt(mmddhhmm.substring(6, 8)), Integer.parseInt(mmddhhmm.substring(9, 11)));
        return local.atZone(ZoneId.systemDefault()).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
    }
    private String copy(String sourceFile) throws IOException {
        Path src = mediaSrc.resolve(sourceFile);
        if (!Files.exists(src)) return null;
        String stored = Store.id() + sourceFile.substring(sourceFile.lastIndexOf('.'));
        Files.createDirectories(storage);
        Files.copy(src, storage.resolve(stored), StandardCopyOption.REPLACE_EXISTING);
        return stored;
    }
    private String copyAs(String sourceFile, String targetName) throws IOException {
        Path src = mediaSrc.resolve(sourceFile);
        if (!Files.exists(src)) return null;
        Files.createDirectories(storage);
        Files.copy(src, storage.resolve(targetName), StandardCopyOption.REPLACE_EXISTING);
        return targetName;
    }
    private String asset(String client, String name, String kind, String sku, String tags, String mime, String stored, Map<String, Object> metadata, LocalDateTime createdAt) {
        String id = Store.id();
        long size = 0;
        try { if (stored != null) size = Files.size(storage.resolve(stored)); } catch (IOException ignored) {}
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", id, client, name, kind, sku, tags, mime, size, stored == null ? "" : stored, s.write(metadata), createdAt);
        return id;
    }
    /** 设计稿里的「瑟提 seti」就是演示主账号本身（displayName=瑟提），不另建 seti 账号 */
    private String who(String member) { return "seti".equals(member) ? username : member; }
    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }
    private static void putMode(Map<String, Object> config, String mode) {
        switch (mode) {
            case "REMAKE" -> config.put("creationMode", "VIDEO_REMAKE");
            case "STORY" -> config.put("creationMode", "STORY");
            default -> { config.put("creationMode", "ECOMMERCE_VIDEO"); config.put("productionMode", mode); }
        }
    }
    private static BigDecimal money(double v) { return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP); }

    record Product(String name, String sku, String cat, String gender, String points, String image, String state, String when,
                   String[][] specs, int images, String folder) {}
    record Proj(String name, String sku, String mode, String folder, String creator, String when, String shortName, String theme,
                String[] jobCreators, String verdict, String[] jobWhen, String ref, int duration) {}

    @Override @Transactional
    public void run(String... args) throws IOException {
        if (s.db.queryForObject("SELECT COUNT(*) FROM app_users WHERE username=?", Integer.class, username) > 0) return;

        // ===== 1) 主账号 + 客户空间 =====
        s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?)",
                username, encoder.encode(password), "瑟提", "ADMIN", "ACTIVE", username, at("11-20 09:00"), at("12-08 11:12"));
        String client = Store.id();
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)", client, username, "Nike 鞋服组", "服饰鞋包", at("11-20 09:00"));
        s.audit(client, username, "创建演示空间", "Nike 鞋服组演示数据初始化");

        // ===== 2) 团队 12 人（gy-app 团队页：角色 / 状态 / 最近登录） =====
        String pw = encoder.encode(password);
        Object[][] members = {
                {"wei", "蔚", "LEAD", "ACTIVE", "12-08 10:45"}, {"kaitlyn", "凯特琳", "MAKER", "ACTIVE", "12-08 09:30"},
                {"jies", "杰斯", "BUYER", "ACTIVE", "12-07 19:20"}, {"jinx", "金克丝", "MAKER", "ACTIVE", null},
                {"viktor", "维克托", "MAKER", "ACTIVE", "12-08 08:52"}, {"heimer", "黑默丁格", "MAKER", "ACTIVE", "12-07 16:40"},
                {"singed", "辛吉德", "BUYER", "ACTIVE", "12-07 14:05"}, {"twitch", "图奇", "MAKER", "ACTIVE", "12-06 17:48"},
                {"janna", "迦娜", "LEAD", "ACTIVE", "12-06 11:26"}, {"lee", "李青", "MAKER", "DISABLED", "11-28 09:14"},
                {"ekko", "艾克", "MAKER", "PENDING", null},
        };
        Map<String, String> displayName = new HashMap<>(Map.of("seti", "瑟提"));
        int order = 0;
        for (Object[] m : members) {
            String u = (String) m[0];
            displayName.put(u, (String) m[1]);
            // 创建时间逐个错开一分钟：团队列表按创建时间排，顺序和设计稿一致
            s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?)",
                    u, pw, m[1], m[2], m[3], username, at("11-20 09:00").plusMinutes(++order), m[4] == null ? null : at((String) m[4]));
            s.db.update("INSERT INTO client_members VALUES(?,?,?,?)", client, u, username, at("11-20 09:00"));
        }

        // ===== 3) 商品 31 个（gy-app 商品库：男款 18 / 女款 11 / 男女同款 2；上衣 9 / 裤子 7 / 鞋子 15；已锁形 21 / 待核对 2 / 基础建档 8） =====
        String[][] af1 = {{"白/白 · 42 码", "CW2288-111", "749", "", "主推规格", "6", "1"}, {"黑/黑 · 42 码", "CW2288-001", "749", "", "常规", "5", "1"}, {"白/白 · 38 码", "CW2288-100", "729", "", "女码", "4", "0"}};
        List<Product> products = new ArrayList<>(List.of(
                new Product("Nike Air Force 1 '07", "CW2288", "鞋子", "男款", "经典复古廓形；皮革鞋面；橡胶杯底内置 Air 气垫", "demo-prod-af1.jpg", "LOCKED", "12-08 10:24", af1, 12, "男款/鞋子"),
                new Product("Nike Sportswear Club Fleece 连帽卫衣", "BV2654", "上衣", "男款", "内里加绒保暖；重磅棉面料不起球；落肩廓形", "demo-prod-hoodie.jpg", "LOCKED", "12-07 19:12",
                        new String[][]{{"黑色 · L", "BV2654-010", "499", "449"}, {"灰色 · L", "BV2654-063", "499", "449"}}, 8, "男款/上衣"),
                new Product("Nike Dri-FIT 速干训练T恤", "DV9840", "上衣", "男款", "Dri-FIT 速干科技；训练排汗不粘身；轻量透气", "demo-prod-drifit.jpg", "BASIC", "12-05 11:30",
                        new String[][]{{"白色 · M", "DV9840-100", "249", ""}, {"白色 · L", "DV9840-101", "249", ""}, {"黑色 · L", "DV9840-010", "249", ""}}, 6, "男款/上衣"),
                new Product("Nike Tech Fleece 运动长裤", "CU4495", "裤子", "男款", "多口袋工装风；耐磨斜纹布；直筒版型显腿长", "demo-prod-pants.jpg", "LOCKED", "12-04 16:22",
                        new String[][]{{"黑色 · M", "CU4495-010", "599", "549"}, {"黑色 · L", "CU4495-011", "599", "549"}, {"深灰 · L", "CU4495-063", "599", "549"}}, 7, "男款/裤子"),
                new Product("Nike Air Jordan 1 Low", "553558", "鞋子", "男女同款", "复古低帮廓形；皮革鞋面；致敬 1985 元年", "demo-prod-jordan.jpg", "LOCKED", "12-03 09:48",
                        new String[][]{{"白红 · 42 码", "553558-161", "899", "849"}, {"白红 · 38 码", "553558-160", "899", "849"}, {"黑白 · 42 码", "553558-132", "899", "849"}, {"黑白 · 38 码", "553558-131", "899", "849"}}, 10, ""),
                new Product("Nike Air Zoom Pegasus 40", "DV3853", "鞋子", "女款", "Zoom Air 气垫；工程网眼透气；日常慢跑", null, "CHECK", "12-01 13:10",
                        new String[][]{{"白色 · 36 码", "DV3853-100", "999", "899"}, {"白色 · 37 码", "DV3853-101", "999", "899"}, {"白色 · 38 码", "DV3853-102", "999", "899"}, {"粉色 · 37 码", "DV3853-600", "999", "899"}, {"粉色 · 38 码", "DV3853-601", "999", "899"}}, 0, "女款")));
        // 第 2 页以后的商品（设计稿只画了第 1 页，计数按设计稿各分组凑齐）
        Object[][] more = {
                {"Nike Sportswear Club 圆领卫衣", "BV2662", "上衣", "男款", "399", "LOCKED", "男款/上衣"}, {"Nike Dri-FIT Legend 训练T恤", "DX0990", "上衣", "男款", "199", "LOCKED", "男款/上衣"},
                {"Nike Windrunner 防风夹克", "DA0001", "上衣", "男款", "699", "BASIC", "男款/上衣"}, {"Nike Therma-FIT 连帽衫", "DQ4834", "上衣", "男款", "549", "BASIC", "男款/上衣"},
                {"Nike Club 抽绳休闲裤", "BV2671", "裤子", "男款", "349", "LOCKED", "男款/裤子"}, {"Nike Dri-FIT Challenger 跑步短裤", "DV9363", "裤子", "男款", "229", "BASIC", "男款/裤子"},
                {"Nike Sportswear 工装长裤", "DD5207", "裤子", "男款", "499", "LOCKED", "男款/裤子"}, {"Nike Tech Fleece 束脚裤", "FB8002", "裤子", "男款", "649", "BASIC", "男款/裤子"},
                {"Nike Dunk Low Retro", "DD1391", "鞋子", "男款", "799", "LOCKED", "男款/鞋子"}, {"Nike Air Max 90", "CN8490", "鞋子", "男款", "999", "LOCKED", "男款/鞋子"},
                {"Nike Air Max 270", "AH8050", "鞋子", "男款", "1099", "LOCKED", "男款/鞋子"}, {"Nike Pegasus 41", "FD2722", "鞋子", "男款", "899", "LOCKED", "男款/鞋子"},
                {"Nike Court Vision Low", "DH2987", "鞋子", "男款", "529", "BASIC", "男款/鞋子"}, {"Nike Blazer Mid '77", "BQ6806", "鞋子", "男款", "699", "BASIC", "男款/鞋子"},
                {"Nike Sportswear Phoenix 女子卫衣", "DQ5761", "上衣", "女款", "499", "LOCKED", "女款"}, {"Nike One 女子短袖", "FN2798", "上衣", "女款", "229", "BASIC", "女款"},
                {"Nike Swoosh 女子运动内衣", "DX6815", "上衣", "女款", "299", "LOCKED", "女款"}, {"Nike Zenvy 女子高腰紧身裤", "DQ6015", "裤子", "女款", "599", "LOCKED", "女款"},
                {"Nike Sportswear 女子阔腿裤", "DQ5615", "裤子", "女款", "449", "LOCKED", "女款"}, {"Nike Air Force 1 '07 女款", "DD8959", "鞋子", "女款", "749", "LOCKED", "女款"},
                {"Nike Dunk Low 女款", "DD1503", "鞋子", "女款", "799", "LOCKED", "女款"}, {"Nike Air Max 97 女款", "DH8016", "鞋子", "女款", "1299", "LOCKED", "女款"},
                {"Nike Court Legacy 女款", "DH3161", "鞋子", "女款", "499", "CHECK", "女款"}, {"Nike Invincible 3 女款", "DR2660", "鞋子", "女款", "1299", "LOCKED", "女款"},
                {"Nike Air Jordan 1 Mid", "554724", "鞋子", "男女同款", "999", "LOCKED", ""},
        };
        String[] colorways = {"黑色", "白色", "灰色"};
        for (int i = 0; i < more.length; i++) {
            Object[] m = more[i];
            String cat = (String) m[2];
            boolean shoe = cat.equals("鞋子");
            String[][] specs = new String[2 + i % 2][];
            for (int k = 0; k < specs.length; k++)
                specs[k] = new String[]{colorways[k % 3] + " · " + (shoe ? (40 + k * 2) + " 码" : (k == 0 ? "M" : "L")), m[1] + "-" + (100 + k * 10), (String) m[4], ""};
            // 白底商品图（设计稿同款）：鞋子轮换 AF1 / Jordan，上衣轮换卫衣 / T 恤，裤子用长裤
            String image = shoe ? (i % 2 == 0 ? "demo-prod-af1.jpg" : "demo-prod-jordan.jpg") : cat.equals("裤子") ? "demo-prod-pants.jpg" : (i % 2 == 0 ? "demo-prod-drifit.jpg" : "demo-prod-hoodie.jpg");
            String when = String.format("11-%02d %02d:%02d", 30 - i, 9 + i % 9, (i * 7) % 60);
            products.add(new Product((String) m[0], (String) m[1], cat, (String) m[3], "", image, (String) m[5], when, specs, 1 + i % 3, (String) m[6]));
        }
        // 商品文件夹：男款 › 上衣 / 裤子 / 鞋子，女款；男女同款放未分类
        Map<String, String> productFolder = new HashMap<>();
        String men = Store.id(), women = Store.id();
        s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", men, client, null, "男款", 0, 0, at("11-20 09:00"));
        s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", women, client, null, "女款", 1, 0, at("11-20 09:00"));
        productFolder.put("男款", men); productFolder.put("女款", women);
        int fi = 0;
        for (String n : List.of("上衣", "裤子", "鞋子")) {
            String id = Store.id();
            s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", id, client, men, n, fi++, 0, at("11-20 09:00"));
            productFolder.put("男款/" + n, id);
        }
        Map<String, String> anchorOf = new LinkedHashMap<>(), nameOf = new LinkedHashMap<>(), imageOf = new LinkedHashMap<>();
        for (Product pr : products) {
            String group = "sku:" + pr.sku();
            LocalDateTime when = at(pr.when());
            String anchor;
            if (pr.image() == null) {
                // 待补图：只有一份文字资料，商品库图片列显示「未上传」
                String stored = Store.id() + ".txt";
                Files.createDirectories(storage);
                Files.writeString(storage.resolve(stored), pr.name() + "\n货号 " + pr.sku() + "\n" + pr.points() + "\n（商品图待补）\n", StandardCharsets.UTF_8);
                anchor = asset(client, pr.name() + " 资料.txt", "PRODUCT", pr.sku(), "待补图", "text/plain", stored, map("productName", pr.name(), "productGroupId", group), when);
            } else {
                String stored = copy(pr.image());
                if (stored == null) continue;
                String short_ = pr.name().replace("Nike ", "").replace(" ", "-");
                anchor = asset(client, short_ + "-白底主图.jpg", "PRODUCT", pr.sku(), "白底图,主推", "image/jpeg", stored, map("productName", pr.name(), "productGroupId", group), when);
                for (int g = 1; g < pr.images(); g++) {
                    String extra = copy(pr.image()); // 细节图沿用同一张白底图（每条素材一份文件）
                    asset(client, short_ + "-细节图-" + g + ".jpg", "PRODUCT", pr.sku(), "细节图", "image/jpeg", extra, map("productName", pr.name(), "productGroupId", group), when.minusMinutes(g));
                }
            }
            anchorOf.put(pr.sku(), anchor); nameOf.put(pr.sku(), pr.name()); imageOf.put(pr.sku(), pr.image() == null ? "demo-shoe.jpg" : pr.image());
            List<Map<String, Object>> rows = new ArrayList<>();
            for (String[] r : pr.specs()) {
                Map<String, Object> row = map("spec", r[0], "sku", r[1], "price", r[2], "promoPrice", r[3], "promoEnd", "", "stock", "现货");
                if (r.length > 4) { row.put("note", r[4]); row.put("images", r[5]); row.put("videos", r[6]); }
                rows.add(row);
            }
            Map<String, Object> spec = map("brand", "Nike", "spuCode", pr.sku(), "category", pr.cat(), "gender", pr.gender(),
                    "points", pr.points().isBlank() ? List.of() : List.of(pr.points().split("；")), "skus", rows);
            String analyzedAt = when.toString() + "Z";
            s.db.update("INSERT INTO product_profiles(client_id, group_id, folder_id, confirmed_json, reviewed_analysis_at, personas_initialized, updated_at, spec_json, spec_revision) VALUES(?,?,?,?,?,?,?,?,?)",
                    client, group, pr.folder().isBlank() ? null : productFolder.get(pr.folder()), "[]", "LOCKED".equals(pr.state()) ? analyzedAt : null, false, when, s.write(spec), 1);
            if (!"BASIC".equals(pr.state())) {
                String pts = pr.points().isBlank() ? pr.cat() + "日常百搭；做工扎实；上身舒适" : pr.points();
                Map<String, Object> report = map("category", pr.cat() + "-" + pr.name().replace("Nike ", ""), "audience", pr.gender() + "，18–35 岁城市通勤与运动人群",
                        "summary", pr.name() + "：" + pts, "appearance", pts, "pitch_lines", List.of(pts.split("；")),
                        "exaggeration_risks", List.of("不承诺运动表现提升", "不使用「最」「第一」等极限词"));
                s.db.update("INSERT INTO product_analyses VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", client, group, anchor,
                        "外观与质感已核对", "COMPLETED", "{}", null, s.write(report), "local", "", 1, when, when);
            }
        }

        // ===== 4) 参考视频 42 条（运动穿搭 16 / 鞋类实测 18 / 街头风格 8），前 3 条照设计稿 =====
        Map<String, String> refFolder = new LinkedHashMap<>();
        int rfi = 0;
        for (String n : List.of("运动穿搭", "鞋类实测", "街头风格")) {
            String fid = Store.id();
            s.db.update("INSERT INTO reference_folders VALUES(?,?,?,?,?,?,?)", fid, client, null, n, rfi++, 0, at("11-20 09:00"));
            refFolder.put(n, fid);
        }
        s.db.update("INSERT INTO reference_folder_pins VALUES(?,?,?,?)", client, refFolder.get("鞋类实测"), username, at("12-01 10:00"));
        // 名称, 文件, 文件夹, 时长, 状态(DONE / RUNNING / EMPTY), 镜头数, 时间
        List<Object[]> refs = new ArrayList<>(List.of(
                new Object[]{"AF1 开箱痛点开场_22s.mp4", "demo-ref-af1-22s.mp4", "鞋类实测", 22, "DONE", 6, "12-08 09:00"},
                new Object[]{"速干面料上身对比_34s.mp4", "demo-ref-drifit-34s.mp4", "运动穿搭", 34, "RUNNING", 0, "12-07 20:00"},
                new Object[]{"街头一鞋多搭_27s.mp4", "demo-ref-street-27s.mp4", "街头风格", 27, "EMPTY", 0, "12-07 16:00"}));
        String[] themes = {"开箱实测", "上脚对比", "通勤穿搭", "健身房实测", "雨天防滑", "一周穿搭", "细节特写", "反转剧情", "价格对比"};
        String[] clipFiles = {"demo-ref-af1-22s.mp4", "demo-ref-drifit-34s.mp4", "demo-ref-street-27s.mp4"};
        int[] clipSecs = {22, 34, 27};
        int left = 39, sport = 15, shoe = 17, street = 7;
        for (int i = 0; i < left; i++) {
            String folder = i < sport ? "运动穿搭" : i < sport + shoe ? "鞋类实测" : "街头风格";
            int c = i % 3;
            refs.add(new Object[]{folder.substring(0, 2) + themes[i % themes.length] + "_" + (i + 1) + "_" + clipSecs[c] + "s.mp4", clipFiles[c], folder, clipSecs[c],
                    "DONE", 3 + i % 4, String.format("11-%02d %02d:00", 30 - i % 25, 9 + i % 10)});
        }
        Map<String, String> refIdOf = new HashMap<>();
        String[] cams = {"特写 · 缓推", "近景 · 推近", "全景 · 跟拍", "中景 · 横移", "特写 · 定格", "全景 · 拉远"};
        for (Object[] rf : refs) {
            String stored = copy((String) rf[1]);
            if (stored == null) continue;
            LocalDateTime when = at((String) rf[6]);
            String id = asset(client, (String) rf[0], "REFERENCE", "", "开箱,实测", "video/mp4", stored, map("durationSec", rf[3]), when);
            refIdOf.put((String) rf[0], id);
            s.db.update("INSERT INTO reference_profiles(client_id,asset_id,folder_id,shot_tasks_json,revision,updated_at) VALUES(?,?,?,?,?,?)",
                    client, id, refFolder.get((String) rf[2]), "{}", 0, when);
            String status = (String) rf[4];
            if (status.equals("EMPTY")) continue;
            int secs = (int) rf[3], shots = Math.max(1, (int) rf[5]);
            Map<String, Object> report = null;
            if (status.equals("DONE")) {
                List<Map<String, Object>> shotList = new ArrayList<>(), lines = new ArrayList<>();
                double per = (double) secs / shots;
                for (int k = 0; k < shots; k++) {
                    double st = Math.round(k * per * 10) / 10.0, en = Math.round((k + 1) * per * 10) / 10.0;
                    String line = k == 0 ? "前三秒抛痛点：这双鞋到底值不值？" : k == shots - 1 ? "点下方链接，同款带走" : "细节实测第 " + k + " 点";
                    shotList.add(map("id", "s" + (k + 1), "start", st, "end", en, "action", k == 0 ? "痛点钩子快切" : k == shots - 1 ? "价格收口" : "细节特写实测",
                            "camera", cams[k % cams.length], "transition", k == 0 ? "开场" : "硬切", "effects", "花字卖点", "text", line, "review", ""));
                    lines.add(map("id", "l" + (k + 1), "start", st, "end", en, "text", line, "source", "字幕"));
                }
                report = map("duration", (double) secs, "shots", shotList, "dialogue", lines, "summary", "痛点开场→细节实测→价格收口",
                        "music", "节奏型电子乐，前 3 秒鼓点起", "suggestions", List.of());
            }
            s.db.update("INSERT INTO reference_storyboards VALUES(?,?,?,?,?,?,?,?,?)", client, id, status.equals("DONE") ? "COMPLETED" : "RUNNING", 1,
                    report == null ? null : s.write(report), "{}", "[]", "", when);
        }
        String refAf1 = refIdOf.get("AF1 开箱痛点开场_22s.mp4"), refDry = refIdOf.get("速干面料上身对比_34s.mp4");

        // ===== 5) 项目 24 个（双12爆款 10 / 秋冬服饰 11 / 未分类 3；瑟提 9 / 蔚 8 / 凯特琳 7；进行中 9 / 审片中 4 / 已交付 11，其中本周新交付 6） =====
        Map<String, String> projectFolder = new LinkedHashMap<>();
        int pfi = 0;
        for (String n : List.of("秋冬服饰", "双12爆款")) {
            String id = Store.id();
            s.db.update("INSERT INTO project_folders VALUES(?,?,?,?,?,?,?)", id, client, null, n, pfi++, 0, at("11-20 09:00"));
            projectFolder.put(n, id);
        }
        // 每条：名称, SKU, 方式, 文件夹, 创建人, 更新时间, 命名简称, 主题, 每版出片人, 审片(U 可投放 / R 待审), 每版时间, 参考视频, 时长
        // 第 2 页项目的出片时间都早于第 1 页最晚的那几个（列表按最近更新排，第 1 页要和设计稿一致）
        String[] w = {"12-03 09:00", "12-03 13:00", "12-03 17:00", "12-04 09:00", "12-04 13:00", "12-04 17:00", "12-05 09:00"};
        List<Proj> projects = List.of(
                new Proj("Nike Air Force 1 · 一鞋三搭测评", "CW2288", "REMAKE", "双12爆款", "seti", "12-08 11:30", "AF1", "一鞋三搭",
                        new String[]{"seti", "seti", "wei", "wei", "wei"}, "U", new String[]{"12-05 10:00", "12-08 11:20", "12-06 14:00", "12-07 09:00", "12-07 18:00"}, "AF1", 32),
                new Proj("Nike Club Fleece 卫衣 · 冬季保暖", "BV2654", "ONE_CLICK", "秋冬服饰", "wei", "12-08 09:40", "卫衣", "冬季保暖",
                        new String[]{"wei", "wei"}, "U", new String[]{"12-08 09:30", "12-06 11:00"}, null, 45),
                new Proj("Jordan 1 Low · 反转剧情", "553558", "STORY", "双12爆款", "kaitlyn", "12-07 20:10", "Jordan1", "反转剧情",
                        new String[]{"kaitlyn", "kaitlyn", "kaitlyn"}, "R", new String[]{"12-05 15:00", "12-06 15:00", "12-07 20:00"}, null, 58),
                new Proj("Tech Fleece 长裤 · 街头实测", "CU4495", "REMAKE", "秋冬服饰", "seti", "12-07 17:30", "长裤", "街头实测",
                        new String[]{"seti", "seti", "kaitlyn", "kaitlyn"}, "U", new String[]{"12-07 17:20", "12-04 11:00", "12-05 16:00", "12-06 17:00"}, "AF1", 41),
                new Proj("Dri-FIT 速干T · 健身房实测", "DV9840", "ONE_CLICK", "", "wei", "12-07 11:00", "DriFIT", "健身房实测", new String[0], "U", new String[0], null, 21),
                new Proj("Dunk Low Retro · 开箱", "DD1391", "FRAMEWORK", "双12爆款", "kaitlyn", "12-06 18:00", "Dunk", "开箱", new String[0], "U", new String[0], null, 24),
                // 第 2 页以后：本周已交付 3 个
                new Proj("AF1 · 通勤一周穿搭", "CW2288", "REMAKE", "双12爆款", "seti", "12-05 18:00", "AF1", "通勤穿搭",
                        new String[]{"seti", "seti", "kaitlyn", "kaitlyn", "kaitlyn", "kaitlyn", "jies"}, "U", w, "AF1", 28),
                new Proj("Dri-FIT 训练T · 健身房 V 系列", "DV9840", "ONE_CLICK", "秋冬服饰", "wei", "12-05 12:00", "DriFIT", "健身房",
                        new String[]{"jies", "jies", "jies", "jinx", "jinx", "jinx", "jinx"}, "U", w, null, 21),
                new Proj("Air Max 90 · 雨天防滑实测", "CN8490", "STORY", "双12爆款", "kaitlyn", "12-04 18:00", "AM90", "雨天实测",
                        new String[]{"viktor", "viktor", "viktor", "heimer", "heimer", "singed"}, "U", w, null, 30),
                // 已交付但不在本周（5 个，各有一版更早的成片）
                new Proj("Club 抽绳裤 · 居家通勤", "BV2671", "REMAKE", "秋冬服饰", "seti", "11-27 15:00", "抽绳裤", "居家通勤", new String[]{"heimer"}, "U", new String[]{"11-27 14:00"}, "AF1", 20),
                new Proj("Air Max 270 · 气垫回弹", "AH8050", "FRAMEWORK", "双12爆款", "wei", "11-26 15:00", "AM270", "气垫回弹", new String[]{"twitch"}, "U", new String[]{"11-26 14:00"}, null, 24),
                new Proj("Pegasus 41 · 晨跑十公里", "FD2722", "ONE_CLICK", "秋冬服饰", "kaitlyn", "11-25 15:00", "Peg41", "晨跑", new String[]{"janna"}, "U", new String[]{"11-25 14:00"}, null, 18),
                new Proj("Zenvy 紧身裤 · 瑜伽实测", "DQ6015", "REMAKE", "秋冬服饰", "seti", "11-24 15:00", "Zenvy", "瑜伽实测", new String[]{"viktor"}, "U", new String[]{"11-24 14:00"}, "AF1", 25),
                new Proj("Phoenix 卫衣 · 宽松叠穿", "DQ5761", "STORY", "双12爆款", "wei", "11-23 15:00", "Phoenix", "宽松叠穿", new String[]{"singed"}, "U", new String[]{"11-23 14:00"}, null, 30),
                // 审片中 3 个
                new Proj("Dunk Low 女款 · 配色对比", "DD1503", "REMAKE", "秋冬服饰", "seti", "12-05 09:00", "DunkW", "配色对比",
                        new String[]{"wei", "wei", "wei"}, "R", new String[]{"12-04 11:00", "12-04 15:00", "12-05 08:50"}, "DRY", 22),
                new Proj("Windrunner · 防风实测", "DA0001", "ONE_CLICK", "双12爆款", "wei", "12-04 20:00", "Windrunner", "防风实测",
                        new String[]{"wei", "wei", "singed"}, "R", new String[]{"12-03 11:00", "12-04 10:00", "12-04 19:50"}, null, 20),
                new Proj("Air Max 97 · 银弹复刻", "DH8016", "FRAMEWORK", "秋冬服饰", "kaitlyn", "12-04 12:00", "AM97", "银弹复刻",
                        new String[]{"twitch", "janna"}, "R", new String[]{"12-03 12:00", "12-04 11:50"}, null, 26),
                // 进行中（还没出片）7 个
                new Proj("Court Vision · 小白鞋百搭", "DH2987", "REMAKE", "秋冬服饰", "seti", "11-22 10:00", "CourtV", "小白鞋", new String[0], "U", new String[0], "DRY", 20),
                new Proj("Therma-FIT · 冬训保暖", "DQ4834", "ONE_CLICK", "双12爆款", "wei", "11-21 10:00", "Therma", "冬训", new String[0], "U", new String[0], null, 15),
                new Proj("Blazer Mid · 复古街拍", "BQ6806", "STORY", "秋冬服饰", "kaitlyn", "11-20 15:00", "Blazer", "复古街拍", new String[0], "U", new String[0], null, 30),
                new Proj("Invincible 3 · 缓震测评", "DR2660", "FRAMEWORK", "秋冬服饰", "seti", "11-19 10:00", "Invincible", "缓震测评", new String[0], "U", new String[0], null, 24),
                new Proj("Swoosh 内衣 · 高强度训练", "DX6815", "ONE_CLICK", "", "wei", "11-18 10:00", "Swoosh", "高强度", new String[0], "U", new String[0], null, 15),
                new Proj("Court Legacy · 女生通勤", "DH3161", "STORY", "", "kaitlyn", "11-17 10:00", "Legacy", "女生通勤", new String[0], "U", new String[0], null, 30),
                new Proj("Jordan 1 Mid · 球场复刻", "554724", "FRAMEWORK", "双12爆款", "seti", "11-16 10:00", "J1Mid", "球场复刻", new String[0], "U", new String[0], null, 24));
        String[] clips = {"demo-nike-af1", "demo-nike-hoodie", "demo-nike-pants", "demo-nike-drifit"};
        Map<String, String> clipOf = Map.of("鞋子", "demo-nike-af1", "上衣", "demo-nike-hoodie", "裤子", "demo-nike-pants");
        Map<String, String> catOf = new HashMap<>();
        for (Product pr : products) catOf.put(pr.sku(), pr.cat());
        Map<String, String> jobByName = new HashMap<>(); // 标准命名 → 成片 id（投放数据、导出状态用）
        List<String> usableJobs = new ArrayList<>();
        for (Proj pj : projects) {
            String anchor = anchorOf.get(pj.sku());
            if (anchor == null) continue;
            String projId = Store.id();
            LocalDateTime updated = at(pj.when());
            Map<String, Object> config = new LinkedHashMap<>();
            putMode(config, pj.mode());
            if (pj.ref() != null) {
                String refId = "AF1".equals(pj.ref()) ? refAf1 : refDry;
                config.put("referenceAssetId", refId);
                config.put("referenceLinks", List.of(map("assetId", refId, "name", "AF1".equals(pj.ref()) ? "AF1 开箱痛点开场_22s.mp4" : "速干面料上身对比_34s.mp4", "mode", "structure"))); // 参考视频「已用项目」
            }
            config.put("flowVersion", 2); config.put("createdBy", who(pj.creator()));
            config.put("productAnchorId", anchor); config.put("productName", nameOf.get(pj.sku()));
            if (pj.name().startsWith("Nike Air Force 1 · 一鞋三搭")) config.put("pinned", true); // 首页左栏置顶
            s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", projId, client, pj.name(), pj.sku(), "服饰鞋包", "抖音",
                    Map.of("REMAKE", "复刻", "ONE_CLICK", "简易", "STORY", "短剧", "FRAMEWORK", "专业").get(pj.mode()), pj.duration(),
                    "按商品事实出片", true, "[]", s.write(config), "DELIVERED", 2, updated.minusDays(3), updated);
            s.db.update("INSERT INTO project_profiles(project_id, client_id, folder_id, updated_at) VALUES(?,?,?,?)", projId, client,
                    pj.folder().isBlank() ? null : projectFolder.get(pj.folder()), updated);
            // 专业 / 简易：有出片的项目建一个已选中的方向和确认过的分镜，出片挂在这个方向下
            String directionId = null, directionTitle = null;
            if ((pj.mode().equals("FRAMEWORK") || pj.mode().equals("ONE_CLICK")) && pj.jobCreators().length > 0) {
                directionId = Store.id();
                directionTitle = pj.mode().equals("FRAMEWORK") ? "开箱反差 · 前 3 秒抛痛点" : "真实上身 · 场景实测";
                Map<String, Object> dir = map("title", directionTitle, "why", "近 7 日同品类素材里，痛点开场的完播率更高", "hook", "痛点提问",
                        "openVisual", "商品特写缓推", "openLine", "这件到底值不值？", "structure", "痛点 → 实测 → 收口", "points", List.of("上身效果", "细节做工", "日常百搭"),
                        "scene", "街头通勤", "contentType", "实测", "tempo", "快", "people", "单人出镜", "voice", "口播", "look", "自然光", "ending", "引导点下方链接",
                        "personaName", "城市通勤青年", "duration", 15);
                s.db.update("INSERT INTO project_directions(id,project_id,client_id,sort_order,source,data_json,origin_json,product_anchor_id,selected,select_order,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        directionId, projId, client, 0, "LOCAL", s.write(dir), s.write(dir), anchor, true, 1, 1, updated, updated);
                String[][] shotText = {{"商品特写缓推，前 3 秒抛出痛点", "这件到底值不值？", "抓住注意力"},
                        {"上身实测，跟拍转全身", nameOf.get(pj.sku()) + "，上身就知道", "给出方案"},
                        {"细节特写收尾，字幕卖点", "点下方链接，同款带走", "推动下单"}};
                List<Map<String, Object>> shots = new ArrayList<>();
                for (int k = 0; k < 3; k++)
                    shots.add(map("id", "d" + (k + 1), "start", k * 5.0, "end", k * 5.0 + 5, "origCamera", "", "origVisual", "", "origLines", List.of(),
                            "camera", "近景", "visual", shotText[k][0], "lines", List.of(shotText[k][1]), "task", shotText[k][2]));
                s.db.update("INSERT INTO project_direction_boards(direction_id,project_id,client_id,source,direction_revision,duration,shots_json,confirmed,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                        directionId, projId, client, "LOCAL", 1, 15, s.write(shots), true, 1, updated);
            }
            Models.Project proj = s.project(client, projId);
            String clip = pj.sku().equals("DV9840") ? "demo-nike-drifit" : clipOf.getOrDefault(catOf.get(pj.sku()), clips[0]);
            for (int j = 0; j < pj.jobCreators().length; j++) {
                String jobId = Store.id();
                LocalDateTime created = at(pj.jobWhen()[j]);
                String out = copyAs(clip + ".mp4", jobId + ".mp4");
                copyAs(clip + ".srt", jobId + ".srt");
                Map<String, Object> snapConfig = new LinkedHashMap<>(config);
                snapConfig.remove("pinned");
                snapConfig.put("productCoverId", anchor); snapConfig.put("ratio", "9:16"); snapConfig.put("resolution", "1080p");
                if (directionId != null) { snapConfig.put("directionId", directionId); snapConfig.put("directionTitle", directionTitle); }
                Models.Project snap = new Models.Project(proj.id(), proj.clientId(), proj.name(), proj.sku(), proj.category(), proj.platform(),
                        proj.format(), pj.duration(), proj.facts(), proj.factsConfirmed(), proj.shots(), snapConfig, proj.status(), proj.revision(), proj.createdAt(), proj.updatedAt());
                String creator = who(pj.jobCreators()[j]);
                s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        jobId, client, projId, pj.name() + " V" + (j + 1), "LOCAL", "DELIVERED", 100, s.write(snap), "本地粗剪完成", out, j + 1, created, created, creator);
                // 标准命名照设计稿资产库的写法：MMdd-简称-主题-V几
                String md = pj.jobWhen()[j].substring(0, 2) + pj.jobWhen()[j].substring(3, 5);
                String standard = md + "-" + pj.shortName() + "-" + pj.theme() + "-V" + (j + 1);
                s.db.update("INSERT INTO job_names(job_id,client_id,standard_name,name_date,product_anchor,product_short,content_form,creator_user,creator_name,version,problem,revision,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,0,?,?)",
                        jobId, client, standard, day(pj.jobWhen()[j]).format(java.time.format.DateTimeFormatter.ofPattern("yyMMdd")), anchor, pj.shortName(), "短视频",
                        creator, displayName.getOrDefault(pj.jobCreators()[j], "瑟提"), j + 1, "", username, created);
                jobByName.put(pj.shortName() + "-" + pj.theme() + "-V" + (j + 1), jobId);
                if ("U".equals(pj.verdict())) {
                    s.db.update("INSERT INTO job_verdicts(job_id,client_id,rating,reason,use_state,revision,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                            jobId, client, "GOOD", "", "USABLE", 1, creator, created);
                    usableJobs.add(jobId);
                }
            }
        }
        // 资产库角标：已导出 / 已归档（设计稿：AF1 V2、Jordan1 V3 已导出，长裤 V1 已归档）
        String[][] exports = {{"AF1-一鞋三搭-V2", "EXPORTED"}, {"Jordan1-反转剧情-V3", "EXPORTED"}, {"长裤-街头实测-V1", "ARCHIVED"},
                {"AF1-一鞋三搭-V1", "EXPORTED"}, {"AF1-通勤穿搭-V1", "EXPORTED"}, {"DriFIT-健身房-V1", "EXPORTED"}};
        for (String[] e : exports) {
            String jid = jobByName.get(e[0]);
            if (jid != null) s.db.update("INSERT INTO job_export_states(job_id,client_id,state,updated_by,updated_at) VALUES(?,?,?,?,?)", jid, client, e[1], username, Store.now());
        }

        // ===== 6) 千川账户 + 投放明细（设计稿投放台：4 条素材，合计消耗 ¥84,620、净成交 ¥298,410、净 ROI 3.53、加权 1h 退款率 6.4%） =====
        String[][] accounts = {{"千川·主账户", "QC-88210045"}, {"千川·内容组", "QC-88210046"}, {"千川·分销", "QC-88210047"}};
        String mainAccount = null;
        for (String[] ac : accounts) {
            String aid = Store.id();
            if (mainAccount == null) mainAccount = aid;
            s.db.update("INSERT INTO qianchuan_accounts(id,client_id,name,advertiser_id,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", aid, client, ac[0], ac[1], username, Store.now(), Store.now());
        }
        // 素材名, 成片, 消耗, 展示, 点击, 播放, 完播率, 点赞, 评论, 分享, 关注, 加购, 转化, 订单, 成交额, 净成交额, 1h 退款率, 上线日, 倾斜
        Object[][] mats = {
                {"AF1_一鞋三搭_V2", "AF1-一鞋三搭-V2|AF1-一鞋三搭-V1", 21300, 486000, 21870, 312000, 38, 8420, 612, 388, 1206, 2140, 1486, 1312, 112400, 98420, 5.2, "12-05", 0.3},
                {"卫衣_冬季保暖_V1", "卫衣-冬季保暖-V1|卫衣-冬季保暖-V2", 21700, 452000, 18530, 286000, 41, 6930, 488, 302, 940, 1860, 1204, 1088, 96300, 84190, 6.8, "12-03", 0.0},
                {"长裤_街头实测_V3", "长裤-街头实测-V3|长裤-街头实测-V2", 19320, 398000, 13930, 244000, 33, 4120, 296, 178, 520, 1240, 742, 668, 66900, 56800, 7.9, "12-01", -0.3 * 98420 / 56800},
                {"DriFIT_健身房_V1", "DriFIT-健身房-V1|DriFIT-健身房-V2", 22300, 512000, 16900, 298000, 36, 5240, 402, 236, 688, 1520, 968, 872, 68600, 59000, 6.1, "12-04", 0.0},
        };
        // 设计稿折线（M24,96 … L936,70）换算的每日系数：均值 1，峰值那天净 ROI = 4.18；s 是起量 / 衰退的倾斜（和为 0，与 k 加权和为 0，素材合计和每日合计都不变）
        double[] k = {0.864653, 0.966684, 0.913239, 1.04928, 1.029846, 1.185321, 0.990977};
        double[] tilt = {-0.334999, -0.485496, 0.080161, -0.226996, 0.182003, -0.214673, 1.0};
        LocalDate first = day("12-02");
        for (Object[] m : mats) {
            String[] jobs = ((String) m[1]).split("\\|");
            String jobId = jobByName.get(jobs[0]), prevJob = jobByName.get(jobs[1]);
            if (jobId == null || prevJob == null) continue;
            double cost = ((Number) m[2]).doubleValue(), net = ((Number) m[15]).doubleValue(), gmv = ((Number) m[14]).doubleValue(), a = ((Number) m[18]).doubleValue();
            double refund = gmv - net;
            for (int d = 0; d < 7; d++) {
                double share = k[d] * (1 + a * tilt[d]) / 7;
                BigDecimal dc = money(cost / 7), dn = money(net * share), dr = money(refund * share);
                // 整数指标按天均分，余数放最后一天
                long imps = part(((Number) m[3]).longValue(), d), clicks = part(((Number) m[4]).longValue(), d), plays = part(((Number) m[5]).longValue(), d);
                long orders = part(((Number) m[13]).longValue(), d);
                String perfId = Store.id();
                LocalDate dd = first.plusDays(d);
                s.db.update("INSERT INTO job_performance(id,job_id,client_id,date_from,date_to,impressions,clicks,retain_3s,finish_rate,product_clicks,orders,gpm,roi,negative_rate,note,source,import_id,revision,created_by,created_at,updated_by,updated_at,account_id,material_id,material_name,cost,gmv,refund_gmv,refund_orders,net_gmv,net_orders,refund_rate_1h,coupon) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        perfId, jobId, client, Date.valueOf(dd), Date.valueOf(dd), imps, clicks, BigDecimal.valueOf(45), BigDecimal.valueOf(((Number) m[6]).doubleValue()),
                        part(((Number) m[12]).longValue(), d), orders, money((dn.doubleValue() + dr.doubleValue()) * 1000 / Math.max(1, imps)), money((dn.doubleValue() + dr.doubleValue()) / dc.doubleValue()),
                        BigDecimal.valueOf(1), "", "IMPORT", null, 0, username, Store.now(), username, Store.now(), mainAccount, "M-" + jobId.substring(0, 6), m[0],
                        dc, dn.add(dr), dr, orders / 12, dn, orders - orders / 12, BigDecimal.valueOf(((Number) m[16]).doubleValue()), BigDecimal.ZERO);
                s.db.update("INSERT INTO job_performance_ext(perf_id,plays,likes,comments,shares,follows,carts,conversions) VALUES(?,?,?,?,?,?,?,?)", perfId,
                        plays, part(((Number) m[7]).longValue(), d), part(((Number) m[8]).longValue(), d), part(((Number) m[9]).longValue(), d),
                        part(((Number) m[10]).longValue(), d), part(((Number) m[11]).longValue(), d), part(((Number) m[12]).longValue(), d));
            }
            // 上一周（环比用）：整体消耗 ¥74,098、净成交 ¥245,000、加权 1h 退款率 7.5%（设计稿 KPI 卡 +14.2% / +21.8% / −1.1%）
            double prevCost = cost * 74098 / 84620, prevNet = net * 245000 / 298410;
            for (int d = 0; d < 7; d++) {
                LocalDate dd = first.minusDays(7 - d);
                String perfId = Store.id();
                BigDecimal dc = money(prevCost / 7), dn = money(prevNet / 7), dr = money(prevNet / 7 * 0.15);
                s.db.update("INSERT INTO job_performance(id,job_id,client_id,date_from,date_to,impressions,clicks,retain_3s,finish_rate,product_clicks,orders,gpm,roi,negative_rate,note,source,import_id,revision,created_by,created_at,updated_by,updated_at,account_id,material_id,material_name,cost,gmv,refund_gmv,refund_orders,net_gmv,net_orders,refund_rate_1h,coupon) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        perfId, prevJob, client, Date.valueOf(dd), Date.valueOf(dd), 50000L, 1800L, BigDecimal.valueOf(42), BigDecimal.valueOf(35), 120L, 90L, BigDecimal.ONE, BigDecimal.ONE,
                        BigDecimal.ONE, "", "IMPORT", null, 0, username, Store.now(), username, Store.now(), mainAccount, "M-" + prevJob.substring(0, 6), jobs[1].replace('-', '_'),
                        dc, dn.add(dr), dr, 8L, dn, 82L, BigDecimal.valueOf(((Number) m[16]).doubleValue() + 1.12), BigDecimal.ZERO);
            }
        }
        // 数据导入记录（设计稿：1208 / 1207 成功，1205 部分成功）
        Object[][] imports = {{"千川报表_1208.csv", 128, 128, 0, "12-08 09:40"}, {"千川报表_1207.csv", 121, 121, 0, "12-07 09:12"}, {"千川报表_1205.csv", 118, 116, 2, "12-05 09:30"}};
        for (Object[] im : imports)
            s.db.update("INSERT INTO performance_imports(id,client_id,file_name,total_rows,imported_rows,skipped_rows,error_rows,created_by,created_at,account_id,range_from,range_to,updated_rows) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    Store.id(), client, im[0], im[1], im[2], im[3], 0, "jies", at((String) im[4]), mainAccount, Date.valueOf(day(((String) im[4]).substring(0, 5)).minusDays(6)),
                    Date.valueOf(day(((String) im[4]).substring(0, 5))), im[2]);
        // 投放建议 3 条待处理
        String[][] advice = {{"AF1-一鞋三搭-V2", "HIGH_ROI", "INCREASE_BUDGET", "净成交 ROI 4.62、近 3 日持续走高，建议加预算放量"},
                {"卫衣-冬季保暖-V1", "HIGH_ROI", "INCREASE_BUDGET", "净成交 ROI 3.88 且订单稳定，建议小幅加预算"},
                {"长裤-街头实测-V3", "LOW_ROI", "ITERATE", "近 3 日净成交 ROI 连续下滑，建议换开头前三帧再投"}};
        for (String[] a : advice) {
            String jid = jobByName.get(a[0]);
            if (jid == null) continue;
            s.db.update("INSERT INTO campaign_suggestions(id,client_id,rule_key,job_id,suggestion_type,reason,data_snapshot,data_through,status,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,'PENDING',0,?,?)",
                    Store.id(), client, a[1], jid, a[2], a[3], "{}", Date.valueOf(day("12-08")), at("12-08 10:00"), at("12-08 10:00"));
        }

        // ===== 7) 知识库：全部 128 = 平台算法 34 + 品牌调性与防串牌 46（含 6 个黑名单词）+ 运营自设 48（含 10 条热梗） =====
        String[][] rules = {
                {"千川前 3 秒痛点钩子句式规范", "ALGO", "前 3 秒必须抛出真实痛点或强反差，不得铺垫品牌故事；钩子句式与商品事实一致。", "248", "ON", "12-08"},
                {"Nike 鞋面材质与运动场景运镜要求", "BRAND", "皮革/网布/气垫材质必须真实呈现，运镜以街头与运动场景为主，不用医疗或功效词。", "192", "MUST", "12-07"},
                {"冬季保暖卖点与禁用词表", "BRAND", "保暖只讲面料与实测；禁用「自发热」「治疗寒湿」等违规表述。", "145", "MUST", "12-07"},
                {"双12 满减利益点逼单话术", "OPS", "收口统一引导「点下方链接」；满减以店铺公告为准，不虚构折扣。", "118", "ON", "12-06"},
                {"鞋类拍摄防竞品穿搭约束", "BRAND", "画面内不出现竞品标志与标志性条纹；模特全身搭配须为本品牌或中性款。", "96", "MUST", "12-05"},
                {"抖音完播率权重与黄金 3 秒规则", "ALGO", "完播率是流量分配核心权重；前 3 秒决定 60% 留存，节奏宁快勿慢。", "88", "ON", "12-04"},
                {"Nike 气垫科技卖点表达边界", "BRAND", "气垫只讲缓震与回弹体验，不承诺运动表现提升数据，不做医疗暗示。", "76", "MUST", "12-03"},
                {"千川素材衰退期换血话术", "OPS", "连续 3 天 ROI 下滑即换开头与前三帧；保留高转化收口段。", "69", "ON", "12-02"},
                {"鞋服尺码表与平铺展示规范", "ALGO", "尺码信息必须真实可核；平铺图光线均匀、不拉伸变形。", "54", "ON", "12-01"},
                {"健身房实测场景运镜与话术模板", "OPS", "实测先给结论再给过程；动作镜头配字幕标注卖点。", "47", "ON", "11-30"},
        };
        List<String[]> allRules = new ArrayList<>(Arrays.asList(rules));
        allRules.add(new String[]{"商品事实优先", "OPS", "未提供的价格、材质、性能和功效必须标注待确认，不得编造。", "40", "MUST", "11-29"});
        String[][] topics = {
                {"ALGO", "千川", "投放时段与出价节奏", "冷启动期素材数量", "素材相似度判定", "完播率与互动率权重", "评论区引导规范", "挂车商品卡点击率", "直播间引流素材", "短视频带货标签", "流量池晋级规则", "低质内容判定", "原创度检测", "广告标识规范"},
                {"BRAND", "Nike", "Swoosh 标志出镜规范", "品牌色与画面调色", "代言人肖像使用边界", "科技名词书写规范", "联名款宣传边界", "门店与价格口径", "运动员成绩引用", "环保材料表述", "鞋盒与吊牌出镜", "广告语使用授权", "竞品对比禁区", "品牌故事讲法"},
                {"OPS", "运营", "开箱口播模板", "大促倒计时话术", "库存紧张提示", "评论区置顶话术", "粉丝福利口径", "直播预告文案", "售后承诺口径", "尺码推荐话术", "搭配推荐模板", "复购提醒话术", "老客唤醒文案", "新品首发口播"},
        };
        int[] need = {34 - 3, 40 - 4, 38 - 4}; // 每类还要补几条（已有：平台算法 3、品牌 4、运营 4）
        for (int t = 0; t < 3; t++) {
            String[] tp = topics[t];
            for (int i = 0; i < need[t]; i++) {
                String topic = tp[2 + i % (tp.length - 2)];
                String title = tp[1] + " · " + topic + (i >= tp.length - 2 ? "（" + (i / (tp.length - 2) + 1) + "）" : "");
                allRules.add(new String[]{title, tp[0], topic + "：按团队约定执行，写脚本和出片时一起带上；有疑问以最新版规范为准。",
                        String.valueOf(Math.max(1, 44 - i)), i % 4 == 0 ? "MUST" : "ON", String.format("11-%02d", 28 - i % 20)});
            }
        }
        for (String[] r : allRules) {
            String pid = Store.id();
            LocalDateTime when = at(r[5] + " 10:00");
            s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)", pid, client, r[0], "RULE", r[2], true, when);
            s.db.update("INSERT INTO preset_meta(preset_id,client_id,category,recalls,level,updated_at) VALUES(?,?,?,?,?,?)", pid, client, r[1], Integer.parseInt(r[3]), r[4], when);
        }
        String[][] guards = {
                {"第一 / 最", "PLATFORM", "禁用极限词"}, {"竞品A标志条纹", "BRAND", ""}, {"竞品B鞋型", "BRAND", ""},
                {"非主推槽位：锁纯色无标款", "BRAND", ""}, {"双12 满减利益点逼单话术边界", "USER", ""}, {"鞋类拍摄防竞品穿搭约束", "USER", ""},
        };
        for (String[] g : guards)
            s.db.update("INSERT INTO client_guard_words VALUES(?,?,?,?,?,?,?)", Store.id(), client, g[0], g[1], g[2], username, at("12-01 10:00"));
        String[][] memes = {
                {"易如反掌", "主打「看起来很难，实际轻松拿捏」的反转爽点：前 3 秒抛难题，后 3 秒轻松解决。", "一鞋多搭、秒换穿搭", "反转|对比|痛点开场"},
                {"听劝", "博主晒穿搭请网友支招，再按热评改造「真香」收尾。", "网友点菜我来拍系列", "互动|改造|真香"},
                {"我还是太全面了", "自夸式整活句式，把多个卖点串成「全面」清单。", "一鞋三搭、一衣多穿多卖点合集", "句式复用|多卖点|整活"},
                {"松弛感", "oversized 版型 + 低饱和配色 + 慢节奏运镜，强调不费力。", "卫衣、阔腿裤、AF1", "穿搭|低饱和|慢运镜"},
                {"电子榨菜", "30 天真穿、暴力测试、连续打卡的陪伴型深度内容。", "速干、耐磨类需要时间证明的卖点", "长实测|陪伴|深种草"},
                {"那咋了", "摆烂式回应梗，把质疑直接顶回去。", "客单价辩护与性价比反杀", "反向带货|态度|性价比"},
                {"包的", "承诺式带货口头禅：包暖、包好看、包不踩雷。", "保暖、防泼水类功能卖点", "承诺式|功能卖点|强转化"},
                {"我勒个豆", "开箱、上脚瞬间脱口而出的真实反应。", "开箱、上脚第一视角原生感素材", "真实反应|开箱|原生感"},
                {"硬控", "开头强钩子让人停不下来，看完才回过神。", "钩子开场与反转剧情结构", "强钩子|前3秒|剧情"},
                {"偏偏你最争气", "逆袭叙事 BGM 梗，情绪价值拉满。", "新品逆袭与口碑反转", "逆袭|情绪|BGM"},
        };
        long[] heat = {9820, 8960, 8740, 8610, 8450, 8230, 8100, 7980, 7820, 7650};
        double[] trend = {12, 9, 15, 6, -3, 8, 21, 11, 5, 18};
        for (int i = 0; i < memes.length; i++) {
            String mid = Store.id();
            s.db.update("INSERT INTO client_hot_memes VALUES(?,?,?,?,?,?,?,?,?,?,?)", mid, client, memes[i][0], memes[i][1], memes[i][2], memes[i][3], i, 0, username, at("12-08 10:00"), at("12-08 10:00"));
            s.db.update("INSERT INTO client_meme_heat(meme_id,client_id,heat,trend_pct,updated_at) VALUES(?,?,?,?,?)", mid, client, heat[i] * 10000, BigDecimal.valueOf(trend[i]), at("12-08 10:00"));
        }
        s.db.update("INSERT INTO knowledge_documents VALUES(?,?,?,?,?,?,?)", Store.id(), client, "Nike 双12 投放口径.txt", "双12 活动价以店铺页面为准；素材内价格说法必须与当日活动一致；赠品话术以店铺公告为准。", 58, username, at("12-06 10:00"));
        s.db.update("INSERT INTO knowledge_qa_logs VALUES(?,?,?,?,?,?,?,?)", Store.id(), client, "AF1 能讲气垫吗", "AF1 '07 鞋底内置封闭式 Air 气垫，可以讲缓震体验；表达见规则「Nike 气垫科技卖点表达边界」。", 1, 42, username, at("12-07 10:00"));

        // ===== 8) 资产库分库样本（模特 3 / 穿搭 2 / 套版 1 / 声音 1 / IP 1）+ 收藏 6 =====
        Object[][] extraAssets = {
                {"MODEL", "模特·小琳 街头造型.jpg", "demo-model-lin.jpg", "image/jpeg"}, {"MODEL", "模特·小琳 冬季卫衣.jpg", "demo-model-lin.jpg", "image/jpeg"},
                {"MODEL", "模特·阿凯 跑鞋实测.jpg", "demo-model-lin.jpg", "image/jpeg"}, {"GARMENT", "穿搭·工装裤配 AF1.jpg", "demo-outfit.jpg", "image/jpeg"},
                {"GARMENT", "穿搭·卫衣叠穿.jpg", "demo-fashion.jpg", "image/jpeg"}, {"TEMPLATE", "套版·三屏节奏模板.png", "demo-beauty.jpg", "image/jpeg"},
                {"VOICE", "旁白·男声磁性版.wav", "demo-voice.wav", "audio/wav"},
        };
        List<String> favs = new ArrayList<>();
        for (Object[] e : extraAssets) {
            String stored = copy((String) e[2]);
            if (stored != null) favs.add(asset(client, (String) e[1], (String) e[0], "", "样本", (String) e[3], stored, Map.of(), at("12-06 10:00")));
        }
        // IP 角色设定：文字设定稿（资产库里显示成 IP 色块卡，「3 套设定」）
        String ipFile = Store.id() + ".txt";
        Files.writeString(storage.resolve(ipFile), "招财羊 · 角色设定与外观参考\n设定一：主形象\n设定二：节日装\n设定三：运动装\n", StandardCharsets.UTF_8);
        favs.add(asset(client, "招财羊 · 角色设定与外观参考", "IP", "", "角色,3 套设定", "text/plain", ipFile, map("ipName", "招财羊", "owner", "创意中心", "variants", 3), at("12-08 10:00")));
        for (String fav : favs.subList(0, Math.min(6, favs.size())))
            s.db.update("INSERT INTO asset_favorites VALUES(?,?,?,?)", client, fav, username, at("12-08 10:00"));

        // ===== 9) 爆款选片 618 条（前 4 条照设计稿；带货榜单数据源接入前由团队人工收录） =====
        Object[][] picks = {
                {"这双 AF1 凭什么年销百万双", "抖音·挂车", 96, 22, "鞋类", "CU4495"}, {"健身房速干实测，30 天真穿", "蝉妈妈·挂车", 93, 34, "鞋类", "TEMPLATE"},
                {"踩屎感还是智商税？实测对比", "抖音·挂车", 89, 18, "鞋类", "CW2288"}, {"City Walk 一鞋多搭公式", "蝉妈妈·挂车", 85, 27, "鞋类", "BV2654"},
        };
        // 爆款卡封面：设计稿用的是街拍 / 场景照片（不是白底商品图），单独存成「其他」素材
        List<String> hotCovers = new ArrayList<>();
        String[][] coverFiles = {{"demo-fashion.jpg", "街拍"}, {"demo-beauty.jpg", "速干实测"}, {"demo-shoe.jpg", "跑鞋特写"}, {"demo-outfit.jpg", "一鞋多搭"}, {"demo-shirt.jpg", "白T上身"}, {"demo-model-lin.jpg", "模特上身"}};
        for (String[] c : coverFiles) {
            String stored = copy(c[0]);
            if (stored != null) hotCovers.add(asset(client, "爆款封面·" + c[1] + ".jpg", "OTHER", "", "爆款选片封面", "image/jpeg", stored, Map.of(), at("12-08 10:00")));
        }
        String[] hooks = {"上脚实测", "一周真穿", "开箱对比", "通勤穿搭", "雨天实测", "健身房实测", "价格拆解", "一衣多穿", "细节放大", "反转剧情", "真实测评", "平替对比"};
        String[] goods = {"AF1", "Dunk", "Jordan 1", "Air Max 90", "卫衣", "速干T", "工装裤", "Pegasus", "紧身裤", "夹克", "Blazer", "Court Vision"};
        String[] cats = {"鞋类", "鞋类", "鞋类", "鞋类", "上衣", "上衣", "裤子", "鞋类", "裤子", "上衣", "鞋类", "鞋类"};
        for (int i = 0; i < 618; i++) {
            String title, src, cat, cover;
            int hot, secs;
            if (i < picks.length) {
                Object[] p = picks[i];
                title = (String) p[0]; src = (String) p[1]; hot = (int) p[2]; secs = (int) p[3]; cat = (String) p[4];
                cover = hotCovers.isEmpty() ? null : hotCovers.get(i % hotCovers.size()); // 街拍 / 速干实测 / 跑鞋特写 / 一鞋多搭
            } else {
                int g = i % goods.length;
                title = goods[g] + " " + hooks[(i / goods.length) % hooks.length] + (i >= goods.length * hooks.length ? " · 第 " + (i / (goods.length * hooks.length) + 1) + " 期" : "");
                src = i % 2 == 0 ? "抖音·挂车" : "蝉妈妈·挂车"; hot = Math.max(20, 84 - i / 10); secs = 15 + i % 30; cat = cats[g];
                cover = hotCovers.isEmpty() ? null : hotCovers.get((i + g) % hotCovers.size());
            }
            s.db.update("INSERT INTO client_hot_picks(id,client_id,title,source,heat,duration_sec,category,cover_asset_id,sample,sort_order,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    Store.id(), client, title, src, hot, secs, cat, cover, false, i, at("12-08 10:00"));
        }

        // ===== 10) 积分：本周消耗 2,650（每人 = 设计稿团队表「本周积分消耗」，视频生成占 58%），余额 12,480 =====
        Object[][] usage = {
                {"wei", "AF1 一鞋三搭 · 本地粗剪 ×3", "本地粗剪", 120, "12-08 10:42"}, {"kaitlyn", "Jordan 1 反转剧 · AI 编导分镜", "AI 编导", 200, "12-08 09:15"},
                {"seti", "原子批量建稿 20 条", "批量建稿", 80, "12-07 18:22"}, {"jinx", "冬季保暖 V1 · 供应商视频生成", "视频生成", 640, "12-06 15:08"},
                {"viktor", "参考片抽帧 ×6", "真实抽帧", 36, "12-06 11:03"}, {"jies", "千川报表导入覆盖核对", "数据导入", 0, "12-05 17:31"},
                // 更早的几笔，凑齐每人本周合计
                {"wei", "卫衣 · 供应商视频生成 ×2", "视频生成", 366, "12-04 16:20"}, {"kaitlyn", "Jordan 1 · 供应商视频生成 ×2", "视频生成", 312, "12-04 11:05"},
                {"seti", "AF1 通勤 · 供应商视频生成", "视频生成", 219, "12-03 15:40"}, {"seti", "AF1 通勤 · AI 编导分镜", "AI 编导", 21, "12-03 15:10"},
                {"viktor", "Air Max 90 · AI 编导分镜", "AI 编导", 178, "12-04 10:30"}, {"jies", "Dri-FIT · 本地粗剪 ×4", "本地粗剪", 158, "12-04 09:20"},
                {"heimer", "Air Max 90 · 本地粗剪 ×2", "本地粗剪", 96, "12-03 17:00"}, {"singed", "千川素材复盘 · AI 诊断", "AI 编导", 88, "12-03 14:00"},
                {"twitch", "Air Max 97 · 参考片抽帧", "真实抽帧", 62, "12-03 11:00"}, {"janna", "Air Max 97 · AI 编导分镜", "AI 编导", 74, "12-03 10:00"},
        };
        long used = 0;
        for (Object[] u : usage) {
            s.db.update("INSERT INTO usage_records VALUES(?,?,?,?,?,?,?)", Store.id(), client, u[2], (String) u[1], u[3], who((String) u[0]), at((String) u[4]));
            used += ((Number) u[3]).longValue();
        }
        s.db.update("INSERT INTO client_points_quota(client_id,quota,updated_by,updated_at) VALUES(?,?,?,?)", client, 12480 + used, username, Store.now());
        s.db.update("INSERT INTO client_billing_settings VALUES(?,?,?)", client, 500, Store.now());
    }

    /** 整数指标按 7 天均分，余数放在最后一天 */
    private static long part(long total, int d) { return d < 6 ? total / 7 : total - total / 7 * 6; }
}
