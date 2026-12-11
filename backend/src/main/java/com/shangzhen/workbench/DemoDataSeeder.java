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
import java.nio.file.*;
import java.sql.Date;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Nike 演示账号真实入库（默认关闭）：--app.demo.seed=true 或 APP_DEMO_SEED=true 时启用。
 * 幂等：账号已存在则整体跳过，绝不改动或覆盖任何已有数据；与 admin 和注册用户通过 Store.access 完全隔离。
 * 数据 1:1 来自设计稿 gy-app（Nike 鞋服组）；媒体文件从 demo-data/media 真实复制进存储目录。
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

    /** 复制演示媒体到存储目录，返回存储文件名；源文件缺失返回 null（该行不落库，避免裂图） */
    private String copyMedia(String sourceFile, String ext) throws IOException {
        Path src = mediaSrc.resolve(sourceFile);
        if (!Files.exists(src)) return null;
        String stored = Store.id() + "." + ext;
        Files.createDirectories(storage);
        Files.copy(src, storage.resolve(stored), StandardCopyOption.REPLACE_EXISTING);
        return stored;
    }
    private String copyMediaAs(String sourceFile, String targetName) throws IOException {
        Path src = mediaSrc.resolve(sourceFile);
        if (!Files.exists(src)) return null;
        Files.createDirectories(storage);
        Files.copy(src, storage.resolve(targetName), StandardCopyOption.REPLACE_EXISTING);
        return targetName;
    }
    private String asset(String client, String name, String kind, String sku, String tags, String mime, String stored, Map<String, Object> metadata) {
        String id = Store.id();
        long size = 0;
        try { if (stored != null) size = Files.size(storage.resolve(stored)); } catch (IOException ignored) {}
        s.db.update("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?,?,?,?)", id, client, name, kind, sku, tags, mime, size, stored == null ? "" : stored, s.write(metadata), Store.now());
        return id;
    }

    /** 写成 ProjectFlowService.mode() 认得的创作方式字段（否则列表会落回「其他」）。 */
    /** gy-app 投放台 7 天折线（M24,96 … L936,70）换算成的每日 ROI 系数 */
    private static final double[] ROI_SHAPE = {0.86, 0.94, 0.90, 1.00, 0.99, 1.10, 0.95};

    /** 设计稿里的「瑟提 seti」就是演示主账号本身（displayName=瑟提），不另建 seti 账号 */
    private String who(String member) { return "seti".equals(member) ? username : member; }

    private static void putMode(Map<String, Object> config, String mode, List<String> refIds, int index) {
        switch (mode) {
            case "REMAKE" -> {
                config.put("creationMode", "VIDEO_REMAKE");
                if (!refIds.isEmpty()) config.put("referenceAssetId", refIds.get(index % refIds.size()));
            }
            case "STORY" -> config.put("creationMode", "STORY");
            default -> { // ONE_CLICK（简易）/ FRAMEWORK（专业）
                config.put("creationMode", "ECOMMERCE_VIDEO");
                config.put("productionMode", mode);
            }
        }
    }

    @Override @Transactional
    public void run(String... args) throws IOException {
        if (s.db.queryForObject("SELECT COUNT(*) FROM app_users WHERE username=?", Integer.class, username) > 0) return;

        // ===== 1) 主账号 + 客户空间 =====
        s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at) VALUES(?,?,?,?,?,?,?)",
                username, encoder.encode(password), "瑟提", "ADMIN", "ACTIVE", username, Store.now());
        String client = Store.id();
        s.db.update("INSERT INTO clients VALUES(?,?,?,?,?)", client, username, "Nike 鞋服组", "服饰鞋包", Store.now());
        s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)", Store.id(), client, "商品事实优先", "RULE", "未提供的价格、材质、性能和功效必须标注待确认，不得编造。", true, Store.now());
        s.audit(client, username, "创建演示空间", "Nike 鞋服组演示数据初始化");

        // ===== 2) 团队 12 人（gy-app 原样：角色/状态/最近活跃） =====
        String pw = encoder.encode(password);
        Object[][] members = {
                {"seti", "瑟提", "ADMIN", "ACTIVE", 3}, {"wei", "蔚", "LEAD", "ACTIVE", 3},
                {"kaitlyn", "凯特琳", "MAKER", "ACTIVE", 3}, {"jies", "杰斯", "BUYER", "ACTIVE", 4},
                {"jinx", "金克丝", "MAKER", "PENDING", 0}, {"viktor", "维克托", "MAKER", "ACTIVE", 3},
                {"heimer", "黑默丁格", "MAKER", "ACTIVE", 4}, {"singed", "辛吉德", "BUYER", "ACTIVE", 4},
                {"twitch", "图奇", "MAKER", "ACTIVE", 5}, {"janna", "迦娜", "LEAD", "ACTIVE", 5},
                {"lee", "李青", "MAKER", "DISABLED", 13}, {"ekko", "艾克", "MAKER", "PENDING", 0},
        };
        for (Object[] m : members) {
            String u = (String) m[0];
            if (u.equals("seti")) continue; // 主账号即瑟提（displayName），不重复建
            s.db.update("INSERT INTO app_users(username,password,display_name,role,status,team_owner,created_at,last_login_at) VALUES(?,?,?,?,?,?,?,?)",
                    u, pw, m[1], m[2], m[3], username, Store.now(),
                    (int) m[4] == 0 ? null : Store.now().minusDays((int) m[4]));
            // 负责客户空间：成员全部挂在 Nike 鞋服组
            s.db.update("INSERT INTO client_members VALUES(?,?,?,?)", client, u, username, Store.now());
        }

        // ===== 3) 项目文件夹 ×3（gy-app：双12主推 / 鞋类测评 / 冬季保暖） =====
        String[] folderNames = {"双12主推", "鞋类测评", "冬季保暖"};
        String[] folderIds = new String[3];
        for (int i = 0; i < 3; i++) {
            folderIds[i] = Store.id();
            s.db.update("INSERT INTO project_folders VALUES(?,?,?,?,?,?,?)", folderIds[i], client, null, folderNames[i], i, 0, Store.now());
        }

        // ===== 4) 商品 ×6（gy-app 原样：SPU/品类/性别/规格与价格/分析状态 + 真实图片文件） =====
        // 列：名称, SPU, 品类, 性别, 卖点, 图片, 状态(LOCKED 已锁形 / CHECK 待核对 / BASIC 基础建档), 日期(MM-dd HH:mm), 规格行{规格,货号,价格,活动价}
        Object[][] products = {
                {"Nike Air Force 1 '07", "CW2288", "鞋子", "男款", "经典复古廓形；翻毛皮拼接网布；EVA 中底回弹缓震", "demo-shoe.jpg", "LOCKED", "12-08 10:24",
                        new String[][]{{"白/白 · 42 码", "CW2288-111", "749", ""}, {"黑/黑 · 42 码", "CW2288-001", "749", ""}, {"白/白 · 38 码", "CW2288-100", "729", ""}}},
                {"Nike Sportswear Club Fleece 连帽卫衣", "BV2654", "上衣", "男款", "内里加绒保暖；重磅棉面料不起球；落肩廓形", "demo-outfit.jpg", "LOCKED", "12-07 19:12",
                        new String[][]{{"黑色 · L", "BV2654-010", "499", "449"}, {"灰色 · L", "BV2654-063", "499", "449"}}},
                {"Nike Dri-FIT 速干训练T恤", "DV9840", "上衣", "男款", "Dri-FIT 速干科技；训练排汗不粘身；轻量透气", "demo-shirt.jpg", "BASIC", "12-05 11:30",
                        new String[][]{{"白色 · M", "DV9840-100", "249", ""}, {"白色 · L", "DV9840-101", "249", ""}, {"黑色 · L", "DV9840-010", "249", ""}}},
                {"Nike Tech Fleece 运动长裤", "CU4495", "裤子", "男款", "多口袋工装风；耐磨斜纹布；直筒版型显腿长", "demo-fashion.jpg", "LOCKED", "12-04 16:22",
                        new String[][]{{"黑色 · M", "CU4495-010", "599", "549"}, {"黑色 · L", "CU4495-011", "599", "549"}, {"深灰 · L", "CU4495-063", "599", "549"}}},
                {"Nike Air Jordan 1 Low", "553558", "鞋子", "男女同款", "复古低帮廓形；皮革鞋面；致敬 1985 元年", "demo-shoe.jpg", "LOCKED", "12-03 09:48",
                        new String[][]{{"白红 · 42 码", "553558-161", "899", "849"}, {"白红 · 38 码", "553558-160", "899", "849"}, {"黑白 · 42 码", "553558-132", "899", "849"}, {"黑白 · 38 码", "553558-131", "899", "849"}}},
                {"Nike Air Zoom Pegasus 40", "DV3853", "鞋子", "女款", "Zoom Air 气垫；工程网眼透气；日常慢跑", "demo-shoe.jpg", "CHECK", "12-01 13:10",
                        new String[][]{{"白色 · 36 码", "DV3853-100", "999", "899"}, {"白色 · 37 码", "DV3853-101", "999", "899"}, {"白色 · 38 码", "DV3853-102", "999", "899"}, {"粉色 · 37 码", "DV3853-600", "999", "899"}, {"粉色 · 38 码", "DV3853-601", "999", "899"}}},
        };
        // 商品文件夹（gy-app 商品导航：男款 › 上衣 / 裤子 / 鞋子，女款）
        String menFolder = Store.id(), womenFolder = Store.id();
        s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", menFolder, client, null, "男款", 0, 0, Store.now());
        s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", womenFolder, client, null, "女款", 1, 0, Store.now());
        Map<String, String> menSub = new LinkedHashMap<>();
        int fi = 0;
        for (String n : List.of("上衣", "裤子", "鞋子")) {
            String id = Store.id();
            s.db.update("INSERT INTO product_folders VALUES(?,?,?,?,?,?,?)", id, client, menFolder, n, fi++, 0, Store.now());
            menSub.put(n, id);
        }
        Map<String, String> anchorOf = new LinkedHashMap<>(); // sku -> anchorAssetId
        Map<String, String> nameOf = new LinkedHashMap<>();   // sku -> 商品名
        for (Object[] pr : products) {
            String sku = (String) pr[1];
            String stored = copyMedia((String) pr[5], "jpg");
            if (stored == null) continue;
            String group = "sku:" + sku;
            Map<String, Object> meta = new HashMap<>();
            meta.put("productName", pr[0]);
            meta.put("productGroupId", group); // 商品组：分析、档案、文件夹都按它关联
            String anchor = asset(client, pr[0] + " 白底图.jpg", "PRODUCT", sku, "白底图,主推", "image/jpeg", stored, meta);
            anchorOf.put(sku, anchor);
            nameOf.put(sku, (String) pr[0]);
            String md = (String) pr[7];
            LocalDateTime at = LocalDate.now().withMonth(Integer.parseInt(md.substring(0, 2))).withDayOfMonth(Integer.parseInt(md.substring(3, 5)))
                    .atTime(Integer.parseInt(md.substring(6, 8)), Integer.parseInt(md.substring(9, 11)));
            s.db.update("UPDATE assets SET created_at=? WHERE id=?", at, anchor); // 商品库「更新」列和排序按 gy-app 的日期
            List<Map<String, Object>> skuRows = new ArrayList<>();
            for (String[] r : (String[][]) pr[8]) {
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("spec", r[0]); row.put("sku", r[1]); row.put("price", r[2]); row.put("promoPrice", r[3]); row.put("promoEnd", ""); row.put("stock", "现货");
                skuRows.add(row);
            }
            Map<String, Object> spec = new LinkedHashMap<>();
            spec.put("brand", "Nike"); spec.put("spuCode", sku); spec.put("category", pr[2]); spec.put("gender", pr[3]);
            spec.put("points", List.of(((String) pr[4]).split("；"))); spec.put("skus", skuRows);
            String state = (String) pr[6];
            String folder = "女款".equals(pr[3]) ? womenFolder : menSub.get((String) pr[2]);
            s.db.update("INSERT INTO product_profiles(client_id, group_id, folder_id, confirmed_json, reviewed_analysis_at, personas_initialized, updated_at, spec_json, spec_revision) VALUES(?,?,?,?,?,?,?,?,?)",
                    client, group, folder, "[]", "LOCKED".equals(state) ? at.toString() + "Z" : null /* 和 ProductAnalysisService 的 analyzedAt 写法一致才算已核对 */, false, at, s.write(spec), 1);
            if (!"BASIC".equals(state)) {
                Map<String, Object> report = new LinkedHashMap<>();
                report.put("category", pr[2] + "-" + ((String) pr[0]).replace("Nike ", ""));
                report.put("audience", pr[3] + "，18–35 岁城市通勤与运动人群");
                report.put("summary", pr[0] + "：" + pr[4]);
                report.put("appearance", pr[4]);
                report.put("pitch_lines", List.of(((String) pr[4]).split("；")));
                report.put("exaggeration_risks", List.of("不承诺运动表现提升", "不使用「最」「第一」等极限词"));
                s.db.update("INSERT INTO product_analyses VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", client, group, anchor,
                        "外观与质感已核对", "COMPLETED", "{}", null, s.write(report), "local", "", 1, at, at);
            }
        }

        // ===== 5) 参考视频 ×2（真实 mp4 + 拆解报告） =====
        // 列：名称, 源文件, 结构总结, 三镜画面, 三句台词
        String[][] refs = {
                {"AF1 开箱痛点开场_12s.mp4", "demo-nike-af1.mp4", "痛点开场→细节实测→一鞋三搭收口",
                        "红底特写鞋身侧面，镜头缓推", "鞋头与鞋舌细节，慢速推近", "模特街头上脚，跟拍转全身",
                        "一双鞋到底能搭几套？今天直接上脚实测", "经典低帮廓形，牛仔裤、工装裤都不挑", "一鞋三搭，通勤周末都够用"},
                {"Tech Fleece 街头实测_12s.mp4", "demo-nike-pants.mp4", "反转钩子→上脚实测→评论区收口",
                        "街头全身镜头，人物走向镜头", "衣架陈列横移，展示配色", "鞋款特写收尾",
                        "街头实测：这条长裤到底耐不耐穿", "多口袋工装风，直筒版型显腿长", "配 AF1 直接出街"},
        };
        List<String> refIds = new ArrayList<>();
        // 参考视频文件夹（gy-app：运动穿搭 / 鞋类实测 / 街头风格）；AF1 开箱放鞋类实测，长裤街头实测放街头风格
        List<String> refFolders = new ArrayList<>();
        int rfi = 0;
        for (String n : List.of("运动穿搭", "鞋类实测", "街头风格")) {
            String fid = Store.id();
            s.db.update("INSERT INTO reference_folders VALUES(?,?,?,?,?,?,?)", fid, client, null, n, rfi++, 0, Store.now());
            refFolders.add(fid);
        }
        String[] cams = {"特写 · 缓推", "近景 · 推近", "全景 · 跟拍"};
        for (String[] rf : refs) {
            String stored = copyMedia(rf[1], "mp4");
            if (stored == null) continue;
            String id = asset(client, rf[0], "REFERENCE", "", "开箱,实测", "video/mp4", stored, Map.of());
            refIds.add(id);
            s.db.update("INSERT INTO reference_profiles(client_id,asset_id,folder_id,shot_tasks_json,revision,updated_at) VALUES(?,?,?,?,?,?)",
                    client, id, refFolders.get(refIds.size() == 1 ? 1 : 2), "{}", 0, Store.now());
            // 拆解报告按 ReferenceStoryboardService.Report 的结构写：时长、镜头、台词、总结、音乐、改编建议
            List<Map<String, Object>> shots = new ArrayList<>();
            List<Map<String, Object>> lines = new ArrayList<>();
            for (int k = 0; k < 3; k++) {
                Map<String, Object> shot = new LinkedHashMap<>();
                shot.put("id", "s" + (k + 1)); shot.put("start", k * 4.0); shot.put("end", k * 4.0 + 4);
                shot.put("action", rf[3 + k]); shot.put("camera", cams[k]); shot.put("transition", k == 0 ? "开场" : "硬切");
                shot.put("effects", "花字卖点"); shot.put("text", rf[6 + k]); shot.put("review", "");
                shots.add(shot);
                Map<String, Object> line = new LinkedHashMap<>();
                line.put("id", "l" + (k + 1)); line.put("start", k * 4.0); line.put("end", k * 4.0 + 4);
                line.put("text", rf[6 + k]); line.put("source", "字幕");
                lines.add(line);
            }
            Map<String, Object> report = new LinkedHashMap<>();
            report.put("duration", 12.0); report.put("shots", shots); report.put("dialogue", lines);
            report.put("summary", rf[2]); report.put("music", "节奏型电子乐，前 3 秒鼓点起"); report.put("suggestions", List.of());
            s.db.update("INSERT INTO reference_storyboards VALUES(?,?,?,?,?,?,?,?,?)", client, id, "COMPLETED", 1,
                    s.write(report), "{}", "[]", "", Store.now());
        }

        // ===== 6) 项目 ×6（gy-app 原样：模式/文件夹/创建人/成片数） =====
        Object[][] projects = {
                {"Nike Air Force 1 · 一鞋三搭测评", "CW2288", "复刻", "REMAKE", 0, "seti", 5},
                {"Nike Club Fleece 卫衣 · 冬季保暖", "BV2654", "简易", "ONE_CLICK", 2, "wei", 2},
                {"Jordan 1 Low · 反转剧情", "553558", "短剧", "STORY", 0, "kaitlyn", 3},
                {"Tech Fleece 长裤 · 街头实测", "CU4495", "复刻", "REMAKE", 1, "seti", 4},
                {"Dri-FIT 速干T · 健身房实测", "DV9840", "简易", "ONE_CLICK", 2, "wei", 2},
                {"Dunk Low Retro · 开箱", "553558", "专业", "FRAMEWORK", 0, "kaitlyn", 2},
        };
        Map<String, String> displayName = new HashMap<>();
        for (Object[] m : members) displayName.put((String) m[0], (String) m[1]);
        // 成片用 gy-app 的 Nike 实物图做成的演示片（demo-data/media/demo-nike-*.mp4），按商品对应
        Map<String, String> videoOf = Map.of("CW2288", "demo-nike-af1", "553558", "demo-nike-af1", "DV3853", "demo-nike-af1",
                "BV2654", "demo-nike-hoodie", "CU4495", "demo-nike-pants", "DV9840", "demo-nike-drifit");
        LocalDate jobDay = LocalDate.now().minusDays(3);
        String jobDate = jobDay.format(java.time.format.DateTimeFormatter.ofPattern("yyMMdd"));
        Map<String, Integer> nameSeq = new HashMap<>();
        Map<String, List<String>> jobsBySku = new LinkedHashMap<>();
        int projIdx = -1;
        for (Object[] pj : projects) {
            projIdx++;
            String sku = (String) pj[1];
            String anchor = anchorOf.get(sku);
            if (anchor == null) continue;
            String projId = Store.id();
            Map<String, Object> config = new LinkedHashMap<>();
            putMode(config, (String) pj[3], refIds, (int) projIdx);
            config.put("flowVersion", 2);
            config.put("productAnchorId", anchor);
            config.put("productName", nameOf.get(sku));
            s.db.update("INSERT INTO projects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", projId, client, pj[0], sku, "服饰鞋包", "抖音", pj[2], 12,
                    "按商品事实出片", true, "[]", s.write(config), "DELIVERED", 2, Store.now().minusDays(3 + projIdx), Store.now().minusDays(projIdx)); // 和 gy-app 最近项目顺序一致：AF1 最新
            s.db.update("INSERT INTO project_profiles(project_id, client_id, folder_id, updated_at) VALUES(?,?,?,?)", projId, client, folderIds[(int) pj[4]], Store.now());
            // 专业 / 简易：建一个已选中的方向和确认过的分镜，出片版本挂在这个方向下（否则详情页显示「还没选方向」）
            String directionId = null, directionTitle = null;
            if ("FRAMEWORK".equals(pj[3]) || "ONE_CLICK".equals(pj[3])) {
                directionId = Store.id();
                directionTitle = "FRAMEWORK".equals(pj[3]) ? "开箱反差 · 前 3 秒抛痛点" : "真实上身 · 场景实测";
                String sellPoint = nameOf.get(sku);
                Map<String, Object> dir = new LinkedHashMap<>();
                dir.put("title", directionTitle); dir.put("why", "近 7 日同品类素材里，痛点开场的完播率更高");
                dir.put("hook", "痛点提问"); dir.put("openVisual", "商品特写缓推"); dir.put("openLine", "冬天穿什么最省心？");
                dir.put("structure", "痛点 → 实测 → 收口"); dir.put("points", List.of("上身效果", "细节做工", "日常百搭"));
                dir.put("scene", "街头通勤"); dir.put("contentType", "实测"); dir.put("tempo", "快"); dir.put("people", "单人出镜");
                dir.put("voice", "口播"); dir.put("look", "自然光"); dir.put("ending", "引导点下方链接"); dir.put("personaName", "城市通勤青年"); dir.put("duration", 15);
                s.db.update("INSERT INTO project_directions(id,project_id,client_id,sort_order,source,data_json,origin_json,product_anchor_id,selected,select_order,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        directionId, projId, client, 0, "LOCAL", s.write(dir), s.write(dir), anchor, true, 1, 1, Store.now(), Store.now());
                String[][] shotText = {{"商品特写缓推，前 3 秒抛出痛点", "冬天穿什么最省心？", "抓住注意力"},
                        {"上身实测，跟拍转全身", sellPoint + "，上身就知道", "给出方案"},
                        {"细节特写收尾，字幕卖点", "点下方链接，同款带走", "推动下单"}};
                List<Map<String, Object>> shots = new ArrayList<>();
                for (int k = 0; k < 3; k++) {
                    Map<String, Object> sh = new LinkedHashMap<>();
                    sh.put("id", "d" + (k + 1)); sh.put("start", k * 5.0); sh.put("end", k * 5.0 + 5);
                    sh.put("origCamera", ""); sh.put("origVisual", ""); sh.put("origLines", List.of());
                    sh.put("camera", "近景"); sh.put("visual", shotText[k][0]); sh.put("lines", List.of(shotText[k][1])); sh.put("task", shotText[k][2]);
                    shots.add(sh);
                }
                s.db.update("INSERT INTO project_direction_boards(direction_id,project_id,client_id,source,direction_revision,duration,shots_json,confirmed,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                        directionId, projId, client, "LOCAL", 1, 15, s.write(shots), true, 1, Store.now());
            }
            int jobCount = (int) pj[6];
            for (int j = 1; j <= jobCount; j++) {
                String jobId = Store.id();
                String base = videoOf.getOrDefault(sku, "demo-nike-af1");
                String src = base + ".mp4";
                String srcSrt = base + ".srt";
                String out = copyMediaAs(src, jobId + ".mp4");
                if (srcSrt != null) copyMediaAs(srcSrt, jobId + ".srt");
                Map<String, Object> snapConfig = new LinkedHashMap<>();
                snapConfig.put("productAnchorId", anchor);
                snapConfig.put("productName", nameOf.get(sku));
                snapConfig.put("productCoverId", anchor);
                snapConfig.put("ratio", "9:16");
                snapConfig.put("resolution", "1080p");
                putMode(snapConfig, (String) pj[3], refIds, (int) projIdx);
                if (directionId != null) { snapConfig.put("directionId", directionId); snapConfig.put("directionTitle", directionTitle); }
                snapConfig.put("flowVersion", 2);
                // 出片快照必须是完整的 Project（ProjectFlowService 按 Project 反序列化），只把 config 换成这一版的设置
                Models.Project proj = s.project(client, projId);
                Models.Project snap = new Models.Project(proj.id(), proj.clientId(), proj.name(), proj.sku(), proj.category(), proj.platform(),
                        proj.format(), proj.duration(), proj.facts(), proj.factsConfirmed(), proj.shots(), snapConfig, proj.status(),
                        proj.revision(), proj.createdAt(), proj.updatedAt());
                s.db.update("INSERT INTO jobs(id,client_id,project_id,name,provider,status,progress,snapshot,message,output_name,revision,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        jobId, client, projId, pj[0] + " V" + j, "LOCAL", "DELIVERED", 100, s.write(snap), "本地粗剪完成", out, j, Store.now().minusDays(projIdx).minusHours(2), Store.now().minusDays(projIdx).minusMinutes(jobCount - j), who((String) pj[5]));
                // 显式写标准命名（ensure 的自动命名要求创作者名 ≥2 字，蔚这类单字名会落空；这里直接写全）
                String creatorUser = who((String) pj[5]);
                String creatorName = displayName.getOrDefault((String) pj[5], creatorUser);
                String shortName = NamingService.part(nameOf.get(sku));
                String seqKey = jobDate + shortName + creatorName;
                int ver = nameSeq.merge(seqKey, 1, Integer::sum);
                String standardName = NamingService.compose(jobDate, shortName, "短视频", NamingService.part(creatorName), ver);
                s.db.update("INSERT INTO job_names(job_id,client_id,standard_name,name_date,product_anchor,product_short,content_form,creator_user,creator_name,version,problem,revision,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,0,?,?)",
                        jobId, client, standardName, jobDate, anchor, shortName, "短视频", creatorUser, creatorName, ver, "", username, Store.now());
                jobsBySku.computeIfAbsent(sku, k -> new ArrayList<>()).add(jobId);
            }
        }

        // ===== 7) 千川账户 ×3 + 连续 7 天真实投流明细（对齐 gy-app SKU 卡：AF1 48200/4.31、卫衣 21700/3.88、长裤 19320/2.94、Dri-FIT 22300/2.64） =====
        String[][] accounts = {{"千川·主账户", "QC-88210045"}, {"千川·内容组", "QC-88210046"}, {"千川·分销", "QC-88210047"}};
        String mainAccount = null;
        for (String[] ac : accounts) {
            String aid = Store.id();
            if (mainAccount == null) mainAccount = aid;
            s.db.update("INSERT INTO qianchuan_accounts(id,client_id,name,advertiser_id,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", aid, client, ac[0], ac[1], username, Store.now(), Store.now());
        }
        // 每个 SKU 的 7 天消耗起伏（合计≈gy-app 卡片值），ROI 按卡片值上下波动
        Object[][] perf = {
                {"CW2288", 48200, 4.31, new double[]{0.11, 0.13, 0.15, 0.17, 0.16, 0.14, 0.14}},
                {"BV2654", 21700, 3.88, new double[]{0.13, 0.15, 0.14, 0.16, 0.15, 0.13, 0.14}},
                {"CU4495", 19320, 2.94, new double[]{0.12, 0.16, 0.13, 0.15, 0.17, 0.13, 0.14}},
                {"DV9840", 22300, 2.64, new double[]{0.15, 0.12, 0.16, 0.13, 0.15, 0.14, 0.15}},
        };
        LocalDate today = LocalDate.now();
        for (Object[] pf : perf) {
            List<String> jobs = jobsBySku.get(pf[0]);
            if (jobs == null || jobs.isEmpty()) continue;
            String jobId = jobs.get(0);
            double totalCost = (double) (int) pf[1];
            double roi = (double) pf[2];
            double[] weights = (double[]) pf[3];
            for (int d = 7; d >= 1; d--) {
                LocalDate day = today.minusDays(d);
                double w = weights[7 - d];
                BigDecimal cost = BigDecimal.valueOf(totalCost * w).setScale(2, RoundingMode.HALF_UP);
                double dayRoi = roi * ROI_SHAPE[7 - d]; // 起伏形状同 gy-app 趋势图：先抬升、第 6 天到峰值、最后一天回落
                BigDecimal gmv = cost.multiply(BigDecimal.valueOf(dayRoi)).setScale(2, RoundingMode.HALF_UP);
                BigDecimal refund = gmv.multiply(BigDecimal.valueOf(0.05 + (d % 3) * 0.01)).setScale(2, RoundingMode.HALF_UP);
                BigDecimal net = gmv.subtract(refund).setScale(2, RoundingMode.HALF_UP);
                long impressions = cost.multiply(BigDecimal.valueOf(38)).longValue();
                long clicks = impressions * (long) (roi * 9) / 1000; // 点击率随素材表现高低不同
                long orders = Math.max(8, net.longValue() / 620);
                s.db.update("INSERT INTO job_performance(id,job_id,client_id,date_from,date_to,impressions,clicks,retain_3s,finish_rate,product_clicks,orders,gpm,roi,negative_rate,note,source,import_id,revision,created_by,created_at,updated_by,updated_at,account_id,material_id,material_name,cost,gmv,refund_gmv,refund_orders,net_gmv,net_orders,refund_rate_1h,coupon) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        Store.id(), jobId, client, Date.valueOf(day), Date.valueOf(day), impressions, clicks,
                        BigDecimal.valueOf(42 + d), BigDecimal.valueOf(12 + d), clicks / 2, orders,
                        gmv.multiply(BigDecimal.valueOf(1000)).divide(BigDecimal.valueOf(Math.max(1, impressions)), 2, RoundingMode.HALF_UP),
                        BigDecimal.valueOf(dayRoi).setScale(2, RoundingMode.HALF_UP), BigDecimal.valueOf(1 + d % 3), "", "IMPORT", null, 0,
                        username, Store.now(), username, Store.now(), mainAccount, "M-" + jobId.substring(0, 6), nameOf.get(pf[0]) + " 素材",
                        cost, gmv, refund, orders / 10, net, orders - orders / 10, BigDecimal.valueOf(2 + d % 3), BigDecimal.ZERO);
            }
        }

        // ===== 8) 知识库（gy-app 原样：6 条黑名单 + 10 条知识卡 + 原文档 + 问答） =====
        String[][] rules = {
                {"千川前 3 秒痛点钩子句式规范", "平台算法", "前 3 秒必须抛出真实痛点或强反差，不得铺垫品牌故事；钩子句式与商品事实一致。", "248", "生效中", "12-08"},
                {"Nike 鞋面材质与运动场景运镜要求", "品牌硬规则", "皮革/网布/气垫材质必须真实呈现，运镜以街头与运动场景为主，不用医疗或功效词。", "192", "必达", "12-07"},
                {"冬季保暖卖点与禁用词表", "品牌硬规则", "保暖只讲面料与实测；禁用「自发热」「治疗寒湿」等违规表述。", "145", "必达", "12-07"},
                {"双12 满减利益点逼单话术", "运营话术", "收口统一引导「点下方链接」；满减以店铺公告为准，不虚构折扣。", "118", "生效中", "12-06"},
                {"鞋类拍摄防竞品穿搭约束", "品牌硬规则", "画面内不出现竞品标志与标志性条纹；模特全身搭配须为本品牌或中性款。", "96", "必达", "12-05"},
                {"抖音完播率权重与黄金 3 秒规则", "平台算法", "完播率是流量分配核心权重；前 3 秒决定 60% 留存，节奏宁快勿慢。", "88", "生效中", "12-04"},
                {"Nike 气垫科技卖点表达边界", "品牌硬规则", "气垫只讲缓震与回弹体验，不承诺运动表现提升数据，不做医疗暗示。", "76", "必达", "12-03"},
                {"千川素材衰退期换血话术", "运营话术", "连续 3 天 ROI 下滑即换开头与前三帧；保留高转化收口段。", "69", "生效中", "12-02"},
                {"鞋服尺码表与平铺展示规范", "平台算法", "尺码信息必须真实可核；平铺图光线均匀、不拉伸变形。", "54", "生效中", "12-01"},
                {"健身房实测场景运镜与话术模板", "运营话术", "实测先给结论再给过程；动作镜头配字幕标注卖点。", "47", "生效中", "11-30"},
        };
        for (String[] r : rules) {
            String pid = Store.id();
            String cat = switch (r[1]) { case "平台算法" -> "ALGO"; case "品牌硬规则" -> "BRAND"; default -> "OPS"; };
            // 卡片日期按 gy-app 的「MM-dd」落在今年；召回、级别写进 preset_meta，正文只放规则本身
            LocalDateTime at = LocalDate.now().withMonth(Integer.parseInt(r[5].substring(0, 2))).withDayOfMonth(Integer.parseInt(r[5].substring(3))).atTime(10, 0);
            s.db.update("INSERT INTO presets VALUES(?,?,?,?,?,?,?)", pid, client, r[0], "RULE", r[2], true, at);
            s.db.update("INSERT INTO preset_meta(preset_id,client_id,category,recalls,level,updated_at) VALUES(?,?,?,?,?,?)",
                    pid, client, cat, Integer.parseInt(r[3]), "必达".equals(r[4]) ? "MUST" : "ON", at);
        }
        String[][] guards = {
                {"第一 / 最", "PLATFORM", "禁用极限词"}, {"竞品A标志条纹", "BRAND", "竞品视觉元素"}, {"竞品B鞋型", "BRAND", "竞品鞋型"},
                {"非主推槽位：锁纯色无标款", "BRAND", "非主推款锁定"}, {"双12 满减利益点逼单话术边界", "USER", "逼单边界"}, {"鞋类拍摄防竞品穿搭约束", "USER", "穿搭约束"},
        };
        for (String[] g : guards)
            s.db.update("INSERT INTO client_guard_words VALUES(?,?,?,?,?,?,?)", Store.id(), client, g[0], g[1], g[2], username, Store.now());
        // 热梗 TOP 10（gy-app 原样）
        String[][] memes = {
                {"易如反掌", "主打「看起来很难，实际轻松拿捏」的反转爽点：前 3 秒抛难题，后 3 秒轻松解决。", "一鞋多搭、秒换穿搭", "反转,对比,痛点开场"},
                {"听劝", "博主晒穿搭请网友支招，再按热评改造「真香」收尾。", "网友点菜我来拍系列", "互动,改造,真香"},
                {"我还是太全面了", "自夸式整活句式，把多个卖点串成「全面」清单。", "一鞋三搭、一衣多穿多卖点合集", "句式复用,多卖点,整活"},
                {"松弛感", "oversized 版型 + 低饱和配色 + 慢节奏运镜，强调不费力。", "卫衣、阔腿裤、AF1", "穿搭,低饱和,慢运镜"},
                {"电子榨菜", "30 天真穿、暴力测试、连续打卡的陪伴型深度内容。", "速干、耐磨类需要时间证明的卖点", "长实测,陪伴,深种草"},
                {"那咋了", "摆烂式回应梗，把质疑直接顶回去。", "客单价辩护与性价比反杀", "反向带货,态度,性价比"},
                {"包的", "承诺式带货口头禅：包暖、包好看、包不踩雷。", "保暖、防泼水类功能卖点", "承诺式,功能卖点,强转化"},
                {"我勒个豆", "开箱、上脚瞬间脱口而出的真实反应。", "开箱、上脚第一视角原生感素材", "真实反应,开箱,原生感"},
                {"硬控", "开头强钩子让人停不下来，看完才回过神。", "钩子开场与反转剧情结构", "强钩子,前3秒,剧情"},
                {"偏偏你最争气", "逆袭叙事 BGM 梗，情绪价值拉满。", "新品逆袭与口碑反转", "逆袭,情绪,BGM"},
        };
        // 热度（万）与周环比，gy-app 原样：易如反掌 9820万 ▲12% …
        long[] heat = {9820, 8960, 8740, 8610, 8450, 8230, 8100, 7980, 7820, 7650};
        double[] trend = {12, 9, 15, 6, -3, 8, 21, 11, 5, 18};
        for (int i = 0; i < memes.length; i++) {
            String mid = Store.id();
            s.db.update("INSERT INTO client_hot_memes VALUES(?,?,?,?,?,?,?,?,?,?,?)", mid, client, memes[i][0], memes[i][1], memes[i][2], memes[i][3], i, 0, username, Store.now(), Store.now());
            s.db.update("INSERT INTO client_meme_heat(meme_id,client_id,heat,trend_pct,updated_at) VALUES(?,?,?,?,?)", mid, client, heat[i] * 10000, BigDecimal.valueOf(trend[i]), Store.now());
        }
        s.db.update("INSERT INTO knowledge_documents VALUES(?,?,?,?,?,?,?)", Store.id(), client, "Nike 双12 投放口径.txt", "双12 活动价以店铺页面为准；素材内价格说法必须与当日活动一致；赠品话术以店铺公告为准。", 58, username, Store.now());
        s.db.update("INSERT INTO knowledge_qa_logs VALUES(?,?,?,?,?,?,?,?)", Store.id(), client, "AF1 能讲气垫吗", "AF1 中底为 EVA，不讲气垫科技；气垫表达见规则「Nike 气垫科技卖点表达边界」。", 1, 42, username, Store.now().minusDays(1));

        // ===== 9) 资产库各分库样本 + 收藏 + 调用流水 =====
        String[][] extraAssets = {
                {"MODEL", "模特·小琳 街头造型.jpg", "demo-model-lin.jpg", "image/jpeg"},
                {"MODEL", "模特·小琳 冬季卫衣.jpg", "demo-model-lin.jpg", "image/jpeg"},
                {"MODEL", "模特·阿凯 跑鞋实测.jpg", "demo-model-lin.jpg", "image/jpeg"},
                {"GARMENT", "穿搭·工装裤配 AF1.jpg", "demo-outfit.jpg", "image/jpeg"},
                {"GARMENT", "穿搭·卫衣叠穿.jpg", "demo-fashion.jpg", "image/jpeg"},
                {"TEMPLATE", "套版·三屏节奏模板.png", "demo-beauty.jpg", "image/jpeg"},
                {"IP", "IP·品牌吉祥物设定.jpg", "demo-fashion.jpg", "image/jpeg"},
                {"VOICE", "旁白·男声磁性版.wav", "demo-voice.wav", "audio/wav"},
        };
        List<String> extraIds = new ArrayList<>();
        for (String[] e : extraAssets) {
            String stored = copyMedia(e[2], e[2].substring(e[2].lastIndexOf('.') + 1));
            if (stored == null) continue;
            extraIds.add(asset(client, e[1], e[0], "", "样本", e[3], stored, Map.of()));
        }
        for (String fav : extraIds.subList(0, Math.min(6, extraIds.size())))
            s.db.update("INSERT INTO asset_favorites VALUES(?,?,?,?)", client, fav, username, Store.now());

        // 团队消耗明细（gy-app 原样 6 条）
        Object[][] usage = {
                {"wei", "AF1 一鞋三搭 · 本地粗剪 ×3", "本地粗剪", 120, 3},
                {"kaitlyn", "Jordan 1 反转剧 · AI 编导分镜", "AI 编导", 200, 3},
                {"seti", "原子批量建稿 20 条", "批量建稿", 80, 4},
                {"jinx", "冬季保暖 V1 · 供应商视频生成", "视频生成", 640, 5},
                {"viktor", "参考片抽帧 ×6", "真实抽帧", 36, 5},
                {"jies", "千川报表导入覆盖核对", "数据导入", 0, 6},
        };
        for (Object[] u : usage)
            s.db.update("INSERT INTO usage_records VALUES(?,?,?,?,?,?,?)", Store.id(), client, u[2], (String) u[1], u[3], who((String) u[0]), Store.now().minusDays((int) u[4]));
        s.db.update("INSERT INTO client_billing_settings VALUES(?,?,?)", client, 500, Store.now());

        // ===== 10) 爆款选片 ×4（gy-app 原样；sample=true，页面上标「示例数据」，带货榜单接入前不冒充真实榜单） =====
        Object[][] picks = {
                {"这双 AF1 凭什么年销百万双", "抖音·挂车", 96, 22, "鞋类", "Nike Tech Fleece 运动长裤 白底图.jpg"},
                {"健身房速干实测，30 天真穿", "蝉妈妈·挂车", 93, 34, "鞋类", "套版·三屏节奏模板.png"},
                {"踩屎感还是智商税？实测对比", "抖音·挂车", 89, 18, "鞋类", "Nike Air Force 1 '07 白底图.jpg"},
                {"City Walk 一鞋多搭公式", "蝉妈妈·挂车", 85, 27, "鞋类", "Nike Sportswear Club Fleece 连帽卫衣 白底图.jpg"},
        };
        for (int i = 0; i < picks.length; i++) {
            List<String> cover = s.db.queryForList("SELECT id FROM assets WHERE client_id=? AND name=? ORDER BY created_at", String.class, client, picks[i][5]);
            s.db.update("INSERT INTO client_hot_picks(id,client_id,title,source,heat,duration_sec,category,cover_asset_id,sample,sort_order,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                    Store.id(), client, picks[i][0], picks[i][1], picks[i][2], picks[i][3], picks[i][4], cover.isEmpty() ? null : cover.get(0), true, i, Store.now());
        }
    }
}