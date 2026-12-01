# 光影云 后端架构（A2）

> Java 17 + Spring Boot 3.5 + PostgreSQL(H2 测试) + Flyway；**模块化单体**，不拆微服务。
> 基础包：`com.shangzhen.workbench`。产品行为见 `docs/product/spec.md`，接口见 `api-contract.md`。

## 1. 领域划分（包结构）

```
com.shangzhen.workbench
├─ common/        统一错误模型(ApiErrors)、分页、ID/时间、JSON 工具、品牌方访问校验(AccessGuard)
├─ auth/          登录、CSRF、/me（SecurityConfig 中的 AuthController）
├─ team/          品牌方(client)、团队成员、事件
├─ product/       商品库(SPU→SKU)、文件夹/分类树、完整度、商品解析档案(dossier，可挂 SPU 或 SKU)与版本
├─ asset/         资产库：素材、标签、收藏、成片/生产资料分区(含模特/穿搭/场景/套版/声音自有素材上传)、文件存取、导出与导出记录
├─ reference/     参考片库、参考片多维解析(结构+画风)
├─ creation/      创作：四种方式的入口编排、方案/分镜数据、专业对话会话
│   ├─ pipeline/  统一「方案→分镜→出片」流水线与状态机
│   ├─ mode/      RemakeMode / QuickMode / ProMode / StoryMode（仅入口与确认差异）
│   └─ spi/       内容生成扩展点（见 §5）
├─ generation/    出片任务：异步队列、进度、重试、费用估价/确认、调用记录、成片
├─ project/       项目(文件夹)、最近创作
├─ ads/           投放台（现 analytics/performance 迁入；计划/记录预留）
├─ knowledge/     知识库（预留，仅 SPI 与 501 桩）
└─ legacy/        尚未迁移、冻结的旧代码（只做搬迁，不再扩展）
```

模块依赖规则（单向，禁止循环）：`creation → product, reference, asset, generation, project`；`generation → asset, common`；`product → asset`；`ads → asset, generation`；`common` 不依赖任何业务模块。跨模块只调用对方的 `XxxFacade`（包内 public 接口），不直接访问对方表。ArchUnit 或 Maven 测试用于守卫（见 work-breakdown B1）。

## 2. 现有类 → 新模块迁移映射

| 现有类 | 目标模块 | 处理 |
|---|---|---|
| `WorkbenchApplication`, `Bootstrap` | 根包 | 保留 |
| `ApiErrors`, `Store`(通用部分), `MetricsService`, `NamingService` | `common` | 搬迁；`Store` 中 client/asset/job 数据访问分别拆入对应模块 Repository |
| `SecurityConfig`(含 /api/auth) | `auth` | 拆出 AuthController |
| `AccountService`, `TeamService`, `TeamController` | `team` | 搬迁，路径不变 |
| `ProductLibraryService/Controller`, `LibraryFolders` | `product` | 重构为 SPU + SKU 两级实体；文件夹逻辑通用化供 asset/reference/project 复用 |
| `ProductAnalysisService/Controller` | `product`（dossier） | 作为 `ProductAnalyzer` 默认实现；结果写入档案版本表 |
| `OssReferenceService`, `MediaService` | `asset` | 搬迁（文件存取） |
| `ReferenceLibraryService/Controller`, `ReferenceStoryboardService/Controller` | `reference` | 搬迁；分镜解析并入 `ReferenceAnalyzer` 默认实现 |
| `RemakeDraftService/Controller` | `creation/mode/remake` | 重写入口，沿用其「文案/提示词/渲染」逻辑为默认 `ShotComposer` |
| `ProjectFlowService/Controller` | 拆分：项目文件夹→`project`；方向/版本/一键→`creation` | 路径重构，旧路径保留一版兼容后删 |
| `DirectionFlowService` | `creation/pipeline`（方案阶段默认实现） | |
| `StoryFlowService`, `StoryScripts`, `SuggestionService` | `legacy`（Story 冻结）、`SuggestionService`→`ads` | Story 不对外开放 |
| `AiService`, `GeminiTextStream`, `SilvaMuxChat` | `generation/ai`（模型网关） | 统一经 `ModelGateway`，所有调用写 `usage_records` |
| `VideoApiClient`, `JobWorker` | `generation` | JobWorker 重写为通用任务执行器 |
| `VideoLibraryService/Controller`, `AdCheck` | `asset`（成片即素材）+ `creation`(合规校验 SPI) | `AdCheck` 作为 `ComplianceChecker` 默认实现 |
| `AnalyticsService/Controller`, `PerformanceService`, `CampaignProductController` | `ads` | 路径加 `/ads` 前缀 |
| `CollaborationController`（campaigns/works/team contacts） | 删除（「我的待办」整体下线） | 控制器、接口与数据表一并删除（Flyway V24，见 §7）；`ProjectService`、`StoryFlowService`、`ReferenceLibraryService`、`TeamService.workload` 中对 `work_flow` 的引用须先行清理 |
| `WorkbenchController`, `Models` | 按资源拆入各模块；`Models` 拆分 | 逐步 |

迁移原则：**先搬包不改行为 → 再改路径/契约 → 再重构实体**，每步可独立编译、`mvn test` 通过。

## 3. 统一流水线：方案 → 分镜 → 出片

### 3.1 核心实体
`creation`（一次创作）→ 当前 `plan`（方案）→ `storyboard`（分镜版本，含 `shot`）→ `render_job`（出片任务，每版本一个）。四种方式只是 `creation.mode` 与确认策略不同。

### 3.2 状态机（creation.stage）

```
DRAFT ──(QUICK 先经 GUIDING)──(输入齐备)──► PLANNING ──► PLAN_READY ──► STORYBOARDING ──► STORYBOARD_READY
   ──(确认分镜)──► ESTIMATING ──► AWAITING_COST_CONFIRM ──► RENDERING ──► DONE
任意阶段 → FAILED(可重试当前阶段) / CANCELED
```

确认策略 `ConfirmPolicy`：
- REMAKE：停在 `STORYBOARD_READY`（用户确认/改台词）和 `AWAITING_COST_CONFIRM`。
- QUICK：先停在 `GUIDING`（少量大白话对话选卖点与方向，至多约 3 轮，可跳过用推荐），之后自动穿过 `PLAN_READY`、`STORYBOARD_READY`（分镜可回看可改），停在 `AWAITING_COST_CONFIRM`（预算内免确认时直接穿过，阈值默认 0=始终确认）。非全自动，无完整度门槛。
- PRO：停在对话中产生的 `PLAN_READY`（方案由对话确定）与 `STORYBOARD_READY`、`AWAITING_COST_CONFIRM`。
- STORY：创建返回 409，不进入流水线。

`PipelineEngine` 统一推进：每阶段 = 一个 `StageHandler`（输入 creation → 输出阶段产物 → 下一阶段）；阶段执行放入异步任务（§4），完成后根据 `ConfirmPolicy` 决定自动前进或停下。各 Mode 只提供 `ConfirmPolicy` 与「入口 → DRAFT 输入」的转换。

### 3.3 输入固化
创建 creation 时固化「输入快照」：SKU id + **生效档案引用（owner 类型/id + 版本号）**、参考片 id + 解析结果版本、画风、时长/比例等参数及各自来源（`param_sources`）。之后上游数据变动不影响已创建的创作，保证可复盘。

## 4. 异步任务与费用估价确认

### 4.1 任务队列
- 表 `async_tasks`：通用任务（类型：`PRODUCT_ANALYZE`、`REFERENCE_ANALYZE`、`PLAN`、`STORYBOARD`、`RENDER`），字段含 `status(QUEUED|RUNNING|SUCCEEDED|FAILED|CANCELED)`、`progress`、`attempts`、`max_attempts`、`next_run_at`、`error_code`、`payload_json`、`result_json`、`locked_by/locked_at`。
- 执行器 `TaskRunner`：Spring `@Scheduled` + 数据库行锁（`SELECT … FOR UPDATE SKIP LOCKED`；H2 测试用乐观更新）领取任务，单实例也可运行；失败按指数退避重试，超过 `max_attempts` 置 FAILED；支持取消与手动重试（`POST /tasks/{id}/retry`）。
- 出片任务 `render_jobs` 沿用现有 `jobs` 表并扩展（见 §6），供应商轮询沿用 `VideoApiClient`。
- 前端通过轮询 `GET /creations/{id}`（含 stage/progress）或 `GET /tasks?creationId=` 获取进度；不引入 WebSocket。

### 4.2 费用估价与确认（仅模型调用费用，非支付）
- `CostEstimator`：根据分镜数、总时长、模型、版本数用价目表（`pricing_rules`，配置化）计算 `estimate`（总额 + 明细：文本/图像/视频分项），写入 `cost_estimates`。
- 阶段 `ESTIMATING` 产出估价；`AWAITING_COST_CONFIRM` 要求调用 `POST /creations/{id}/render` 并携带 `estimateId` 与 `confirmedAmount`（须等于当前估价，分镜变更使旧估价失效 → `409 ESTIMATE_STALE`）。
- 品牌方可设 `auto_confirm_under`（预算内免确认阈值）与月度预算提醒（仅提醒不扣费）。
- 所有模型调用（文本/图像/视频/解析）经 `ModelGateway`，写 `usage_records`（模型、用途、creation/task 关联、用量、估算费用、实际费用[可人工补录]、时间）。供应商实际费用人工核对。

## 5. 内容生成逻辑扩展点（供 AI 编导接入）

全部为 `creation/spi` 中的 Java 接口，Spring 通过 `@Component` 注册，`StrategyRegistry` 按 `strategyKey` 选择实现（默认 `default`，品牌方/创作可指定）。**本阶段仅提供默认实现（复用现有逻辑或占位），不编写提示词或编导策略内容。**

| 接口 | 职责 | 输入 → 输出 |
|---|---|---|
| `ProductAnalyzer` | 商品解析 | 商品素材/事实 → 档案维度条目 |
| `ReferenceAnalyzer` | 参考片多维解析 | 视频 → 结构(分镜数/时长/节奏/运镜/光圈景深) + 画风描述 |
| `StyleResolver` | 画风决策 | 参考片画风 + 用户选择 → 画风参数 |
| `PlanDirector` | 生成方案 | 输入快照 → `Plan`（方向、梗概、参数） |
| `StoryboardDirector` | 生成分镜 | Plan + 商品档案 [+参考结构] → `Shot[]`（台词、画面描述、时长、元素） |
| `GuideAgent` | 简易引导对话 | SKU 生效档案 + 对话历史 → 卖点/方向候选(`options`)与是否可结束 |
| `AssetExporter` | 素材导出（asset 模块） | 素材列表 + 格式 → 导出产物（默认 `FILE`：单个直下，多个 zip；`JIANYING` 剪映工程预留，返回 501） |
| `DirectorAgent` | 专业对话 | 会话历史 + 用户输入 → 回复 + 可选 Plan/参数提议 |
| `ShotComposer` | 分镜→出片提示 | Shot + 画风 + 商品 → 提供给视频模型的请求体 |
| `ComplianceChecker` | 合规校验 | Shot/文案 + 禁用词/平台规则 → 问题列表 |
| `DefaultsProvider` | 默认值推断 | 上下文 → 参数及来源（档案>品牌偏好>参考片>系统） |
| `CreationSeedProvider` | 数据→创作（预留） | 投放数据/商品事实 → 创作种子 |
| `KnowledgeProvider` | 知识库读取（预留） | 查询 → 品牌/平台规则片段 |

约定：SPI 入参出参均为不可变 DTO（放 `creation/spi/dto`），版本化（`schemaVersion`）；每次调用的实现标识与版本记录到产物 `generator` 字段，用于后续复盘与回放。

## 6. 数据模型（新增/修改的表）

沿用并保留：`app_users, clients, assets, projects, jobs, reviews, presets, metrics, audit_events, campaigns, work_flow, team_contacts, product_analyses, product_folders, product_profiles, product_understandings, project_*, job_*, qianchuan_accounts, performance_*, suggestion_*, client_members, team_events` 等（V1–V16）。新增迁移从 **V17** 起。

### 新增
| 表 | 关键字段 |
|---|---|
| `spus` | id, client_id, name, category, brand, shop, series_folder_id, facts_json(共性卖点/禁用词), cover_asset_id, legacy_group_id, revision, created_at, updated_at |
| `products`（即 SKU） | id, client_id, spu_id(NOT NULL), sku_code(unique per client), name, spec_label, facts_json(规格/价格/专属卖点), cover_asset_id, completeness(0–100), completeness_json, revision, created_at, updated_at |
| `product_dossiers` | owner_type(SPU/SKU), owner_id, current_version, draft_version, status(NONE/ANALYZING/PENDING_REVIEW/APPROVED/FAILED), updated_at；PK(owner_type, owner_id) |
| `product_dossier_versions` | id, owner_type, owner_id, version, dimensions_json, status(DRAFT/APPROVED/SUPERSEDED), analyzer(generator), approved_by, approved_at；UNIQUE(owner_type, owner_id, version) |
| `asset_library_meta` | asset_id(PK), library(PLATFORM/UPLOAD；「我的收藏」是 favorite 视图，「SPU 商品」页签是商品视图), section(OUTPUT/MATERIAL), category(MATERIAL 下：GENERAL/MODEL/OUTFIT/SCENE/TEMPLATE/VOICE), favorite, spu_id, sku_id, folder_id, shop, delivered_at, export_status(NOT_EXPORTED/EXPORTED), exported_at, export_count, tags_json(系统/自定义分开)。无渠道/推送字段 |
| `asset_exports` | id, client_id, asset_id, format(FILE/JIANYING…), batch_id, exported_by, exported_at |
| `creations` | id, client_id, project_id, mode(REMAKE/QUICK/PRO/STORY), stage, title, product_id(=SKU id), dossier_owner_type, dossier_owner_id, dossier_version, reference_asset_id, reference_analysis_id, input_snapshot_json, param_sources_json, strategy_key, current_plan_id, current_storyboard_id, created_by, revision, created_at, updated_at |
| `creation_plans` | id, creation_id, version, content_json, generator, created_at |
| `storyboards` | id, creation_id, version, style_json, generator, status(DRAFT/CONFIRMED), confirmed_at |
| `storyboard_shots` | id, storyboard_id, idx, duration_sec, dialogue, visual_json, elements_json, compliance_json, ref_asset_id |
| `creation_messages` | id, creation_id, kind(PRO/GUIDE), role, content, options_json/proposals_json, selected_json, created_at（专业对话与简易引导共用） |
| `reference_analyses` | id, asset_id, version, structure_json, style_json, status, analyzer, created_at（承接并迁移 `reference_storyboards` 数据） |
| `async_tasks` | 见 §4.1 |
| `cost_estimates` | id, creation_id, storyboard_id, amount, currency, breakdown_json, stale(bool), created_at |
| `usage_records` | id, client_id, creation_id, task_id, model, purpose, usage_json, est_cost, actual_cost(nullable), created_at |
| `client_settings` | client_id(PK), auto_confirm_under, monthly_budget, default_platform, default_ratio, default_duration, prefs_json |
| `pricing_rules` | key, model, unit, unit_price, enabled |

### 修改
- `jobs`：新增 `creation_id`, `storyboard_id`, `version_no`, `cost_estimate_id`, `error_code`, `attempts`；`output_name` 保留；成片完成后同时写入 `assets`（`kind=VIDEO`, `library=PLATFORM`）。
- `assets`：保持不变，新增元数据放 `asset_library_meta`（避免大表变更）。
- 资产库不再有推送/渠道概念；`asset_library_meta` 不含相关字段。
- `projects`：保留为旧流程表，迁移期内 `creation` 通过 `legacy_project_id` 可选关联；新「项目」文件夹沿用 `project_folders`，新增 `project_folder_items`(folder_id, creation_id)。

### 预留（本期不建表）
`ads_plans`, `ads_records`, `knowledge_docs`, `knowledge_calls`。

## 7. 迁移策略（Flyway）

1. 全部为**增量迁移**，从 `V17__` 起（V17 属 B1 的 client_settings/async_tasks 等平台表，不变），禁止修改 V1–V16。一个迁移一个主题：`V17`(B1)、`V18__spu_sku`、`V19__product_dossiers`、`V20__asset_library_meta_exports`、`V21__render_jobs`、`V22__creations_pipeline`、`V23__data_backfill`、`V24__drop_my_todo`、`V25__drop_legacy_campaign`。
2. 回填：`V23` 中以 SQL 将 `product_profiles/product_analyses` 的 `group_id` 转为「1 个 SPU + 1 个默认 SKU」（`legacy_group_id` 保留于 SPU）、已确认分析转为 SKU 档案 v1(`APPROVED`)、`reference_storyboards` 转 `reference_analyses`、`remake_drafts` 尽力转为 `creations(mode=REMAKE)`。回填需幂等（`WHERE NOT EXISTS`）。
3. 双写/兼容：旧路径接口保留一个迭代，读新表；全部前端切换后在 B6 中删除旧路径。
3a. **删除「我的待办」**（不保留）：`V24__drop_my_todo` 删除 `work_flow`、`team_contacts`；前置条件是代码已不再引用（见 §2 映射）。`campaigns` 被 `campaign_products`、`remake_drafts`、`work_flow` 外键引用，故在 V23 回填后由 `V25__drop_legacy_campaign` 依次删除 `campaign_products`、`remake_drafts`、`campaigns`（执行前确认 `campaign_suggestions` 等无外键依赖，有则同迁移处理）。V24/V25 为破坏性迁移，执行前备份。
4. 方言：SQL 同时通过 PostgreSQL 与 H2（PostgreSQL 模式）；避免方言特有函数，JSON 以 TEXT 存储（与现有一致）。
5. 每个迁移附带集成测试（Flyway 全量迁移 + 关键约束），CI 先 H2、发布前对 PostgreSQL 手动验证。
6. 回滚：不做反向迁移；以数据库备份为回滚手段，破坏性变更（删列删表）只在 B6（V24/V25）进行。

## 8. 非功能约定
- 统一错误：`{code, message, details?}`，`code` 为大写蛇形；校验 400、鉴权 401/403、不存在 404、冲突 409、预留 501。
- 乐观并发：可编辑资源带 `revision`，冲突返回 409 `REVISION_CONFLICT`。
- 日志不含凭据与完整提示词；密钥仅来自环境变量/按服务命名的 env 文件（遵守仓库凭据约定）。
