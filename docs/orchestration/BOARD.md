# 任务看板

状态：`待办` / `进行中` / `待评审` / `已合并` / `阻塞`

| ID | 任务 | 角色 | 依赖 | 状态 | 分支 |
|---|---|---|---|---|---|
| P0 | 产品方向对齐 | 用户 + 主管 | - | 已完成 | - |
| A1 | 产品方案与信息架构（含资产库、商品前置解析、四种创作方式、投放台与知识库预留） | 产品/架构员 | P0 | 已合并 | 60a99b8 |
| A2 | 后端模块化架构、数据模型与 API 契约 | 产品/架构员 | A1 | 已合并 | 60a99b8 |
| A3 | 设计规范（视觉 token、组件、页面线框） | 前端 UI/UX 员 | A1 | 已合并（F1） | a970b42 |
| A2r | 按用户决策修订产品与架构文档 | 产品/架构员 | 用户决策 | 已合并 | b2ecfb3 |
| B1 | 后端基础与平台层 | 后端员 | A2 | 已合并 | fb4fbc3 |
| F1 | 外壳、首页、导航、登录页、设计规范（含 A3） | 前端 UI/UX 员 | A2r | 已合并 | a970b42 |

备注：F1 经主管授权额外修改 fronted/README.md、src/pages/Campaigns.tsx、src/pages/Studio.tsx、src/pages/team/Sidebar.tsx（仅移除待办与联系人入口）。
| R1 | 调研 WellFlow 与易小剧漫剧 | 评审/调研员（GPT 6 Luna） | - | 已合并 | 5bb0520 |
| A4 | 短剧与专业模式、新建项目流程设计 | 产品/架构员 | R1 | 已中断，未完成 | arch-a1a2（未提交草稿） |
备注：B6 派发时须说明删表迁移（V24、V25）暂缓，只删代码与接口，旧表保留至用户确认。
F1 遗留：首页「故事」需改名「短剧」；新建项目入口仍走旧流程，待 A4 后迁移；src/pages/projects/Sidebar.tsx 未引用的待办文本待清理；前端包大于 500kB 待按路由拆分。
B1 遗留：AiService 记录 usage 时 client_id 为空，需 B2 至 B5 调用时传入客户；Jackson non_null 导致契约 null 字段被省略，需统一；估价规则与 pricing_rules 默认价为占位值，待用户确认；ProductAnalysisTest 偶发失败（同微秒 created_at 排序），由 B2 修复。
| B2 | 商品库与解析档案（SPU/SKU） | 后端员 | B1 | 已合并 | 24ec503 |
| B3 | 资产库与参考片解析 | 后端员 | B1 | 已合并 | 141f004 |
| B4 | 出片与任务执行 | 后端员 | B1 | 已合并 | 8e7f57d |
| F2 | 资产库与商品库前端 | 前端 UI/UX 员 | F1 | 已合并 | 2712ac6 |
| B5 | 创作流水线与四种方式 | 后端员 | B2 B3 B4 A4 | 待办 | - |
| F3 | 复刻、简易、短剧创作流程前端 | 前端 UI/UX 员 | F1 A4 | 待办 | - |
| F4 | 专业对话、项目与用量前端 | 前端 UI/UX 员 | F1 A4 | 待办 | - |
| B6 | 投放台/知识库迁移与旧接口清理（不删表） | 后端员 | B5 F2-F4 | 待办 | - |
| RV | 集成评审与全量测试 | 评审员（GPT 6 Luna） | 全部 | 待办 | - |
B4 遗留：出片轮询占用单一 TaskRunner 线程，并发出片会串行；成片资产的库与分区暂存在 assets.metadata，需与 B3 对齐；旧 JobWorker 与 VideoApiClient 仍在根包，由 B6 处理。
清理：已删除 xinliu/、production-workbench/ 与根目录旧原型（9df017a），备份标签 legacy-xinliu-archive；Java 包名改为 com.guangyingyun 放在全部员工合并之后。
集成：B1 至 B4 合并后 mvn test 全绿；PlatformBaseTest 三方冲突已由主管解决（测试处理器改用 TEST_FATAL、TEST_ALWAYS_FAILS）。B5 须实现 ProductUsage、AssetUsageChecker、AssetLinkResolver，并让出片调用 AssetFacade.registerOutput 以对齐 B4 的 metadata 暂存。
