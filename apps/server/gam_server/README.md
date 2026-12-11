# gam_server

Gam 中心服务端源码。请求处理分三层：`routers/` 解析参数并推送帧，`services/` 执行业务逻辑，`models.py` 定义存储。

## 文件

- [main.py](./main.py)：应用入口，挂载路由，把业务错误转换为 HTTP 响应；头部 docstring 说明启动方式。
- [routers/](./routers/)：HTTP 接口（`accounts`、`auth`、`contacts`、`projects`，挂在 `/api` 下）与 WebSocket 推送通道（`ws`，`/ws`）。
- [services/](./services/)：业务逻辑：`accounts` 创建账号、昵称与 token，`identities` 登录身份的绑定与账号切换，`github` GitHub OAuth 登录会话，`contacts` 好友申请与联系人，`projects` 项目与成员，`messages` 消息序号、历史与已读。
- [models.py](./models.py)：PostgreSQL 表结构。
- [schemas.py](./schemas.py)：接口数据格式（camelCase JSON），与插件端 `protocol.ts` 一一对应。
- [hub.py](./hub.py)：在线连接表，按成员推送帧。
- [deps.py](./deps.py)：FastAPI 依赖：数据库会话、连接表、当前 token 与成员。
- [config.py](./config.py)：读取 `GAM_` 开头的环境变量。
- [db.py](./db.py)：数据库引擎、会话工厂与建表。
- [errors.py](./errors.py)：业务错误类型。
