"""群组服务：创建群组、改话题与转让管理者、添加 / 移除 / 退出成员、列出成员所在的群组。"""

import uuid
from datetime import datetime

from loguru import logger
from sqlalchemy import delete, select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import AppError, ForbiddenError, NotFoundError
from gam_server.models import Contact, Group, GroupMember, Member, Message
from gam_server.schemas import GroupFrameOut, GroupOut, MemberOut, MessageOut, SystemEvent
from gam_server.services import membership, messages


async def ensure_direct_group(session: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> Group:
    """返回两个成员之间的一对一群组，不存在时创建；调用方负责提交事务。"""
    direct_key = ":".join(sorted([str(a), str(b)]))
    await session.execute(
        insert(Group)
        .values(id=uuid.uuid4(), kind="direct", direct_key=direct_key, last_seq=0)
        .on_conflict_do_nothing(index_elements=["direct_key"])
    )
    group = await session.scalar(select(Group).where(Group.direct_key == direct_key))
    assert group is not None
    await session.execute(
        insert(GroupMember)
        .values([{"group_id": group.id, "member_id": mid, "last_read_seq": 0} for mid in (a, b)])
        .on_conflict_do_nothing()
    )
    return group


async def create_group(session: AsyncSession, owner_id: uuid.UUID, topic: str) -> GroupOut:
    """创建只有创建者的群组，创建者为管理者；同时写入 group_created 系统消息。"""
    group = Group(kind="multi", topic=topic, owner_id=owner_id, last_seq=0)
    session.add(group)
    await session.flush()
    session.add(GroupMember(group_id=group.id, member_id=owner_id, last_read_seq=0))
    await session.flush()
    await messages.append_message(
        session,
        group.id,
        owner_id,
        SystemEvent(event="group_created", actor_id=owner_id, target_id=None),
        commit=False,
    )
    await session.commit()
    return await frame(session, group.id, owner_id)


async def update_group(
    session: AsyncSession,
    group_id: uuid.UUID,
    actor_id: uuid.UUID,
    *,
    topic: str | None,
    owner_id: uuid.UUID | None,
) -> Group:
    """管理者改话题或转让管理者；两字段可同时出现。转让时写入 owner_transferred 系统消息。"""
    group = await _owned_group(session, group_id, actor_id)
    if topic is not None:
        group.topic = topic
    if owner_id is not None and owner_id != group.owner_id:
        if not await membership.is_member(session, group_id, owner_id):
            raise AppError("只能把管理权转让给群组成员")
        group.owner_id = owner_id
        await messages.append_message(
            session,
            group_id,
            actor_id,
            SystemEvent(event="owner_transferred", actor_id=actor_id, target_id=owner_id),
            commit=False,
        )
    await session.commit()
    return group


async def add_member(
    session: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, member_id: uuid.UUID
) -> Group:
    """管理者把联系人加入群组，写入 member_added 系统消息；已是成员时直接返回。"""
    await _owned_group(session, group_id, actor_id)
    if await membership.is_member(session, group_id, member_id):
        return await _group(session, group_id)
    if await session.get(Member, member_id) is None:
        raise NotFoundError("成员不存在")
    if await session.get(Contact, (actor_id, member_id)) is None:
        raise AppError("只能邀请自己的联系人加入群组")
    session.add(GroupMember(group_id=group_id, member_id=member_id, last_read_seq=0))
    await messages.append_message(
        session,
        group_id,
        actor_id,
        SystemEvent(event="member_added", actor_id=actor_id, target_id=member_id),
        commit=False,
    )
    await session.commit()
    return await _group(session, group_id)


async def remove_member(
    session: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID, member_id: uuid.UUID
) -> bool:
    """管理者移除他人，或成员退出自己。管理者退出时把管理权转让给最早加入的剩余成员；
    最后一个成员离开时删除群组与全部消息。返回群组是否已删除。"""
    await membership.require_membership(session, group_id, actor_id)
    group = await _group(session, group_id)
    if group.kind != "multi":
        raise AppError("一对一群组不能移除成员")
    leaving = actor_id == member_id
    if not leaving and group.owner_id != actor_id:
        raise ForbiddenError("只有管理者可以移除成员")
    if not await membership.is_member(session, group_id, member_id):
        raise NotFoundError("该成员不在群组中")

    await session.execute(
        delete(GroupMember).where(
            GroupMember.group_id == group_id, GroupMember.member_id == member_id
        )
    )
    remaining = await membership.ordered_member_ids(session, group_id)
    if not remaining:
        await delete(Message).where(Message.group_id == group_id)
        await session.execute(delete(GroupMember).where(GroupMember.group_id == group_id))
        await session.delete(group)
        await session.commit()
        logger.info("群组已删除: {}", group_id)
        return True

    await messages.append_message(
        session,
        group_id,
        actor_id,
        SystemEvent(
            event="member_left" if leaving else "member_removed",
            actor_id=actor_id,
            target_id=member_id,
        ),
        commit=False,
    )
    if group.owner_id == member_id:
        group.owner_id = remaining[0]
        await messages.append_message(
            session,
            group_id,
            actor_id,
            SystemEvent(event="owner_transferred", actor_id=member_id, target_id=remaining[0]),
            commit=False,
        )
    await session.commit()
    return False


async def list_members(session: AsyncSession, group_id: uuid.UUID) -> list[MemberOut]:
    rows = await session.execute(
        select(Member)
        .join(GroupMember, GroupMember.member_id == Member.id)
        .where(GroupMember.group_id == group_id)
        .order_by(GroupMember.joined_at, Member.display_name)
    )
    return [MemberOut.model_validate(member) for (member,) in rows]


async def frame(session: AsyncSession, group_id: uuid.UUID, viewer_id: uuid.UUID) -> GroupFrameOut:
    """单个群组的完整快照（不含 last_read_seq）：群组接口的响应与推送都使用它。"""
    await membership.require_membership(session, group_id, viewer_id)
    group = await _group(session, group_id)
    last_message = await session.scalar(
        select(Message).where(Message.group_id == group_id, Message.seq == group.last_seq)
    )
    last_out = (
        (await messages.to_out(session, group_id, [last_message]))[0] if last_message else None
    )
    return GroupFrameOut(
        id=group.id,
        kind=group.kind,
        topic=group.topic,
        owner_id=group.owner_id,
        members=await list_members(session, group_id),
        last_seq=group.last_seq,
        last_message=last_out,
    )


async def list_groups(session: AsyncSession, member_id: uuid.UUID) -> list[GroupOut]:
    """列出成员所在的全部群组，附带成员列表、最新消息与已读位置，按最新活动时间倒序。"""
    rows = (
        await session.execute(
            select(Group, GroupMember.last_read_seq)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(GroupMember.member_id == member_id)
        )
    ).all()
    if not rows:
        return []
    group_ids = [group.id for group, _ in rows]

    members: dict[uuid.UUID, list[MemberOut]] = {pid: [] for pid in group_ids}
    member_rows = await session.execute(
        select(GroupMember.group_id, Member)
        .join(Member, Member.id == GroupMember.member_id)
        .where(GroupMember.group_id.in_(group_ids))
        .order_by(GroupMember.joined_at, Member.display_name)
    )
    for group_id, member in member_rows:
        members[group_id].append(MemberOut.model_validate(member))

    last_keys = [(group.id, group.last_seq) for group, _ in rows if group.last_seq > 0]
    last_messages: dict[uuid.UUID, MessageOut] = {}
    if last_keys:
        rows_with_last = await session.scalars(
            select(Message).where(tuple_(Message.group_id, Message.seq).in_(last_keys))
        )
        for message in rows_with_last:
            [out] = await messages.to_out(session, message.group_id, [message])
            last_messages[message.group_id] = out

    def activity(group: Group) -> datetime:
        last = last_messages.get(group.id)
        return last.created_at if last else group.created_at

    return [
        GroupOut(
            id=group.id,
            kind=group.kind,
            topic=group.topic,
            owner_id=group.owner_id,
            members=members[group.id],
            last_seq=group.last_seq,
            last_message=last_messages.get(group.id),
            last_read_seq=last_read_seq,
        )
        for group, last_read_seq in sorted(rows, key=lambda r: activity(r[0]), reverse=True)
    ]


async def _group(session: AsyncSession, group_id: uuid.UUID) -> Group:
    group = await session.get(Group, group_id)
    if group is None:
        raise NotFoundError("群组不存在")
    return group


async def _owned_group(session: AsyncSession, group_id: uuid.UUID, actor_id: uuid.UUID) -> Group:
    """校验操作者是群组的管理者；一对一群组拒绝管理操作。"""
    await membership.require_membership(session, group_id, actor_id)
    group = await _group(session, group_id)
    if group.kind != "multi":
        raise AppError("一对一群组不支持此操作")
    if group.owner_id != actor_id:
        raise ForbiddenError("只有管理者可以执行此操作")
    return group
