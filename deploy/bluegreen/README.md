# 光影云蓝绿热更新（阿里云测试服务器）

更新时不打断正在跑的任务，登录也不掉线。

## 结构

```
外网 :58271 ── lightshadow-router（router.cjs，按 slots/active 转发）
                 ├─ blue ： lightshadow-web@blue :58281 → lightshadow-java@blue :58381
                 └─ green： lightshadow-web@green:58282 → lightshadow-java@green:58382
两个槽共用 shared/ 下的 H2 库（AUTO_SERVER，端口只监听本机）、媒体目录和 java-silvamux.env
```

服务器目录 `~/apps/lightshadow-cloud/`：

| 位置 | 作用 |
|---|---|
| `bluegreen/bg.sh`、`bluegreen/router.cjs` | 发布脚本、入口 |
| `slots/active` | 当前在线的槽（blue / green） |
| `slots/blue`、`slots/green` | 指向 `releases/<版本>` 的链接 |
| `slots/<槽>.env` | 端口、`RECOVER`（启动时是否把 RUNNING 任务判为中断） |
| `slots/<槽>.drain` | 排空标记：`pause` 停领新任务，`exit` 做完手上的就退出 |

## 发布

1. 本机构建：前端 `fronted` 里 `npm run build`；后端用 builder 镜像 `mvn test package`。
2. 在服务器建版本目录 `releases/react-java-<日期>-<提交>/`，放 `app.jar`、`web/`、`react-server.cjs`、`demo-data/`、`RELEASE.txt`（没变的部分从上一版复制）。
3. 发布：`~/apps/lightshadow-cloud/bluegreen/bg.sh deploy react-java-<日期>-<提交>`

脚本做的事：

1. 旧槽写 `pause`，停领新任务，网页照常用，手上的任务照常做。
2. 新版本装进空闲槽，以 `RECOVER=false` 启动，健康检查通过后改 `slots/active`，新请求走新槽。
3. 旧槽写 `exit`：手上的商品分析、拆参考视频、复刻文案、出片提交都做完，正在处理的请求都返回后，它自己正常退出。已经提交给供应商的出片由新槽按任务编号接着查，不会重复提交。

新槽健康检查不过时，脚本会自动撤掉暂停，旧槽继续服务，什么都不变。

其他命令：

- `bg.sh status`：查看两个槽的状态。
- `bg.sh rollback`：切回上一个槽里的版本，同样不打断任务。

## 注意

- **数据库迁移只加不删**：交接期间新旧两版同时连同一个库，旧版要能在新表结构上继续跑。要删列、改列时，分两次发布。
- **改 `router.cjs` 要重启入口**：重启会断开当时的连接，所以入口尽量不改。改 `lightshadow-java@.service` 或 `lightshadow-web@.service` 后，执行一次 `systemctl --user daemon-reload` 即可，下次 deploy 时新槽就会用上。
- **旧槽收尾超过 10 分钟**：脚本先返回，旧槽做完后会自己退出。它还没退出前，不能再发下一版（脚本会拦住）。
- 2026-12-13 从单实例迁过来，旧服务 `lightshadow-cloud` / `lightshadow-java` 已停用。迁移前的配置和库备份在 `shared/backups/bluegreen-c22b71e-*`。
