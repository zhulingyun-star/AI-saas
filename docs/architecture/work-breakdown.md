# 光影云 开发任务拆分建议

> 共 10 张卡（后端 6 + 前端 4）。可写范围互不重叠；跨模块只依赖 `docs/architecture/api-contract.md`。
> 每张卡新增文件放在自己的目录，**共享文件仅一张卡拥有**：`backend/pom.xml`、`common/**` → B1；`fronted/src/App.tsx|api.ts|types.ts|styles.css`、路由、导航 → F1（其余前端卡在自己的 `src/features/<x>/` 内含各自 API 封装与类型，需要共享样式 token 时向 F1 提需求）。
> Flyway 版本号预分配以避免冲突：B1 V17、B2 V18–V19、B3 V20、B4 V21、B5 V22–V23、B6 V24–V25（V24 删「我的待办」表，V25 删遗留 campaign 表）。B1 范围与 V17 不变。
> 通用验收：后端 `cd backend && mvn -q test`；前端 `cd fronted && npm run build`。凭据文件一律不碰。

## 依赖图

```
B1 ──► B2 ──┐
 │          ├──► B5 ──► B6
 ├──► B3 ───┤
 └──► B4 ───┘
F1 ──► F2, F3, F4   （F2/F3/F4 以 api-contract 为准，可先用 mock 并行开发）
```

## 后端

### B1 基础与平台层（后端员）
- 范围：包结构骨架与 `common`/`auth`/`team` 搬迁、统一错误模型、`async_tasks` + `TaskRunner`、`ModelGateway`/`usage_records`、`client_settings`、`pricing_rules`、`CostEstimator`、模块依赖守卫测试、`GET /api/system`(features)、`/clients/{c}/settings`、`/tasks`、`/usage`。
- 可写：`backend/pom.xml`，`backend/src/main/java/com/shangzhen/workbench/{common,auth,team,generation/ai,generation/task}/**`，迁移 `V17__*`，对应测试；`SecurityConfig`/`AccountService`/`TeamService`/`AiService` 等旧类的搬迁。
- 依赖：无。
- 验收：`mvn -q test`；新增测试覆盖任务领取/重试/取消、估价计算、错误体格式。

### B2 商品库与解析档案（后端员）
- 范围：`product` 模块：SPU + SKU 两级实体（含默认 SKU、继承与生效档案回落）、文件夹、完整度（仅展示）、档案(dossier，可挂 SPU 或 SKU)与版本、`ProductAnalyzer` SPI + 复用现有 `ProductAnalysisService` 的默认实现；契约 §3；旧 `/product-groups/**` 兼容读。
- 可写：`.../workbench/product/**`、迁移 `V18__*`、`V19__*`（含 `group_id` 回填为「1 SPU + 1 默认 SKU」）、测试。
- 依赖：B1（任务、错误模型）。
- 验收：`mvn -q test`；覆盖「SKU 与 SPU 均无已审核档案时被拦截」「SKU 档案缺失回落 SPU」「版本递增且历史版本可读」「完整度仅展示不阻断」。

### B3 资产库与参考片解析（后端员）
- 范围：`asset`（成片/生产资料分区列表、分组计数、批量、收藏、自有素材上传[模特/穿搭/场景/套版/声音]、导出[单个直下/批量 zip，记录导出状态与时间，`AssetExporter` SPI，剪映预留 501]、文件存取；无推送与渠道）、`reference`（参考片解析 `ReferenceAnalyzer` SPI + 默认实现复用现有分镜解析）、契约 §4–§5；旧 `/assets`、`/reference-library` 兼容。
- 可写：`.../workbench/{asset,reference}/**`、迁移 `V20__*`、测试。
- 依赖：B1。
- 验收：`mvn -q test`；覆盖筛选组合、分组计数、批量操作部分失败、`ASSET_IN_USE`、单个与批量导出并更新导出状态/时间、`JIANYING` 返回 501。

### B4 出片与任务执行（后端员）
- 范围：`generation` 出片：`render_jobs`(扩展 jobs)、`JobWorker` 重写为通用执行器、供应商轮询（沿用 `VideoApiClient`）、重试/取消、成片入库为素材、评审沿用；契约 §7。
- 可写：`.../workbench/generation/{render,video}/**`、迁移 `V21__*`、测试。
- 依赖：B1。
- 验收：`mvn -q test`；使用供应商 mock 覆盖成功/失败/重试/取消。

### B5 创作流水线与四种方式（后端员）
- 范围：`creation`：`PipelineEngine`、状态机、`ConfirmPolicy`、REMAKE/QUICK(`GUIDING` 引导对话 + `GuideAgent` SPI，非全自动)/PRO(对话占位)/STORY(409)、`creations/plans/storyboards/shots/creation_messages` 表、全部 SPI 接口与默认实现（复用 `DirectionFlowService`、`RemakeDraftService`、`AdCheck`）、`DefaultsProvider` 来源链、估价确认与 `render` 接口、`project` 项目与最近创作、`/home`；契约 §2(home)、§6、§8。
- 可写：`.../workbench/{creation,project}/**`、迁移 `V22__*`、`V23__*`（创作相关回填）、测试。
- 依赖：B1、B2、B3、B4（可先对接口面向 Facade 编程并用桩）。
- 验收：`mvn -q test`；端到端集成测试（桩模型）：REMAKE 停于分镜确认、QUICK 先停于引导对话（选卖点与方向）、再自动出方案与分镜、最终停于费用确认、`ESTIMATE_STALE`、`PRODUCT_NOT_APPROVED`、STORY 创建 409。

### B6 投放台/知识库迁移与旧接口清理（后端员）
- 范围：`ads` 平移（`/analytics/**`→`/ads/**`）、预留 501 桩（ads/knowledge）、`knowledge` SPI 桩；**删除「我的待办」**：删除 `CollaborationController` 与相关接口，清理 `ProjectService`/`StoryFlowService`/`ReferenceLibraryService`/`TeamService.workload` 对 `work_flow` 的引用，迁移 `V24__drop_my_todo`（删 `work_flow`、`team_contacts`）与 `V25__drop_legacy_campaign`（V23 回填后删 `campaign_products`、`remake_drafts`、`campaigns`）；待前端全部切换后删除旧路径；`legacy` 冻结 Story。
- 可写：`.../workbench/{ads,knowledge,legacy}/**`、旧控制器文件的删除、迁移 `V24__*`、`V25__*`、测试。
- 依赖：B5；删除旧接口须在 F1–F4 合并之后。
- 验收：`mvn -q test`；确认旧路径与待办接口 404、新路径行为不变、预留接口 501 且体符合契约；Flyway 全量迁移（H2）通过且 V24/V25 后应用正常启动。

## 前端

### F1 外壳、首页与导航（前端 UI/UX 员）
- 范围：顶部一级导航与品牌方切换、路由骨架、设计 token（中性色/细边框/黑色胶囊按钮、无渐变与 emoji）、首页（新建视频、项目、最近创作、四种方式入口卡片）、**删除「我的待办」入口与页面**、投放台与知识库占位页、故事「即将上线」、全局 API 客户端与类型、**登录页重做**（参考 `docs/product/references/login.png`：居中卡片、克制品牌标识、柔和背景，保留光影云品牌与暖色特征，不照搬；沿用现有登录接口与 CSRF）。
- 前端目录：`src/features/<x>/` 为建议结构，由前端员读现有代码后在 F1 确定并写入 `fronted/README.md` 供其余卡遵循。
- 可写：`fronted/src/{App.tsx,main.tsx,api.ts,types.ts,styles.css}`、`src/components/**`、`src/features/shell/**`、`src/features/home/**`、`src/features/ads-placeholder/**`、`src/features/knowledge-placeholder/**`、`src/features/login/**`、旧待办相关页面文件的删除、`tests/**` 对应用例。
- 依赖：契约 §2、§9、§10、`/api/auth/*`。
- 验收：`npm run build`；`npm run test:e2e` 中登录、首页与导航用例；确认无待办入口残留。

### F2 资产库与商品库（前端 UI/UX 员）
- 范围：资产库页——顶部页签（平台生产/我的上传/我的收藏/SPU 商品，带计数，**无**套版/模特/穿搭/场景顶部页签）；左侧两个分区：**成片**（仅 全部成片/按商品/按项目/按创作方式）、**生产资料**（全部素材、模特库、穿搭库、场景库、套版模板、声音，支持上传自有素材）；素材/任务视图、筛选（含导出状态）、网格/列表、批量、**导出**（单个/批量下载、导出状态与时间，剪映工程入口置灰「即将支持」）、详情弹窗；SPU 列表→展开 SKU、SKU 详情、完整度可视化、**商品解析档案审核页**（SPU/SKU 档案、维度逐条确认、版本切换、生效档案回落提示）。以现有资产库页面为基础调整。
- 可写：`fronted/src/features/{assets,products}/**`、对应测试。
- 依赖：F1（路由与 token）；契约 §3、§4、§5。
- 验收：`npm run build`；e2e 覆盖成片分区分组、生产资料上传、单个/批量导出、SPU→SKU 档案确认流程。

### F3 复刻与简易创作流程（前端 UI/UX 员）
- 范围：复刻向导（选参考→选 SKU→画风→分镜确认→费用确认）、简易创建（选 SKU→大白话引导对话选卖点与方向→方案与分镜→费用确认，非全自动）、创作详情页（统一阶段屏、轮询、分镜编辑、费用确认弹窗、成片回看）、来源标注。
- 可写：`fronted/src/features/{create-remake,create-quick,creation}/**`、对应测试。
- 依赖：F1；契约 §6、§7。
- 验收：`npm run build`；e2e 覆盖复刻 4 步、简易引导对话与 `PRODUCT_NOT_APPROVED` 引导。

### F4 专业对话与项目/用量（前端 UI/UX 员）
- 范围：专业模式对话界面 + 专家参数面板、项目页（列表/详情）、最近创作列表、模型调用记录页与设置（预算免确认）。
- 可写：`fronted/src/features/{create-pro,projects,usage,settings}/**`、对应测试。
- 依赖：F1；契约 §2(settings)、§6(messages)、§7(usage)、§8。
- 验收：`npm run build`；e2e 覆盖对话提议采纳→参数联动。

## 评审与测试（评审员，不计入 10 张）
每个批次合并前，评审员按契约交叉检查字段与状态码一致性，并运行全量 `mvn test` 与 `npm run build && npm run test:e2e`。
