# Gam 技术栈：monorepo 内的 TypeScript DSH 插件与 Python FastAPI 服务端

**结论**：Gam 采用 monorepo 源码方案，`apps/` 下分别存放 DSH 插件与中心服务端。插件使用 DSH 官方技术栈（TypeScript + React 19），服务端使用 Python（FastAPI + uvicorn），二者通过 WebSocket 与 HTTP 通信。DSH 插件机制与选型依据详细参考 [dsh-plugin-tech-stack.md](deepseek-harness/dsh-plugin-tech-stack.md)。

## 1. 仓库结构：插件与服务端是 apps/ 下的两个应用

```text
apps/
  plugin/   # DSH 插件：宿主端与 Web 界面，TypeScript，pnpm 管理
  server/   # 中心服务端：Python，uv 管理
```

## 2. 技术栈：插件端沿用 DSH 官方做法，服务端使用 FastAPI

| 层 | 技术 |
| --- | --- |
| DSH 插件宿主端 | TypeScript、ESM，tsdown 构建，Node `^24.22.3`；`@deepseek-ai/cordis`、`@deepseek-ai/dsh-*` 同时声明在 `peerDependencies` 与 `devDependencies` |
| DSH 插件 Web 界面 | React 19（由 DSH 提供，插件不打包）、CSS Modules + `clsx`、DSH `ui-primitives` 组件与 `--dsw-alias-*` 主题 token，通过 UI 槽位挂载 |
| 插件与服务端通信 | WebSocket 传输实时消息，HTTP 处理普通请求 |
| 中心服务端 | Python 3.13、FastAPI + uvicorn |
| 服务端存储 | PostgreSQL 保存持久数据，Redis 保存在线状态并在服务实例之间广播消息 |
| 身份 | OAuth / OIDC 登录；宿主端权限使用 `ctx.remoteAccess` |
| 包管理 | TypeScript 使用 pnpm，Python 使用 uv |
