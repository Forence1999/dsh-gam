"""账号接口：创建账号、查询与修改自己、退出登录、按 ID 查询成员。"""

import uuid

from fastapi import APIRouter, Response

from gam_server.deps import HubDep, MemberDep, SessionDep, TokenDep
from gam_server.errors import NotFoundError
from gam_server.schemas import MemberOut, MeOut, RegisterOut, RenameIn
from gam_server.services import accounts, membership

router = APIRouter()


@router.post("/accounts", response_model=RegisterOut)
async def register(session: SessionDep) -> RegisterOut:
    member, token = await accounts.register(session)
    return RegisterOut(member=MemberOut.model_validate(member), token=token)


@router.get("/me", response_model=MeOut)
async def me(session: SessionDep, member: MemberDep) -> MeOut:
    return await accounts.get_me(session, member.account_id)


@router.patch("/me", response_model=MeOut)
async def rename(body: RenameIn, session: SessionDep, hub: HubDep, member: MemberDep) -> MeOut:
    """修改昵称后推送给自己的所有连接（me.updated）与同群组成员（member.updated）。"""
    member = await accounts.rename(session, member, body.display_name)
    out = await accounts.get_me(session, member.account_id)
    await hub.push([member.id], "me.updated", out.model_dump(mode="json", by_alias=True))
    others = await membership.co_member_ids(session, member.id)
    await hub.push(others, "member.updated", out.member.model_dump(mode="json", by_alias=True))
    return out


@router.delete("/session", status_code=204)
async def sign_out(session: SessionDep, token: TokenDep, _: MemberDep) -> Response:
    await accounts.revoke_token(session, token)
    await session.commit()
    return Response(status_code=204)


@router.get("/members/{member_id}", response_model=MemberOut)
async def get_member(member_id: uuid.UUID, session: SessionDep, _: MemberDep) -> MemberOut:
    member = await accounts.get_member(session, member_id)
    if member is None:
        raise NotFoundError("成员不存在")
    return MemberOut.model_validate(member)
