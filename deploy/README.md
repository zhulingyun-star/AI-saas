# 部署与运维

## 当前运行版本（2026-11-25）

产品入口使用 `fronted/` React 与 `backend/` Java，页面包括 `/p/new`、商品库、参考视频、资产库和团队管理。旧版 xinliu 源码存档已移除（可查 Git 历史），本次发布不含该入口。

当前线上访问端口为 **58271**，React 静态资源由 `deploy/react-server.cjs` 提供，同源代理到仅回环监听的 Java **58372**；只需开放 58271。两个用户级服务分别为 `lightshadow-cloud.service` 和 `lightshadow-java.service`。

Java 默认使用 SilvaMux。URL 和模型内置在 `application.yml`，发布脚本显式加载服务器私有 `shared/java-silvamux.env`（0600），凭据不打入发布包。SilvaMux 支持文字、商品图片理解、视频画面理解和 4–15 秒、480p、无声视频生成；出片请在页面选择 480p。

Java 使用文件型 H2，数据库与素材分别位于 `shared/react-java-data/workbench.mv.db` 和 `shared/react-java-data/media/`，重启保留。旧 Node 环境的 `shared/data/`、旧 release 和切换前备份均保留；两套数据库结构不同，旧记录没有自动合并进 Java 库。

线上在部署账号私有 runtime 目录使用 Java 17、公共 Java 根证书以及 FFmpeg/ffprobe。媒体运行时来自已有 Linux 容器的二进制与运行库，以私有动态加载器启动，不修改系统组件。发布过程见 `scripts/publish-react-java.sh`，切换前检查 Java 健康，失败恢复旧前端服务；备份在 `shared/backups/react-java-*`。

本地构建后运行（Node 20、Java 17）：

```bash
mvn -f backend/pom.xml -s backend/maven-settings.xml -DskipTests package
npm --prefix fronted run build
node deploy/run-local.cjs
```

本地启动器加载 `backend/silvamux.env`。初次配置时从 `backend/silvamux.env.example` 新建私有文件、设置权限 0600，再填写 SilvaMux Key。没有私有配置时只能浏览页面和使用本地草稿。

远程分支原用的 Gemini（`gemini-4-hydrogen`）和 Seedance（`seedance-2.5-m6`）在 `upstream` profile 中保留。获得对应的网关和 Key 后，配置 `backend/upstream.env`（0600，使用 `AI_*` / `VIDEO_API_*` 字段），本地用 `node deploy/run-local.cjs --backup` 切换。Compose 则设置 `SPRING_PROFILES_ACTIVE=upstream`。切换前请等待当前供应商的生成任务全部结束，应用不会自动向另一渠道重发任务。

本地前端为 `http://127.0.0.1:5173`，Java 为 `127.0.0.1:8081`，H2 为 `backend/data/workbench.mv.db`。`FFMPEG_PATH`、`FFPROBE_PATH` 可指定本机媒体工具，`LOCAL_API_PORT` 可更换后端端口。

## 原有 Docker Compose 部署方式

要求 Docker Engine 与 Compose v2。所有命令在仓库根目录执行。

```bash
cp deploy/.env.example deploy/.env
# 使用编辑器替换管理员与数据库密码
# 如部署 HTTPS，设置 COOKIE_SECURE=true

docker compose --env-file deploy/.env -f deploy/compose.yml config --quiet
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --build
docker compose --env-file deploy/.env -f deploy/compose.yml ps
docker compose --env-file deploy/.env -f deploy/compose.yml logs --tail=100 backend
```

浏览器访问 `http://127.0.0.1:8088`。默认仅监听主机回环，远程服务器可先用 SSH 本地端口转发访问。对外发布使用正式域名、HTTPS 和反向代理；如需改变监听地址，明确编辑 Compose ports。当前不包含云账号、域名或证书占位以外的自动发布操作。

后端镜像多阶段构建 Java 17 JAR，运行时安装 FFmpeg，以非 root 用户运行。前端通过 Node 20 构建，Nginx 提供静态资源、SPA 路由与同源 API 代理。后端和数据库不映射主机端口。健康检查依次等待数据库和应用就绪。

## 数据持久化与备份

`postgres-data` 保存数据库，`media-data` 保存上传素材、MP4、SRT。备份必须同时覆盖二者，否则记录与媒体可能不一致。建议在暂停写入窗口执行：

```bash
mkdir -p backups
docker compose --env-file deploy/.env -f deploy/compose.yml exec -T postgres pg_dump -U workbench -d workbench > backups/workbench.sql
# 如需一致快照，先暂停提交任务并等待正在运行的粗剪结束，再暂停后端写入
# 使用运维平台备份命名卷 media-data，或在 backend 容器内只读打包 /app/data/media
```

不要把包含用户数据的备份提交到 Git。恢复先停止后端，将 SQL 恢复到空 PostgreSQL 库，恢复对应媒体卷，再启动后端。迁移使用 Flyway，已有迁移不要改写，新增 V2/V3 文件演进。

```bash
# 正常停止，保留数据卷
docker compose --env-file deploy/.env -f deploy/compose.yml down
# 更新代码并部署
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --build
```

不建议对含正式数据的环境执行 `down -v`，它会删除命名数据卷。

## 故障定位

- 登录 403：从同一个 Nginx/Vite 地址访问；刷新获取新 CSRF token。HTTP 环境不要开启 secure cookie。
- 模型调用 502：核对 AI_MODE、地址、模型名称与密钥。不会向前端返回密钥或供应商原始错误。
- 制作 FAILED：核对素材是否可解码、FFmpeg 是否含 libx264、文件卷是否可写。单镜头处理有 180 秒超时，失败需重新提交。
- 服务重启：会话失效，需要重新登录；先前 RUNNING 作业标记失败，QUEUED 作业继续。已完成文件保留。
- 密码环境变量更新不生效：bootstrap 只在账号不存在时创建账号，不自动覆盖已有密码。正式密码管理界面待实现。

当前仅支持一个后端实例；请勿使用 `--scale backend=...`。多实例需要共享 Session、worker 租约/重启恢复和对象存储改造。
