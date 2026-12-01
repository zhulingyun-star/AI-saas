# 光影云 主管模式章程

## 角色与模型

| 角色 | Orca agent | 模型 | 职责 | 可写范围 |
|---|---|---|---|---|
| 主管 | claude | Claude Opus 5.5 | 拆任务、定边界、验收、合并到 `integration` | `docs/orchestration/` |
| 产品/架构员 | claude | Claude Sonnet 5.5 | 产品方案、架构设计、API 契约（只写文档） | `docs/product/`、`docs/architecture/` |
| 后端员 | claude | Claude Sonnet 5.5 | 按契约实现后端 | 任务卡指定的 `backend/` 路径 |
| 前端 UI/UX 员 | codex | GPT 6.1 Terra | 页面、交互、视觉 | 任务卡指定的 `fronted/` 路径 |
| 评审/测试员 | codex | GPT 6 Luna | 交叉评审、跑测试，只读代码 | `docs/orchestration/reviews/` |

## 硬性规则

1. 每个员工独占一个 worktree 和分支（`worker/<角色>-<任务ID>`），从 `integration` 派生。
2. 只能修改任务卡「可写范围」内的文件；需要越界时用 `ask` 问主管，不得自行修改。
3. 跨模块依赖只通过 `docs/architecture/api-contract.md`，不直接改对方代码。
4. 凭据文件（`.env`、`*.env`、密钥）不进入任何 worktree、提交、日志或文档。这是底线。
5. 允许安装依赖；只运行任务卡列出的验收命令。评审员可运行更全面的测试。
6. 不接入支付、充值、钱包、订阅或退款。
7. 开工前先查 `BOARD.md`，避免重复工作；不做任务卡之外的工作。

## 流程

产品方向对齐（用户 + 主管）→ 架构员出方案 → 用户确认 → 主管拆任务卡 → 并行实现 → 评审员交叉检查 → 主管合并到 `integration` → 用户审集成 diff。
合并冲突由主管处理，无法处理时升级给用户。

## 省 token 约定

- 员工只读任务卡和其中列出的文档，不读整个仓库。
- 完成汇报只包含：改动文件列表、验收命令及结果、未解决问题，不粘贴大段代码。
- 主管只审 diff，非必要不重跑员工已跑过的检查。
