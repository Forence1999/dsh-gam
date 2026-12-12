"""消息服务：追加消息（分配群组内序号）、发送消息、按序号拉取历史、更新已读位置、Reaction 增删。

读取消息时按页批量带出引用摘要与 Reaction，避免逐条查询。
"""

import uuid
from collections import defaultdict
from collections.abc import Iterable

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import AppError, NotFoundError
from gam_server.models import Group, GroupMember, Message, MessageReaction
from gam_server.schemas import MessageOut, MessagePreviewOut, ReactionOut, SystemEvent, TextContent
from gam_server.services.membership import member_ids, require_membership


async def append_message(
    session: AsyncSession,
    group_id: uuid.UUID,
    sender_id: uuid.UUID,
    content: TextContent | SystemEvent,
    *,
    reply_to_id: uuid.UUID | None = None,
    commit: bool = True,
) -> Message:
    """在一个事务内递增群组 last_seq 并写入消息；调用方在同一事务里组合其它写入。

    content 是接口数据格式（`TextContent` 或 `SystemEvent`），按 camelCase 存入 JSONB；
    commit 为 False 时由调用方提交。
    """
    seq = await session.scalar(
        update(Group)
        .where(Group.id == group_id)
        .values(last_seq=Group.last_seq + 1)
        .returning(Group.last_seq)
    )
    message = Message(
        group_id=group_id,
        seq=seq,
        sender_id=sender_id,
        content=content.model_dump(mode="json", by_alias=True),
        reply_to_id=reply_to_id,
    )
    session.add(message)
    if commit:
        await session.commit()
        await session.refresh(message)
    return message


async def send_message(
    session: AsyncSession,
    group_id: uuid.UUID,
    sender_id: uuid.UUID,
    content: TextContent,
    reply_to_id: uuid.UUID | None,
) -> Message:
    """发送成员消息；校验引用目标与 @ 成员都在本群组，发送者已读位置同步前移。"""
    await require_membership(session, group_id, sender_id)
    if reply_to_id is not None:
        target = await session.get(Message, reply_to_id)
        if target is None or target.group_id != group_id:
            raise NotFoundError("被引用的消息不存在")
    if content.mentions:
        members = set(await member_ids(session, group_id))
        unknown = [mid for mid in content.mentions if mid not in members]
        if unknown:
            raise AppError("@ 的成员不在群组中")
    message = await append_message(session, group_id, sender_id, content, reply_to_id=reply_to_id)
    await session.execute(
        update(GroupMember)
        .where(GroupMember.group_id == group_id, GroupMember.member_id == sender_id)
        .values(last_read_seq=message.seq)
    )
    await session.commit()
    return message


async def list_messages(
    session: AsyncSession,
    group_id: uuid.UUID,
    member_id: uuid.UUID,
    *,
    after: int | None,
    before: int | None,
    limit: int,
) -> list[Message]:
    """after 用于补齐新消息（升序取最早的 limit 条），before 用于向上翻页（取更早的 limit 条）；结果按 seq 升序。"""
    await require_membership(session, group_id, member_id)
    query = select(Message).where(Message.group_id == group_id)
    if after is not None:
        rows = await session.scalars(
            query.where(Message.seq > after).order_by(Message.seq).limit(limit)
        )
        return list(rows)
    if before is not None:
        query = query.where(Message.seq < before)
    rows = await session.scalars(query.order_by(Message.seq.desc()).limit(limit))
    return list(reversed(list(rows)))


async def mark_read(
    session: AsyncSession, group_id: uuid.UUID, member_id: uuid.UUID, seq: int
) -> int:
    """已读位置只前移、不超过群组最新序号，返回更新后的位置。"""
    await require_membership(session, group_id, member_id)
    last_seq = select(Group.last_seq).where(Group.id == group_id).scalar_subquery()
    new_seq = await session.scalar(
        update(GroupMember)
        .where(GroupMember.group_id == group_id, GroupMember.member_id == member_id)
        .values(last_read_seq=func.greatest(GroupMember.last_read_seq, func.least(seq, last_seq)))
        .returning(GroupMember.last_read_seq)
    )
    await session.commit()
    return new_seq


async def to_out(
    session: AsyncSession, group_id: uuid.UUID, rows: Iterable[Message]
) -> list[MessageOut]:
    """把消息行组装为接口格式：批量带出引用摘要与本页消息的 Reaction，保持输入顺序。"""
    messages = list(rows)
    if not messages:
        return []
    reactions = await _reactions(session, group_id, [m.id for m in messages])
    reply_ids = [m.reply_to_id for m in messages if m.reply_to_id is not None]
    replies: dict[uuid.UUID, Message] = {}
    if reply_ids:
        targets = await session.scalars(
            select(Message).where(Message.group_id == group_id, Message.id.in_(reply_ids))
        )
        replies = {m.id: m for m in targets}
    return [
        MessageOut(
            id=m.id,
            group_id=m.group_id,
            seq=m.seq,
            sender_id=m.sender_id,
            content=m.content,
            reply_to=_preview(replies.get(m.reply_to_id)) if m.reply_to_id else None,
            reactions=reactions.get(m.id, []),
            created_at=m.created_at,
        )
        for m in messages
    ]


async def reactions_of(
    session: AsyncSession, group_id: uuid.UUID, message_id: uuid.UUID
) -> list[ReactionOut]:
    return (await _reactions(session, group_id, [message_id])).get(message_id, [])


async def add_reaction(
    session: AsyncSession,
    group_id: uuid.UUID,
    message_id: uuid.UUID,
    member_id: uuid.UUID,
    emoji: str,
) -> None:
    """添加 Reaction，幂等；只允许对同群组的消息操作。"""
    await _require_message(session, group_id, member_id, message_id)
    await session.execute(
        insert(MessageReaction)
        .values(message_id=message_id, member_id=member_id, emoji=emoji)
        .on_conflict_do_nothing()
    )
    await session.commit()


async def remove_reaction(
    session: AsyncSession,
    group_id: uuid.UUID,
    message_id: uuid.UUID,
    member_id: uuid.UUID,
    emoji: str,
) -> None:
    """删除自己的 Reaction，幂等。"""
    await _require_message(session, group_id, member_id, message_id)
    await session.execute(
        delete(MessageReaction).where(
            MessageReaction.message_id == message_id,
            MessageReaction.member_id == member_id,
            MessageReaction.emoji == emoji,
        )
    )
    await session.commit()


async def _require_message(
    session: AsyncSession, group_id: uuid.UUID, member_id: uuid.UUID, message_id: uuid.UUID
) -> None:
    await require_membership(session, group_id, member_id)
    message = await session.get(Message, message_id)
    if message is None or message.group_id != group_id:
        raise NotFoundError("消息不存在")


async def _reactions(
    session: AsyncSession, group_id: uuid.UUID, message_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[ReactionOut]]:
    """按消息聚合 Reaction，Emoji 按首次添加时间排序，成员按添加时间排序。"""
    rows = await session.execute(
        select(MessageReaction.message_id, MessageReaction.emoji, MessageReaction.member_id)
        .join(Message, Message.id == MessageReaction.message_id)
        .where(Message.group_id == group_id, MessageReaction.message_id.in_(message_ids))
        .order_by(MessageReaction.created_at, MessageReaction.member_id)
    )
    grouped: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = defaultdict(lambda: defaultdict(list))
    for message_id, emoji, member_id in rows:
        grouped[message_id][emoji].append(member_id)
    return {
        message_id: [
            ReactionOut(emoji=emoji, member_ids=members) for emoji, members in by_emoji.items()
        ]
        for message_id, by_emoji in grouped.items()
    }


def _preview(message: Message | None) -> MessagePreviewOut | None:
    if message is None:
        return None
    return MessagePreviewOut(
        id=message.id, seq=message.seq, sender_id=message.sender_id, content=message.content
    )
