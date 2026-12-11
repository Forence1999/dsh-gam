"""FastAPI 依赖：数据库会话、在线连接表、当前 token 与成员（由 `Authorization: Bearer <token>` 确定）。"""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.hub import Hub
from gam_server.models import Member
from gam_server.services import accounts


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.db.session() as session:
        yield session


def get_hub(request: Request) -> Hub:
    return request.app.state.hub


def bearer_token(authorization: Annotated[str | None, Header()] = None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "未登录或 token 无效")
    return token


async def current_member(
    session: Annotated[AsyncSession, Depends(get_session)],
    token: Annotated[str, Depends(bearer_token)],
) -> Member:
    member = await accounts.authenticate(session, token)
    if member is None:
        raise HTTPException(401, "未登录或 token 无效")
    return member


SessionDep = Annotated[AsyncSession, Depends(get_session)]
HubDep = Annotated[Hub, Depends(get_hub)]
TokenDep = Annotated[str, Depends(bearer_token)]
MemberDep = Annotated[Member, Depends(current_member)]
