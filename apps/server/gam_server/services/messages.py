"""消息服务：发送消息（分配项目内序号）、按序号拉取历史、更新已读位置。"""

import uuid

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.models import Message, Project, ProjectMember
from gam_server.services.projects import require_membership


async def send_message(
    session: AsyncSession, project_id: uuid.UUID, sender_id: uuid.UUID, content: dict
) -> Message:
    """在一个事务内递增项目的 last_seq 并写入消息；发送者的已读位置同步前移。"""
    await require_membership(session, project_id, sender_id)
    seq = await session.scalar(
        update(Project)
        .where(Project.id == project_id)
        .values(last_seq=Project.last_seq + 1)
        .returning(Project.last_seq)
    )
    message = Message(project_id=project_id, seq=seq, sender_id=sender_id, content=content)
    session.add(message)
    await session.execute(
        update(ProjectMember)
        .where(ProjectMember.project_id == project_id, ProjectMember.member_id == sender_id)
        .values(last_read_seq=seq)
    )
    await session.commit()
    await session.refresh(message)
    return message


async def list_messages(
    session: AsyncSession,
    project_id: uuid.UUID,
    member_id: uuid.UUID,
    *,
    after: int | None,
    before: int | None,
    limit: int,
) -> list[Message]:
    """after 用于补齐新消息（升序取最早的 limit 条），before 用于向上翻页（取更早的 limit 条）；结果按 seq 升序。"""
    await require_membership(session, project_id, member_id)
    query = select(Message).where(Message.project_id == project_id)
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
    session: AsyncSession, project_id: uuid.UUID, member_id: uuid.UUID, seq: int
) -> int:
    """已读位置只前移、不超过项目最新序号，返回更新后的位置。"""
    await require_membership(session, project_id, member_id)
    last_seq = select(Project.last_seq).where(Project.id == project_id).scalar_subquery()
    new_seq = await session.scalar(
        update(ProjectMember)
        .where(ProjectMember.project_id == project_id, ProjectMember.member_id == member_id)
        .values(last_read_seq=func.greatest(ProjectMember.last_read_seq, func.least(seq, last_seq)))
        .returning(ProjectMember.last_read_seq)
    )
    await session.commit()
    return new_seq
