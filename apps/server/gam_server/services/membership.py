"""成员关系：成员与群组的从属校验与查询。群组服务与消息服务都依赖本模块。"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import NotFoundError
from gam_server.models import GroupMember


async def require_membership(
    session: AsyncSession, group_id: uuid.UUID, member_id: uuid.UUID
) -> GroupMember:
    membership = await session.get(GroupMember, (group_id, member_id))
    if membership is None:
        raise NotFoundError("群组不存在或你不是群组成员")
    return membership


async def is_member(session: AsyncSession, group_id: uuid.UUID, member_id: uuid.UUID) -> bool:
    return await session.get(GroupMember, (group_id, member_id)) is not None


async def member_ids(session: AsyncSession, group_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await session.scalars(
        select(GroupMember.member_id).where(GroupMember.group_id == group_id)
    )
    return list(rows)


async def ordered_member_ids(session: AsyncSession, group_id: uuid.UUID) -> list[uuid.UUID]:
    """按加入时间升序列出成员；管理者退出时用第一个剩余成员接任。"""
    rows = await session.scalars(
        select(GroupMember.member_id)
        .where(GroupMember.group_id == group_id)
        .order_by(GroupMember.joined_at, GroupMember.member_id)
    )
    return list(rows)


async def co_member_ids(session: AsyncSession, member_id: uuid.UUID) -> list[uuid.UUID]:
    """与该成员同在至少一个群组中的其他成员。"""
    own_groups = select(GroupMember.group_id).where(GroupMember.member_id == member_id)
    rows = await session.scalars(
        select(GroupMember.member_id)
        .where(GroupMember.group_id.in_(own_groups), GroupMember.member_id != member_id)
        .distinct()
    )
    return list(rows)
