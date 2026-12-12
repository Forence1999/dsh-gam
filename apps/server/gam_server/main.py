"""Gam 中心服务端入口。

启动（在仓库根目录执行）：
    docker compose -f apps/server/compose.yaml up -d     # 本地 PostgreSQL
    uv run uvicorn gam_server.main:app --reload --port 8787

HTTP 接口挂在 /api 下，推送通道为 /ws；配置读取 `.env` 中 `GAM_` 开头的变量，见仓库根目录 `.env.example`。
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from gam_server.config import settings
from gam_server.db import Database
from gam_server.errors import AppError
from gam_server.hub import Hub
from gam_server.routers import accounts, auth, contacts, groups, invites, ws


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.db = Database(settings.database_url)
    app.state.hub = Hub()
    await app.state.db.create_tables()
    yield
    await app.state.db.close()


app = FastAPI(title="Gam Server", lifespan=lifespan)
# 插件浏览器端从 DSH 页面跨域访问；认证只依赖 Bearer token、不使用 cookie，因此允许任意来源
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
for router in (accounts.router, auth.router, contacts.router, invites.router, groups.router):
    app.include_router(router, prefix="/api")
app.include_router(ws.router)
app.include_router(invites.page)


@app.exception_handler(AppError)
async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)
