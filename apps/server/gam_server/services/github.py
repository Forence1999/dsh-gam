"""GitHub OAuth 登录：创建登录会话、处理授权回调、插件轮询结果。

登录会话 id 同时作为 OAuth state；回调时用 code 换取 GitHub 用户 ID 并做归属判断，
结果写入会话，由发起账号轮询读取一次。
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.config import settings
from gam_server.errors import AppError, NotFoundError, ServiceUnavailableError
from gam_server.models import AuthSession
from gam_server.schemas import GithubAuthOut, GithubAuthStatusOut
from gam_server.services import identities

SESSION_TTL = timedelta(minutes=10)
AUTHORIZE_URL = "https://github.com/login/oauth/authorize"
TOKEN_URL = "https://github.com/login/oauth/access_token"
USER_URL = "https://api.github.com/user"


@dataclass
class GithubUser:
    id: int
    login: str


def _callback_url() -> str:
    return f"{settings.public_url.rstrip('/')}/api/auth/github/callback"


async def create_session(session: AsyncSession, account_id: uuid.UUID) -> GithubAuthOut:
    if not settings.github_client_id or not settings.github_client_secret:
        raise ServiceUnavailableError("服务端未配置 GitHub 登录")
    auth = AuthSession(account_id=account_id, expires_at=datetime.now(UTC) + SESSION_TTL)
    session.add(auth)
    await session.commit()
    query = urlencode(
        {"client_id": settings.github_client_id, "redirect_uri": _callback_url(), "state": auth.id}
    )
    return GithubAuthOut(id=auth.id, authorize_url=f"{AUTHORIZE_URL}?{query}")


async def _fetch_user(code: str) -> GithubUser:
    async with httpx.AsyncClient(timeout=10) as client:
        res = await client.post(
            TOKEN_URL,
            data={
                "client_id": settings.github_client_id,
                "client_secret": settings.github_client_secret,
                "code": code,
                "redirect_uri": _callback_url(),
            },
            headers={"Accept": "application/json"},
        )
        data = res.json()
        access_token = data.get("access_token")
        if not access_token:
            raise AppError(f"GitHub 授权失败：{data.get('error_description', res.status_code)}")
        res = await client.get(
            USER_URL,
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/vnd.github+json",
            },
        )
        if res.status_code != 200:
            raise AppError(f"读取 GitHub 用户信息失败：HTTP {res.status_code}")
        user = res.json()
        return GithubUser(id=user["id"], login=user["login"])


async def complete_session(
    session: AsyncSession, state: str, code: str | None, error: str | None
) -> AuthSession | None:
    """处理 GitHub 回调：换取用户信息并做归属判断，结果写入登录会话；state 无效时返回 None。"""
    try:
        auth = await session.get(AuthSession, uuid.UUID(state), with_for_update=True)
    except ValueError:
        return None
    if auth is None or auth.status != "pending" or auth.expires_at < datetime.now(UTC):
        return None
    try:
        if error or not code:
            raise AppError("已取消 GitHub 授权")
        user = await _fetch_user(code)
        auth.result_account_id = await identities.resolve(
            session, auth.account_id, "github", str(user.id), user.login
        )
        auth.status = "completed"
    except (AppError, httpx.HTTPError) as exc:
        await session.rollback()
        auth = await session.get(AuthSession, uuid.UUID(state), with_for_update=True)
        assert auth is not None
        auth.status = "failed"
        auth.error = exc.detail if isinstance(exc, AppError) else "无法连接 GitHub"
    await session.commit()
    return auth


async def poll_session(
    session: AsyncSession, session_id: uuid.UUID, account_id: uuid.UUID, token: str
) -> GithubAuthStatusOut:
    """发起账号读取登录会话状态；completed 结果只返回一次，读取后会话改为 consumed。"""
    auth = await session.get(AuthSession, session_id, with_for_update=True)
    if auth is None or auth.account_id != account_id or auth.status == "consumed":
        raise NotFoundError("登录会话不存在")
    if auth.status == "pending":
        if auth.expires_at < datetime.now(UTC):
            return GithubAuthStatusOut(status="failed", reason="GitHub 授权超时，请重新发起")
        return GithubAuthStatusOut(status="pending")
    if auth.status == "failed":
        return GithubAuthStatusOut(status="failed", reason=auth.error)
    assert auth.result_account_id is not None
    auth.status = "consumed"
    result = await identities.finish(session, account_id, auth.result_account_id, token)
    await session.commit()
    return GithubAuthStatusOut(status="completed", result=result)
