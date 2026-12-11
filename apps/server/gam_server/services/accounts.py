"""账号服务：创建账号、修改昵称、签发与吊销 token、组装当前账号信息。"""

import hashlib
import secrets
import uuid

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.models import Account, AccountIdentity, AccountToken, Member
from gam_server.schemas import IdentityOut, MemberOut, MeOut


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def register(session: AsyncSession) -> tuple[Member, str]:
    """创建账号及其人类成员（默认昵称 gam-xxxx），返回成员与明文 token（只在此时返回一次）。"""
    account = Account()
    session.add(account)
    await session.flush()
    member_id = uuid.uuid4()
    member = Member(
        id=member_id, account_id=account.id, kind="human", display_name=f"gam-{member_id.hex[:4]}"
    )
    session.add(member)
    token = issue_token(session, account.id)
    await session.commit()
    return member, token


def issue_token(session: AsyncSession, account_id: uuid.UUID) -> str:
    """为账号新增一个 token 并返回明文；调用方负责提交事务。"""
    token = secrets.token_urlsafe(32)
    session.add(AccountToken(token_hash=_hash_token(token), account_id=account_id))
    return token


async def revoke_token(session: AsyncSession, token: str) -> None:
    """吊销一个 token；调用方负责提交事务。"""
    await session.execute(delete(AccountToken).where(AccountToken.token_hash == _hash_token(token)))


async def authenticate(session: AsyncSession, token: str) -> Member | None:
    """按 token 找到账号的人类成员；token 无效时返回 None。"""
    return await session.scalar(
        select(Member)
        .join(AccountToken, AccountToken.account_id == Member.account_id)
        .where(AccountToken.token_hash == _hash_token(token), Member.kind == "human")
    )


async def get_member(session: AsyncSession, member_id: uuid.UUID) -> Member | None:
    return await session.get(Member, member_id)


async def get_me(session: AsyncSession, account_id: uuid.UUID) -> MeOut:
    """账号的人类成员及其绑定的全部登录身份。"""
    member = await session.scalar(
        select(Member).where(Member.account_id == account_id, Member.kind == "human")
    )
    identities = await session.scalars(
        select(AccountIdentity)
        .where(AccountIdentity.account_id == account_id)
        .order_by(AccountIdentity.created_at)
    )
    return MeOut(
        member=MemberOut.model_validate(member),
        identities=[IdentityOut.model_validate(i) for i in identities],
    )


async def rename(session: AsyncSession, member: Member, display_name: str) -> Member:
    member.display_name = display_name
    await session.commit()
    return member
