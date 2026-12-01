# 光影云

光影云是面向品牌方和电商服务商（DP）内容团队的视频创作工作台。产品目标是让用户选择商品、用自然语言描述想法，完成专业视频创作，并逐步支持素材管理、协作和投放复盘。

> **当前状态：开发中的集成快照，不是已完成的生产版本。** 新界面与后端模块已分批合并，部分流程仍使用旧入口或测试模拟接口，尚需联调和验收。

## 产品方向

- **复刻**：以参考视频为基础，结合商品资料生成创作方案。
- **简易**：选择商品 SKU，用简短的自然语言说明本次要表达的卖点。
- **专业**：通过对话与阶段性确认完善创意方向、剧本和分镜。
- **短剧**：面向电商短视频的故事化创作，后续支持引用知识库热点；当前尚未完成。

商品解析档案应经人工审核并可复用；视频素材以导出后继续剪辑为主要交付路径。投放台、知识库及热点能力仍在规划中。当前阶段不接入支付、充值、钱包、订阅或退款；模型调用的估价、预算、确认和记录仍需保留。

## 当前进展

- 前端：已合并新的首页、登录页、导航、资产库和商品库界面。资产库与商品库的新界面仍需与实际后端接口联调；新建项目仍可能进入旧流程。
- 后端：已合并基础任务与模型网关、SPU/SKU 和商品解析档案、资产库与参考片解析、视频出片任务模块。
- 验证：此前 B1–B4 集成后运行的后端全量测试通过；F1、F2 的构建和各自的模拟接口界面测试通过。不能据此认定完整业务链路已打通。
- 待办：新创作流程、短剧和专业模式设计与实现、知识库热点、前后端联调、旧接口清理，以及最终集成评审。旧测试数据表暂时保留。

产品决策与任务状态分别见 [`docs/product/direction.md`](docs/product/direction.md) 和 [`docs/orchestration/BOARD.md`](docs/orchestration/BOARD.md)。设计和接口文档是阶段性方案，后续实施前需核对最新产品决策和现有代码。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| `fronted/` | React、TypeScript、Vite 前端（目录名按现状保留） |
| `backend/` | Java 17、Spring Boot、Spring AI、JDBC、Flyway 后端 |
| `deploy/` | Docker Compose 与部署配置 |
| `docs/` | 产品方向、设计、架构和调研资料 |

旧版工作台与早期原型已从当前工作树移除，历史可从 Git 历史及本地标签 `legacy-xinliu-archive` 查阅。后端 Java 包名仍为 `com.shangzhen.workbench`，改名工作尚未执行。

## 本地启动

需要 Java 17、Maven 3.8+、Node.js 20.19+；本地粗剪需要支持 `libx264` 的 FFmpeg。

```bash
cd backend
mvn -s maven-settings.xml spring-boot:run
```

另开终端：

```bash
cd fronted
npm ci
npm run dev
```

访问 `http://127.0.0.1:5173`。前端通过 Vite 代理 `/api`，后端默认端口为 `8080`。管理员初始化及部署配置请查阅 [`deploy/README.md`](deploy/README.md) 和 [`deploy/.env.example`](deploy/.env.example)。

## 验证与部署

```bash
cd backend
mvn -s maven-settings.xml test

cd ../fronted
npm ci
npm run build
```

端到端测试请使用隔离的测试环境；相关说明见 [`fronted/README.md`](fronted/README.md)。Docker 启动、环境变量与备份说明见 [`deploy/README.md`](deploy/README.md)。

真实模型和视频供应商需要单独配置并可能产生费用。模型密钥、数据库密码及其他敏感凭据只存本地环境变量或被 Git 忽略的凭据文件，不写入前端、代码或文档。价格规则仍为占位信息，不能作为供应商实际账单。
