"""登录接口：绑定手机号或邮箱、GitHub 登录会话与回调；身份已属于其他账号时本设备切换过去。"""

import html
import uuid
from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.responses import HTMLResponse

from gam_server.deps import HubDep, MemberDep, SessionDep, TokenDep
from gam_server.schemas import AuthResultOut, BindIn, GithubAuthOut, GithubAuthStatusOut, MeOut
from gam_server.services import accounts, github, identities

router = APIRouter(prefix="/auth")


async def _push_me(hub: HubDep, member_id: uuid.UUID, me: MeOut) -> None:
    await hub.push([member_id], "me.updated", me.model_dump(mode="json", by_alias=True))


@router.post("/identities", response_model=AuthResultOut)
async def bind(
    body: BindIn, session: SessionDep, hub: HubDep, token: TokenDep, member: MemberDep
) -> AuthResultOut:
    value = identities.normalize(body.provider, body.value)
    owner = await identities.resolve(session, member.account_id, body.provider, value, value)
    result = await identities.finish(session, member.account_id, owner, token)
    if result.outcome == "bound":
        await _push_me(hub, member.id, result.me)
    return result


@router.post("/github", response_model=GithubAuthOut)
async def start_github(session: SessionDep, member: MemberDep) -> GithubAuthOut:
    return await github.create_session(session, member.account_id)


@router.get("/github/callback", response_class=HTMLResponse)
async def github_callback(
    session: SessionDep,
    hub: HubDep,
    state: str,
    code: Annotated[str | None, Query()] = None,
    error: Annotated[str | None, Query()] = None,
) -> HTMLResponse:
    """GitHub 授权后浏览器跳转到这里；结果写入登录会话，页面只提示用户回到 DSH。"""
    auth = await github.complete_session(session, state, code, error)
    if auth is None:
        text = "登录会话无效或已过期，请回到 DSH 重新发起。"
    elif auth.status == "failed":
        text = f"{auth.error}。请回到 DSH 重新发起。"
    else:
        text = "GitHub 授权完成，可以关闭此页面并回到 DSH。"
        if auth.result_account_id == auth.account_id:
            me = await accounts.get_me(session, auth.account_id)
            await _push_me(hub, me.member.id, me)
    return HTMLResponse(
        f"<!doctype html><meta charset=utf-8><title>Gam</title><p>{html.escape(text)}</p>"
    )


@router.get("/github/{session_id}", response_model=GithubAuthStatusOut)
async def poll_github(
    session_id: uuid.UUID, session: SessionDep, token: TokenDep, member: MemberDep
) -> GithubAuthStatusOut:
    return await github.poll_session(session, session_id, member.account_id, token)
