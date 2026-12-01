# 光影云 Node API

本目录保留模型联调 API、提示词策略和历史任务存储。光影云网页和部署入口见[项目说明](../README.md)。

## 启动与测试

需要 Node.js 20.19+、JDK 17+ 及 [H2 驱动](./backend/STORAGE.md)。默认监听本机回环地址。

```sh
cd xinliu
node work/production-server.cjs
node --test backend/test/*.test.cjs
```

服务启动后，`/api/health` 查看状态，`/api/openapi` 查看接口规范，`/api.html` 打开联调说明。早期独立「心流」主页及其离线产物已下线。

## 数据与模型

任务、素材索引、报价和事件存于 `backend/data/xinliu.mv.db`；媒体存于 `backend/data/files/`。初次使用 H2 时可导入旧 `state.json`。React + Java 应用使用独立的数据目录。

供应商接入与估价见 [SilvaMux 配置](./backend/PROVIDERS.md)。真实模型调用需要明确费用授权，实际费用以供应商记录为准。
