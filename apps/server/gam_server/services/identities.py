"""身份归属判断：身份未被使用时绑定到当前账号，已属于其他账号时切换过去。

手机号与邮箱直接填写、不做验证；GitHub 身份由 `services/github.py` 完成 OAuth 后传入。
"""

import re
import uuid
from typing import Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import AppError
from gam_server.models import AccountIdentity
from gam_server.schemas import AuthResultOut
from gam_server.services import accounts

Provider = Literal["phone", "email", "github"]

_PHONE = re.compile(r"\+[1-9]\d{6,14}")
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
_LABELS: dict[str, str] = {"phone": "手机号", "email": "邮箱", "github": "GitHub"}


def normalize(provider: Literal["phone", "email"], value: str) -> str:
    """手机号去掉空格与连字符后须为 E.164 格式；邮箱转为小写。"""
    if provider == "phone":
        phone = re.sub(r"[\s-]", "", value)
        if not _PHONE.fullmatch(phone):
            raise AppError("手机号须带国家码，例如 +8613800000000")
        return phone
    email = value.strip().lower()
    if not _EMAIL.fullmatch(email):
        raise AppError("邮箱格式不正确")
    return email


async def resolve(
    session: AsyncSession, account_id: uuid.UUID, provider: Provider, subject: str, value: str
) -> uuid.UUID:
    """返回该身份归属的账号 ID；身份未被使用时绑定到 account_id 并提交事务。"""
    identity = await session.get(AccountIdentity, (provider, subject))
    if identity is not None:
        return identity.account_id
    existing = await session.scalar(
        select(AccountIdentity).where(
            AccountIdentity.account_id == account_id, AccountIdentity.provider == provider
        )
    )
    if existing is not None:
        raise AppError(f"当前账号已绑定{_LABELS[provider]}，暂不支持换绑")
    session.add(
        AccountIdentity(provider=provider, subject=subject, account_id=account_id, value=value)
    )
    await session.commit()
    return account_id


async def finish(
    session: AsyncSession, account_id: uuid.UUID, result_account_id: uuid.UUID, token: str
) -> AuthResultOut:
    """归属判断后的结果：同一账号为 bound；不同账号时为目标账号签发新 token、吊销本设备旧 token。"""
    if result_account_id == account_id:
        return AuthResultOut(
            outcome="bound", me=await accounts.get_me(session, account_id), token=None
        )
    new_token = accounts.issue_token(session, result_account_id)
    await accounts.revoke_token(session, token)
    await session.commit()
    return AuthResultOut(
        outcome="switched", me=await accounts.get_me(session, result_account_id), token=new_token
    )
