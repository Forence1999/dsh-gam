# server

Gam 中心服务端（Python 3.13、FastAPI + uvicorn、PostgreSQL）：账号、联系人、项目与消息的存储，以及向在线成员推送新消息。设计见 [docs/human-im/design.md](../../docs/human-im/design.md)。

## 本地运行

在仓库根目录执行：

```sh
cp .env.example .env                                  # 首次运行
docker compose -f apps/server/compose.yaml up -d      # 启动 PostgreSQL
uv run uvicorn gam_server.main:app --reload --port 8787
```

服务启动时自动建表。接口文档：<http://localhost:8787/docs>。

## 文件

- [compose.yaml](./compose.yaml)：本地开发用 PostgreSQL。
- [pyproject.toml](./pyproject.toml)：`gam-server` 包定义与依赖，作为仓库根目录 uv workspace 的成员。
- [gam_server/](./gam_server/)：服务端源码：路由、业务服务、表结构与接口数据格式。
