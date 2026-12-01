# 光影云 API 契约

> 前后端均以本文为准。字段名 camelCase，时间 ISO-8601 UTC 字符串，金额为十进制字符串（如 `"12.50"`），ID 为字符串。
> 背景见 `docs/product/spec.md`、`docs/architecture/backend.md`。

## 0. 通用约定

- 前缀：`/api`。品牌方范围资源：`/api/clients/{client}/...`（`{client}` = 品牌方 id，访问需通过品牌方权限校验）。
- 鉴权：现有会话 + CSRF（`GET /api/auth/csrf`，写请求带 header）。未登录 `401`，无权限 `403`。
- 错误体：`{ "code": "PRODUCT_NOT_APPROVED", "message": "...", "details": {} }`。
- 状态码：`200` 读取/更新；`201` 创建；`202` 已受理的异步任务；`204` 删除；`400 VALIDATION_FAILED`；`404 NOT_FOUND`；`409` 冲突（`REVISION_CONFLICT`、`ESTIMATE_STALE`、`MODE_NOT_AVAILABLE`、`PRODUCT_NOT_APPROVED`、`PRODUCT_INCOMPLETE`、`STAGE_INVALID`）；`501 FEATURE_RESERVED`。
- 分页：`?page=1&pageSize=24` → `{ items:[], total, page, pageSize }`。
- 并发：可编辑资源带 `revision`，更新时回传，不一致 `409 REVISION_CONFLICT`。
- 异步：返回 `202` + `{ taskId }`；查询 `GET /tasks/{taskId}`。
- 迁移说明：标注【新】为新接口；标注【旧→新】旧路径在前端全部切换前保留，之后由 B6 删除；未列出的现有接口（团队、品牌方、认证）保持不变。

## 1. 通用枚举

| 名称 | 值 |
|---|---|
| `mode` | `REMAKE` `QUICK` `PRO` `STORY`（STORY 不可创建） |
| `stage` | `DRAFT` `PLANNING` `PLAN_READY` `STORYBOARDING` `STORYBOARD_READY` `ESTIMATING` `AWAITING_COST_CONFIRM` `RENDERING` `DONE` `FAILED` `CANCELED` |
| `taskStatus` | `QUEUED` `RUNNING` `SUCCEEDED` `FAILED` `CANCELED` |
| `dossierStatus` | `NONE` `ANALYZING` `PENDING_REVIEW` `APPROVED` `FAILED` |
| `library` | `PLATFORM` `UPLOAD` `FAVORITE`(视图) `PRODUCT` `TEMPLATE` `MODEL` `OUTFIT` `SCENE` |
| `pushStatus` | `PENDING_PUSH` `PUSHED` `ARCHIVED` |
| `channel` | `QIANCHUAN` `OFFICIAL` `XIAOHONGSHU` `NONE` |
| `style` | `FOLLOW_REFERENCE` `2D` `3D` `REALISTIC` `COMIC` |

## 2. 系统与首页

### GET `/api/system`
`200` `{ aiMode, videoProviderConnected, features:{ ads:false, knowledge:false, story:false } }`（features 新增，前端据此显示占位）。

### GET `/api/clients/{client}/home` 【新】
首页聚合。`200`
```json
{ "recent": [ CreationSummary ], "running": [ TaskSummary ], "projects": [ ProjectSummary ],
  "recentOutputs": [ AssetSummary ] }
```
`CreationSummary`: `{ id, title, mode, stage, progress, productName, coverUrl, updatedAt }`；`TaskSummary`: `{ id, type, creationId, status, progress, message }`。

### GET `/api/clients/{client}/settings` / PUT 【新】
`{ autoConfirmUnder:"0.00", monthlyBudget:"0.00"|null, defaultPlatform, defaultRatio, defaultDurationSec, revision }`。PUT 回传 revision。

## 3. 商品库（product）

`ProductSummary`: `{ id, skuCode, name, category, shop, seriesFolderId, coverUrl, completeness:0-100, dossierStatus, quickReady:boolean, updatedAt }`
`Product`（详情）= Summary + `{ facts:{ sellingPoints:[string], specs:[{name,value}], price:{list:"0.00",promo:"0.00"|null}, bannedWords:[string] }, completenessItems:[{key,label,done,hint}], assetCounts:{image,video,ref}, revision }`

| 方法 路径 | 说明 | 成功 |
|---|---|---|
| GET `/clients/{client}/products?q=&folderId=&shop=&dossierStatus=&quickReady=&page=` | 列表（folderId=`none` 未分类） | 200 分页 `ProductSummary` |
| POST `/clients/{client}/products` | 请求 `{ skuCode?, name, category?, shop?, coverAssetId?, facts? }`；创建后自动触发解析（有主图时） | 201 `Product` |
| GET `/clients/{client}/products/{id}` | 详情 | 200 |
| PUT `/clients/{client}/products/{id}` | 更新事实/基础信息，带 `revision` | 200 |
| DELETE `/clients/{client}/products/{id}` | 软删；有创作引用时 `409` | 204 |
| POST `/clients/{client}/products/import` | multipart：`table`(csv/xlsx) + 可选 `assets`(zip，文件名匹配 SKU) | 202 `{taskId}` |
| GET `/clients/{client}/products/{id}/assets` | 该商品素材（同资产库 Asset，按 type 筛选） | 200 分页 |
| PUT `/clients/{client}/products/{id}/folder` | `{ folderId|null }` | 200 |
| 文件夹（系列/分类树）GET/POST `/clients/{client}/product-folders`，PUT/DELETE `/clients/{client}/product-folders/{id}` | 沿用现有路径与体 | 同现有 |

【旧→新】`/product-library`、`/product-groups/{anchor}/**` 保留只读兼容至 B6。

### 商品解析档案
`Dossier`: `{ productId, status, currentVersion:int|null, draftVersion:int|null, versions:[{version,status,approvedBy,approvedAt}], dimensions:[ Dimension ] }`
`Dimension`: `{ key, label, items:[{ id, text, source:"AI"|"USER", confidence:0-1, confirmed:boolean }] }`
维度键默认：`sellingPoints` `audience` `scenes` `specs` `visuals` `compliance` `usableAssets`（可扩展，前端按返回的 `dimensions` 动态渲染）。

| 方法 路径 | 说明 | 成功 |
|---|---|---|
| GET `/clients/{client}/products/{id}/dossier?version=` | 默认返回草稿（若有）否则当前生效版本 | 200 `Dossier` |
| POST `/clients/{client}/products/{id}/dossier/analyze` | 触发/重新解析，生成新草稿 | 202 `{taskId}` |
| PUT `/clients/{client}/products/{id}/dossier/draft` | 编辑草稿：`{ dimensions:[...], baseVersion }` | 200 `Dossier` |
| POST `/clients/{client}/products/{id}/dossier/approve` | 确认草稿，生成新版本并生效；草稿中存在未确认条目时需 `{ confirmAll:true }` | 200 `Dossier`；无草稿 `409 STAGE_INVALID` |
| GET `/clients/{client}/products/{id}/dossier/versions` | 版本列表 | 200 |

## 4. 资产库（asset）

`Asset`: `{ id, name, type:"IMAGE"|"VIDEO"|"DOC"|"AUDIO", library, mime, sizeBytes, width, height, durationSec, url, thumbUrl, product:{id,name,skuCode,seriesName}|null, shop, channel, pushStatus, favorite, tags:{ system:[string], custom:[string] }, creator, createdAt, deliveredAt, plan, source:{ creationId|null }, revision }`

| 方法 路径 | 说明 | 成功 |
|---|---|---|
| GET `/clients/{client}/assets?library=&view=asset\|task&folderId=&productId=&type=&q=&shop=&createdFrom=&createdTo=&deliveredFrom=&deliveredTo=&pushStatus=&channel=&favorite=&sort=createdAt:desc&page=` | 列表 | 200 分页 |
| GET `/clients/{client}/assets/counts` | 各库页签计数 `{ PLATFORM:n, UPLOAD:n, FAVORITE:n, PRODUCT:n, TEMPLATE:0, MODEL:0, OUTFIT:0, SCENE:0 }` | 200 |
| POST `/clients/{client}/assets` | multipart 上传（`file`, `library`=UPLOAD 默认, `productId?`, `folderId?`, `tags?`），可多文件 | 201 `[Asset]` |
| GET `/clients/{client}/assets/{id}` | 详情（含前后翻页 `prevId`,`nextId`，按当前筛选需传同样查询参数） | 200 |
| PUT `/clients/{client}/assets/{id}` | `{ name?, productId?, folderId?, shop?, channel?, tags?, revision }` | 200 |
| PUT `/clients/{client}/assets/{id}/favorite` | `{ favorite:boolean }` | 200 |
| POST `/clients/{client}/assets/batch` | `{ ids:[], action:"tag"\|"move"\|"favorite"\|"unfavorite"\|"delete"\|"push"\|"archive", params:{} }` | 200 `{ succeeded:n, failed:[{id,code}] }` |
| GET `/clients/{client}/assets/{id}/file` | 原文件（沿用） | 200 |
| DELETE `/clients/{client}/assets/{id}` | 被创作引用时 `409 ASSET_IN_USE` | 204 |
| GET `/clients/{client}/asset-folders` / POST / PUT / DELETE | 分类树（系列/商品/自定义），体同 product-folders | 同上 |
| 再创作 | 前端携带 `assetId` 调用 `POST /creations`（`seedAssetId`） | — |

「推送至千川」：`batch action=push` 仅置 `pushStatus=PUSHED`（真实投放对接属 ads 阶段，响应带 `note:"仅标记，未真实推送"`）。

【旧→新】`/assets`(WorkbenchController)、`/reference-library`、`/references/{asset}/**`、`/video-library` 保留兼容；参考片归入 `library=UPLOAD&type=VIDEO&tag=reference` 或 `kind` 过滤 `refOnly=true`。

## 5. 参考片解析（reference）

`ReferenceAnalysis`: `{ id, assetId, version, status:"QUEUED"|"RUNNING"|"READY"|"FAILED", structure:{ shotCount, durationSec, rhythm, shots:[{ idx, startSec, endSec, camera, aperture, dof, summary, thumbUrl }] }|null, style:{ detected:"2D"|"3D"|"REALISTIC"|"COMIC", description }|null, error }`

| 方法 路径 | 说明 | 成功 |
|---|---|---|
| POST `/clients/{client}/references/{assetId}/analyze` | 触发解析（幂等：已有 READY 且未指定 `force` 则直接返回） | 202 `{taskId, analysisId}` |
| GET `/clients/{client}/references/{assetId}/analysis` | 最新解析 | 200 / 404 |
| POST `/clients/{client}/references` | 以链接导入参考片 `{ url, name? }` | 201 `Asset` + 自动触发解析 |

【旧→新】`/assets/{asset}/storyboard`(GET/POST/PUT)、`DELETE /assets/{asset}/reference` 保留兼容。

## 6. 创作（creation）统一接口

四种方式共用。`Creation`:
```json
{ "id", "title", "mode", "stage", "progress": 0, "projectId": null,
  "product": {"id","name","dossierVersion":2}, "reference": {"assetId","analysisId"}|null,
  "params": { "style":"FOLLOW_REFERENCE", "ratio":"9:16", "durationSec":30, "shotCount":null, "versions":1 },
  "paramSources": { "style":"REFERENCE", "ratio":"REFERENCE", "durationSec":"BRAND_DEFAULT" },
  "plan": Plan|null, "storyboard": Storyboard|null,
  "estimate": Estimate|null, "outputs": [ Output ],
  "pendingAction": "CONFIRM_STORYBOARD"|"CONFIRM_COST"|"FIX_DOSSIER"|null,
  "error": { "code","message","retryable" }|null, "revision": 3, "createdAt","updatedAt" }
```
`paramSources` 取值：`USER` `DOSSIER` `BRAND_DEFAULT` `REFERENCE` `SYSTEM`。
`Plan`: `{ id, version, content:{...不透明对象，结构由 PlanDirector 定义，前端按 title/summary 展示}, generator }`
`Storyboard`: `{ id, version, status:"DRAFT"|"CONFIRMED", style, shots:[ Shot ] }`
`Shot`: `{ id, idx, durationSec, dialogue, visual:{ description, camera? }, elements:[{ id, kind:"PERSON"\|"PROP"\|"TEXT"\|"PRODUCT", label, assetId? }], compliance:[{ level:"WARN"\|"BLOCK", text }], refThumbUrl? }`
`Estimate`: `{ id, amount:"12.50", currency:"CNY", breakdown:[{ item, amount }], stale:boolean }`
`Output`: `{ jobId, versionNo, status, progress, assetId, url, thumbUrl, error:{code,message}|null }`

### 创建与读取
| 方法 路径 | 请求 | 成功 / 错误 |
|---|---|---|
| POST `/clients/{client}/creations` | 见下表 | 201 `Creation`；`409 MODE_NOT_AVAILABLE`(STORY)、`409 PRODUCT_NOT_APPROVED`(商品档案未审核，`details.productId`)、`409 PRODUCT_INCOMPLETE`(QUICK 未达标，`details.missing`) |
| GET `/clients/{client}/creations?mode=&stage=&productId=&projectId=&q=&page=` | — | 200 分页 `CreationSummary` |
| GET `/clients/{client}/creations/{id}` | — | 200 `Creation` |
| PUT `/clients/{client}/creations/{id}` | `{ title?, params?, projectId?, revision }`（仅 DRAFT 到 STORYBOARD_READY 之间） | 200 |
| DELETE `/clients/{client}/creations/{id}` | 取消并归档 | 204 |

创建请求体 `CreateCreation`：
```json
{ "mode": "REMAKE", "productId": "...", "referenceAssetId": "..."|null,
  "seedAssetId": null, "projectId": null, "title": null,
  "params": { "style":null, "ratio":null, "durationSec":null, "shotCount":null, "versions":null },
  "autoStart": true }
```
规则：REMAKE 必填 `referenceAssetId`；QUICK 只需 `productId`；PRO 只需 `productId`；`params` 中为 null 的由后端 `DefaultsProvider` 按来源链填充并写入 `paramSources`。`autoStart=true` 立即开始流水线（QUICK 恒为 true）。

### 流水线推进
| 方法 路径 | 说明 | 成功 / 错误 |
|---|---|---|
| POST `.../creations/{id}/start` | 从 DRAFT 开始（autoStart=false 时） | 202 `{taskId}` |
| GET `.../creations/{id}/plan` / PUT | 查看/编辑方案（`{content, revision}`），保存产生新版本 | 200 |
| POST `.../creations/{id}/plan/regenerate` | 重新生成方案 | 202 |
| PUT `.../creations/{id}/storyboard` | 编辑分镜：`{ style?, shots:[{id?,idx,durationSec,dialogue,elements}], baseVersion }`，保存产生新版本并使旧估价失效 | 200 `Storyboard` |
| POST `.../creations/{id}/storyboard/shots/{shotId}/rewrite` | `{ instruction?: string }` 单镜重写（大白话） | 202 |
| POST `.../creations/{id}/storyboard/confirm` | 确认分镜，进入估价 | 200 `Creation`（stage=ESTIMATING→AWAITING_COST_CONFIRM）；存在 BLOCK 级合规问题 `409 COMPLIANCE_BLOCKED` |
| GET `.../creations/{id}/estimate` | 当前估价 | 200 `Estimate` |
| POST `.../creations/{id}/render` | `{ estimateId, confirmedAmount, versions? }` 确认费用并出片；`confirmedAmount` 必须等于估价 | 202 `{taskId}`；`409 ESTIMATE_STALE`、`409 STAGE_INVALID` |
| POST `.../creations/{id}/retry` | 重试失败阶段 | 202 |
| POST `.../creations/{id}/cancel` | 取消 | 200 |
| POST `.../creations/{id}/fork` | `{ mode }` 基于此再创作（复制为新 creation，不覆盖） | 201 `Creation` |

### 专业模式对话（仅 mode=PRO）
| 方法 路径 | 说明 |
|---|---|
| GET `.../creations/{id}/messages` | `[{ id, role:"user"\|"assistant", content, proposals:[Proposal], createdAt }]` |
| POST `.../creations/{id}/messages` | 请求 `{ content }`；响应 `200` `{ message: assistantMessage }`（默认实现为占位回复；真实编导由 `DirectorAgent` 接入后无需改契约） |
| POST `.../creations/{id}/messages/{msgId}/proposals/{pid}/adopt` | 采纳提议，更新 plan/params，stage→PLAN_READY |

`Proposal`: `{ id, kind:"DIRECTION"\|"PARAMS", title, summary, params? }`。

### 任务与进度
| GET `/clients/{client}/tasks?creationId=&status=&type=` | 200 `[Task]` |
| GET `/clients/{client}/tasks/{id}` | 200 `Task` |
| POST `/clients/{client}/tasks/{id}/retry` / `cancel` | 202 / 200 |

`Task`: `{ id, type, status, progress:0-100, message, creationId, error:{code,message}|null, createdAt, updatedAt }`。

【旧→新】`/projects/{id}/flow|settings|directions/**|one-click/run|storyboard/**|versions`、`/campaigns/.../remake/**`、`/jobs`（提交）保留兼容，前端迁移完毕后删除；`/projects/{id}/story/**` 冻结（返回 `409 MODE_NOT_AVAILABLE`）。

## 7. 成片与评审（generation）

| 方法 路径 | 说明 |
|---|---|
| GET `/clients/{client}/outputs?creationId=&productId=&page=` | 成片列表（=素材库 `library=PLATFORM&type=VIDEO` 的视图） |
| GET `/clients/{client}/jobs/{id}/file` | 成片文件（沿用） |
| PUT `/clients/{client}/jobs/{id}/verdict` | 沿用 |
| GET/POST `/clients/{client}/jobs/{id}/reviews` | 沿用 |
| GET `/clients/{client}/usage?from=&to=&creationId=` | 模型调用记录 `{ items:[{ id, model, purpose, estCost, actualCost|null, creationId, createdAt }], totalEst, totalActual|null }` |
| PUT `/clients/{client}/usage/{id}/actual-cost` | 人工核对填写供应商实际费用 `{ actualCost }` |

## 8. 项目（project）

`ProjectSummary`: `{ id, name, folderId, creationCount, outputCount, updatedAt }`

| 方法 路径 | 说明 |
|---|---|
| GET `/clients/{client}/projects` | 列表（沿用路径，响应改为 ProjectSummary 数组；旧字段兼容至 B6） |
| POST `/clients/{client}/projects` | `{ name, folderId? }` → 201 |
| PUT `/clients/{client}/projects/{id}` | `{ name?, folderId? }` |
| GET `/clients/{client}/projects/{id}` | `{...ProjectSummary, creations:[CreationSummary]}` |
| 项目文件夹 | 沿用 `/project-folders` |

## 9. 投放台（ads，预留）

- 迁移：现有 `/clients/{client}/analytics/**`（概览、账户、导入、素材、汇总、商品、建议、规则）整体平移为 `/clients/{client}/ads/**`，请求/响应体不变；旧路径保留兼容至 B6。
- 预留（全部 `501 FEATURE_RESERVED`）：`GET /clients/{client}/ads/dashboard`、`/ads/plans`、`/ads/records`。
- 预留响应体：`{ "code":"FEATURE_RESERVED", "message":"投放台功能后续开放" }`。

## 10. 知识库（knowledge，预留）

全部 `501 FEATURE_RESERVED`：`GET /clients/{client}/knowledge/{docs|search|graph|calls}`、`POST /clients/{client}/knowledge/ask`。

## 11. 删除的接口（随「我的待办」下线）

`GET/POST /clients/{c}/campaigns`、`PUT /campaigns/{id}`、`GET /works`、`PUT /works/{id}/flow`、`POST /works/bulk-flow`、`GET/POST /team`（contacts）。前端移除调用后（F1 完成后）由 B6 删除，返回 `404`。

## 12. 前端对接要点

- 创作页只依赖 `Creation.stage` 与 `pendingAction` 决定显示哪一屏与主按钮，不自行推断流程。
- `paramSources` 用于渲染「来源：商品档案」等标注。
- 轮询：`stage` 为 `PLANNING|STORYBOARDING|ESTIMATING|RENDERING` 时每 2s 轮询 `GET /creations/{id}`，其余状态停止。
- 费用确认弹窗只展示 `estimate`，提交 `render` 时回传 `estimateId` + `confirmedAmount`。
