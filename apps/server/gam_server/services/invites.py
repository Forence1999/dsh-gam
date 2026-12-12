"""邀请服务：生成邀请码、校验有效期与剩余次数、接受邀请。

联系人邀请复用联系人表与一对一群组，群组邀请复用成员关系与 member_added 系统消息。
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from loguru import logger
from sqlalchemy import or_, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.config import settings
from gam_server.errors import AppError, NotFoundError
from gam_server.models import Contact, Group, GroupMember, Invite, Member
from gam_server.schemas import InviteLinkOut, InviteOut, MemberOut, SystemEvent
from gam_server.services import groups, membership
from gam_server.services.messages import append_message

_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"


def _new_code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(10))


async def create(
    session: AsyncSession,
    inviter_id: uuid.UUID,
    *,
    kind: str,
    group_id: uuid.UUID | None,
    expires_in_hours: int,
    max_uses: int | None,
) -> InviteLinkOut:
    """生成邀请链接：联系人邀请不需要群组，群组邀请要求邀请人是该群组成员。"""
    if kind == "group":
        if group_id is None:
            raise AppError("群组邀请需要指定群组")
        await membership.require_membership(session, group_id, inviter_id)
    for attempt in range(5):
        code = _new_code()
        invite = Invite(
            code=code,
            kind=kind,
            group_id=group_id,
            inviter_id=inviter_id,
            expires_at=datetime.now(UTC) + timedelta(hours=expires_in_hours),
            max_uses=max_uses,
            used_count=0,
        )
        session.add(invite)
        try:
            await session.flush()
        except IntegrityError:
            await session.rollback()
            logger.warning("邀请码重复，重新生成: {}", attempt)
            continue
        await session.commit()
        return InviteLinkOut(
            **await _describe(session, invite),
            url=f"{settings.public_url.rstrip('/')}/invite/{code}",
        )
    raise AppError("邀请码生成失败，请重试")


async def describe(session: AsyncSession, code: str) -> InviteOut:
    invite = await _usable(session, code)
    return await _describe(session, invite)


async def accept(session: AsyncSession, code: str, member_id: uuid.UUID) -> tuple[str, uuid.UUID]:
    """接受邀请，返回用途与接受后应打开的会话 ID。已是联系人 / 成员时幂等。"""
    invite = await _usable(session, code)
    if invite.inviter_id == member_id:
        raise AppError("不能接受自己的邀请")
    if invite.kind == "contact":
        await _join_contact(session, invite.inviter_id, member_id)
        group = await groups.ensure_direct_group(session, invite.inviter_id, member_id)
    else:
        if invite.group_id is None:
            raise NotFoundError("邀请指向的群组不存在")
        group = await _join_group(session, invite.group_id, invite.inviter_id, member_id)
    # 已是联系人或成员时不占用次数；并发接受时只放行 max_uses 次，没有更新到行说明已被用完
    admitted = await session.execute(
        update(Invite)
        .where(
            Invite.code == code,
            or_(Invite.max_uses.is_(None), Invite.used_count < Invite.max_uses),
        )
        .values(used_count=Invite.used_count + 1)
    )
    if admitted.rowcount == 0:
        await session.rollback()
        raise AppError("邀请链接的使用次数已用完")
    await session.commit()
    return invite.kind, group.id


async def _join_group(
    session: AsyncSession, group_id: uuid.UUID, inviter_id: uuid.UUID, member_id: uuid.UUID
) -> Group:
    """把接受者加入群组并写入 member_added 系统消息；已是成员时不变。"""
    group = await session.get(Group, group_id)
    if group is None:
        raise NotFoundError("邀请指向的群组不存在")
    if not await membership.is_member(session, group_id, member_id):
        session.add(GroupMember(group_id=group_id, member_id=member_id, last_read_seq=0))
        await append_message(
            session,
            group_id,
            inviter_id,
            SystemEvent(event="member_added", actor_id=inviter_id, target_id=member_id),
            commit=False,
        )
    return group


async def _join_contact(session: AsyncSession, inviter_id: uuid.UUID, member_id: uuid.UUID) -> None:
    """双向写入联系人关系；已是联系人时不变。"""
    await session.execute(
        insert(Contact)
        .values(
            [
                {"owner_id": inviter_id, "contact_id": member_id},
                {"owner_id": member_id, "contact_id": inviter_id},
            ]
        )
        .on_conflict_do_nothing()
    )


async def _usable(session: AsyncSession, code: str) -> Invite:
    """取邀请并校验有效期与剩余次数。"""
    invite = await session.get(Invite, code)
    if invite is None:
        raise NotFoundError("邀请不存在")
    if invite.expires_at <= datetime.now(UTC):
        raise AppError("邀请链接已过期")
    if invite.max_uses is not None and invite.used_count >= invite.max_uses:
        raise AppError("邀请链接的使用次数已用完")
    return invite


async def _describe(session: AsyncSession, invite: Invite) -> dict:
    inviter = await session.get(Member, invite.inviter_id)
    if inviter is None:
        raise NotFoundError("邀请人不存在")
    title = inviter.display_name
    if invite.group_id is not None:
        group = await session.get(Group, invite.group_id)
        title = (group.topic if group else None) or inviter.display_name
    return {
        "code": invite.code,
        "kind": invite.kind,
        "group_id": invite.group_id,
        "inviter": MemberOut.model_validate(inviter),
        "title": title,
        "expires_at": invite.expires_at,
        "remaining_uses": (
            None if invite.max_uses is None else max(0, invite.max_uses - invite.used_count)
        ),
    }
