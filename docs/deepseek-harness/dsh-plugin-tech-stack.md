# DSH 插件技术架构：宿主接入方式固定，插件内部有官方推荐，跨实例服务端自由选型

**结论**：DeepSeek Harness（DSH）插件的技术架构分三层，选型空间逐层变大：

1. **宿主接入层固定**：插件必须是 Node 进程内加载的 ESM Cordis 插件，以声明 `dsh.bundle` 的 npm 包分发。Python 不能编写插件本体。
2. **插件内部有官方推荐**：TypeScript + tsdown、React 19、CSS Modules 与 DSH 主题 token 是官方包的统一做法，可以替换，但替换后无法复用官方组件与主题。
3. **跨实例服务端完全自由**：Gam 的跨用户、跨 DSH 实例能力需要中心服务，DSH 对这一层没有任何约束。

调研依据：DSH 官方仓库 commit `da0d984253`（版本 0.2.3-alpha.4），调研日期 2026-12-11。

## 1. 宿主接入层：运行时、插件形式与打包方式由 DSH 规定

插件与宿主之间的接口由 DSH 规定，不存在选型空间。

| 方面 | 固定要求 | 依据 |
| --- | --- | --- |
| 运行时 | Node（`^24.22.3 \|\| >=26.13.1`）进程内的 ESM 模块（`"type": "module"`） | [仓库 AGENTS.md](https://github.com/deepseek-ai/deepseek-harness/blob/master/AGENTS.md) |
| 插件形式 | Cordis 插件：导出 `apply(ctx)`，用 `inject` 声明所需服务，通过 `ctx` 注册的内容在卸载时自动清理 | [第一个插件](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/index.zh.md) |
| 打包 | npm 包：`package.json` 声明 `dsh.bundle`，配合 `cordis.patch.yml` 把插件行插入配置树 | [打包与安装插件](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.zh.md) |
| 安装与分发 | `dsh plugin add` 从 npm、git 或 tarball 安装；插件索引 JSON 列出可安装版本 | 同上；[插件索引](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.zh.md) |
| Web 界面 | `package.json` 声明 `dsh.client`，`exports["./client"]` 导出构建好的浏览器 bundle | [Client 模块](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/client-modules.zh.md) |
| 宿主能力 | 只能使用宿主暴露的服务，如 `ctx.webServer`、`ctx.sessions`、`ctx.storage`、`ctx.im`、`ctx.remoteAccess`、UI 槽位 | [deepseek-harness-native-im.md](./deepseek-harness-native-im.md) 第 5 节 |

Python SDK（`deepseek-harness-sdk`）是从外部启动 `dsh` 进程、通过 stdio 上的 JSON-RPC 驱动它的客户端，不能向 DSH 加载插件（[Python SDK](https://github.com/deepseek-ai/deepseek-harness/blob/master/python/README.zh.md)）。Python 代码只能运行在 DSH 进程之外：作为插件启动的子进程、MCP server，或独立服务端。

## 2. 插件内部：官方包统一使用 TypeScript 与 React，第三方插件可以替换

插件内部的语言、界面与通信方式没有强制要求，但官方包采用统一做法，偏离它会失去官方组件与主题的复用。

- **语言与构建**：DSH 只加载 ESM 产物，TypeScript 与纯 JS 都可用；官方包使用 TypeScript，由 tsdown 构建。
- **前端框架**：Web 客户端统一使用 React 19，由 `dsh-client-ui-react` 向所有浏览器插件提供同一份 React，插件不自行打包 React（[ui-react](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-react/README.zh.md)）。改用其他框架时，`ui-primitives` 组件、主题 token 和槽位中的 React 组件都无法使用。
- **样式**：官方规定 CSS Modules + `clsx` + `--dsw-alias-*` 语义 token，禁止引入 Tailwind 与组件库（[Web UI 样式参考](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/web-styling.zh.md)）。第三方插件不受强制，但遵守后界面与 DSH 一致。
- **前端与插件后端的通信**：可用 `ctx.webServer` 注册 HTTP / WebSocket 路由（社区 IM 插件的主流做法），也可用官方 typert `ctx.remote` 带类型的远程调用（[新增 Remote API](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-remote-api.zh.md)）。
- **本地存储**：可用 `ctx.storage`（json 与 sqlite 两种后端，[存储子系统](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/storage.zh.md)），也可自行读写文件。

## 3. 跨实例服务端：DSH 不做约束，是 Gam 需要选型的部分

Gam 的人与人协作、跨 DSH 实例的项目群、公开市场与交易无法只靠单机插件完成，需要中心服务或 P2P 方案。DSH 对这一层没有约束；社区 IM 插件分别使用作者自建服务器、公共 MQTT、mDNS + WebSocket 局域网、Nostr 等方案（见 [deepseek-harness-native-im.md](./deepseek-harness-native-im.md)）。

## 4. 推荐核心技术栈：插件端沿用官方做法，服务端优先 TypeScript

| 层 | 推荐 | 理由 |
| --- | --- | --- |
| 插件宿主端 | TypeScript + tsdown；`@deepseek-ai/cordis`、`@deepseek-ai/dsh-*` 同时声明在 `peerDependencies` 与 `devDependencies` | 与官方包一致，获得宿主服务的完整类型 |
| 插件 Web 界面 | React 19 + CSS Modules + `ui-primitives` 与主题 token，通过 UI 槽位挂载 | 官方唯一支持的界面路径，与 DSH 原生界面一致 |
| 插件与中心服务通信 | WebSocket 传输实时消息，HTTP 处理普通请求 | IM 类产品的通用做法 |
| 中心服务 | 方案 A：TypeScript（Node + Fastify 或 Hono），与插件放在同一个 pnpm monorepo，共享消息、成员、项目的类型定义；方案 B：Python（FastAPI + uvicorn），沿用本仓库现有约定 | 推荐方案 A：插件端只能用 TypeScript，服务端同语言则只有一套工具链和一份 schema，也符合本仓库「schema 统一用 TypeScript」的约定 |
| 中心服务存储 | PostgreSQL 保存持久数据，Redis 保存在线状态并在服务实例之间广播消息 | IM 与市场类服务的常见组合 |
| 身份 | OAuth / OIDC 登录；宿主端权限配合 `ctx.remoteAccess` | DSH 没有统一身份接口（见 [deepseek-harness-native-im.md](./deepseek-harness-native-im.md) 第 6 节） |

## 5. 对本仓库的影响：Python 依赖不适用于插件本体，TypeScript 构建需要调整分发方式

- `pyproject.toml` 中的依赖无法用于插件本体，只有中心服务选择 Python 时才适用。
- 插件改用需要构建的 TypeScript 后，`dsh plugin add github:Forence1999/dsh-gam` 会拉取源码而不是构建产物。两种解决方式：提供自包含的 `prepare` 构建脚本，并由用户在 profile 的 `pnpm-workspace.yaml` 中授权构建；或发布到 npm（流程见 [npm-publish.md](../release/npm-publish.md)），用户安装预构建产物、无需授权。推荐发布到 npm。

## 6. 已决定：中心服务使用 Python，插件与服务端放在同一个 monorepo

Gam 最终采用的技术栈见 [tech-stack.md](../tech-stack.md)。
