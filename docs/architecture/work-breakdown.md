# 光影云 开发任务拆分建议

> 共 10 张卡（后端 6 + 前端 4）。可写范围互不重叠；跨模块只依赖 `docs/architecture/api-contract.md`。
> 每张卡新增文件放在自己的目录，**共享文件仅一张卡拥有**：`backend/pom.xml`、`common/**` → B1；`fronted/src/App.tsx|api.ts|types.ts|styles.css`、路由、导航 → F1（其余前端卡在自己的 `src/features/<x>/` 内含各自 API 封装与类型，需要共享样式 token 时向 F1 提需求）。
> Flyway 版本号预分配以避免冲突：B1 V17、B2 V18–V19、B3 V20、B4 V21、B5 V22–V23。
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
- 范围：`product` 模块：SKU 实体、文件夹、完整度、档案(dossier)与版本、`ProductAnalyzer` SPI + 复用现有 `ProductAnalysisService` 的默认实现；契约 §3；旧 `/product-groups/**` 兼容读。
- 可写：`.../workbench/product/**`、迁移 `V18__*`、`V19__*`（含 `group_id` 回填的 products 部分）、测试。
- 依赖：B1（任务、错误模型）。
- 验收：`mvn -q test`；覆盖「未审核档案被拦截」「版本递增且历史版本可读」「完整度阈值」。

### B3 资产库与参考片解析（后端员）
- 范围：`asset`（列表筛选/计数/批量/收藏/推送标记/文件存取）、`reference`（参考片解析 `ReferenceAnalyzer` SPI + 默认实现复用现有分镜解析）、契约 §4–§5；旧 `/assets`、`/reference-library` 兼容。
- 可写：`.../workbench/{asset,reference}/**`、迁移 `V20__*`、测试。
- 依赖：B1。
- 验收：`mvn -q test`；覆盖筛选组合、批量操作部分失败、`ASSET_IN_USE`。

### B4 出片与任务执行（后端员）
- 范围：`generation` 出片：`render_jobs`(扩展 jobs)、`JobWorker` 重写为通用执行器、供应商轮询（沿用 `VideoApiClient`）、重试/取消、成片入库为素材、评审沿用；契约 §7。
- 可写：`.../workbench/generation/{render,video}/**`、迁移 `V21__*`、测试。
- 依赖：B1。
- 验收：`mvn -q test`；使用供应商 mock 覆盖成功/失败/重试/取消。

### B5 创作流水线与四种方式（后端员）
- 范围：`creation`：`PipelineEngine`、状态机、`ConfirmPolicy`、REMAKE/QUICK/PRO(对话占位)/STORY(409)、`creations/plans/storyboards/shots/messages` 表、全部 SPI 接口与默认实现（复用 `DirectionFlowService`、`RemakeDraftService`、`AdCheck`）、`DefaultsProvider` 来源链、估价确认与 `render` 接口、`project` 项目与最近创作、`/home`；契约 §2(home)、§6、§8。
- 可写：`.../workbench/{creation,project}/**`、迁移 `V22__*`、`V23__*`（创作相关回填）、测试。
- 依赖：B1、B2、B3、B4（可先对接口面向 Facade 编程并用桩）。
- 验收：`mvn -q test`；端到端集成测试（桩模型）：REMAKE 停于分镜确认、QUICK 全自动仅停于费用确认、`ESTIMATE_STALE`、`PRODUCT_NOT_APPROVED`、STORY 创建 409。

### B6 投放台/知识库迁移与旧接口清理（后端员）
- 范围：`ads` 平移（`/analytics/**`→`/ads/**`）、预留 501 桩（ads/knowledge）、`knowledge` SPI 桩；待前端全部切换后删除旧路径与 `CollaborationController`；`legacy` 冻结 Story。
- 可写：`.../workbench/{ads,knowledge,legacy}/**`、旧控制器文件的删除、测试。
- 依赖：B5；删除旧接口须在 F1–F4 合并之后。
- 验收：`mvn -q test`；确认旧路径 404、新路径行为不变、预留接口 501 且体符合契约。

## 前端

### F1 外壳、首页与导航（前端 UI/UX 员）
- 范围：顶部一级导航与品牌方切换、路由骨架、设计 token（中性色/细边框/黑色胶囊按钮、无渐变与 emoji）、首页（新建视频、项目、最近创作、四种方式入口卡片）、**删除「我的待办」入口与页面**、投放台与知识库占位页、故事「即将上线」、全局 API 客户端与类型。
- 可写：`fronted/src/{App.tsx,main.tsx,api.ts,types.ts,styles.css}`、`src/components/**`、`src/features/shell/**`、`src/features/home/**`、`src/features/ads-placeholder/**`、`src/features/knowledge-placeholder/**`、旧待办相关页面文件的删除、`tests/**` 对应用例。
- 依赖：契约 §2、§9、§10。
- 验收：`npm run build`；`npm run test:e2e` 中首页与导航用例；确认无待办入口残留。

### F2 资产库与商品库（前端 UI/UX 员）
- 范围：资产库页（页签带计数、素材/任务视图、分类树、筛选、网格/列表、批量、详情弹窗）、商品列表与详情、完整度可视化、**商品解析档案审核页**（维度逐条确认、版本切换）。
- 可写：`fronted/src/features/{assets,products}/**`、对应测试。
- 依赖：F1（路由与 token）；契约 §3、§4、§5。
- 验收：`npm run build`；e2e 覆盖筛选、批量、档案确认流程。

### F3 复刻与简易创作流程（前端 UI/UX 员）
- 范围：复刻向导（选参考→商品→画风→分镜确认→费用确认）、简易一键创建、创作详情页（统一阶段屏、轮询、分镜编辑、费用确认弹窗、成片回看）、来源标注。
- 可写：`fronted/src/features/{create-remake,create-quick,creation}/**`、对应测试。
- 依赖：F1；契约 §6、§7。
- 验收：`npm run build`；e2e 覆盖复刻 4 步与 `PRODUCT_NOT_APPROVED` 引导。

### F4 专业对话与项目/用量（前端 UI/UX 员）
- 范围：专业模式对话界面 + 专家参数面板、项目页（列表/详情）、最近创作列表、模型调用记录页与设置（预算免确认）。
- 可写：`fronted/src/features/{create-pro,projects,usage,settings}/**`、对应测试。
- 依赖：F1；契约 §2(settings)、§6(messages)、§7(usage)、§8。
- 验收：`npm run build`；e2e 覆盖对话提议采纳→参数联动。

## 评审与测试（评审员，不计入 10 张）
每个批次合并前，评审员按契约交叉检查字段与状态码一致性，并运行全量 `mvn test` 与 `npm run build && npm run test:e2e`。
