"""项目服务：创建一对一项目、列出成员所在的项目、校验成员身份。"""

import uuid
from datetime import datetime

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import NotFoundError
from gam_server.models import Member, Message, Project, ProjectMember
from gam_server.schemas import MemberOut, MessageOut, ProjectOut


async def ensure_direct_project(session: AsyncSession, a: uuid.UUID, b: uuid.UUID) -> Project:
    """返回两个成员之间的一对一项目，不存在时创建；调用方负责提交事务。"""
    direct_key = ":".join(sorted([str(a), str(b)]))
    await session.execute(
        insert(Project)
        .values(id=uuid.uuid4(), kind="direct", direct_key=direct_key, last_seq=0)
        .on_conflict_do_nothing(index_elements=["direct_key"])
    )
    project = await session.scalar(select(Project).where(Project.direct_key == direct_key))
    assert project is not None
    await session.execute(
        insert(ProjectMember)
        .values(
            [{"project_id": project.id, "member_id": mid, "last_read_seq": 0} for mid in (a, b)]
        )
        .on_conflict_do_nothing()
    )
    return project


async def require_membership(
    session: AsyncSession, project_id: uuid.UUID, member_id: uuid.UUID
) -> ProjectMember:
    membership = await session.get(ProjectMember, (project_id, member_id))
    if membership is None:
        raise NotFoundError("项目不存在或你不是项目成员")
    return membership


async def member_ids(session: AsyncSession, project_id: uuid.UUID) -> list[uuid.UUID]:
    rows = await session.scalars(
        select(ProjectMember.member_id).where(ProjectMember.project_id == project_id)
    )
    return list(rows)


async def co_member_ids(session: AsyncSession, member_id: uuid.UUID) -> list[uuid.UUID]:
    """与该成员同在至少一个项目中的其他成员。"""
    own_projects = select(ProjectMember.project_id).where(ProjectMember.member_id == member_id)
    rows = await session.scalars(
        select(ProjectMember.member_id)
        .where(ProjectMember.project_id.in_(own_projects), ProjectMember.member_id != member_id)
        .distinct()
    )
    return list(rows)


async def list_projects(session: AsyncSession, member_id: uuid.UUID) -> list[ProjectOut]:
    """列出成员所在的全部项目，附带成员列表、最新消息与已读位置，按最新活动时间倒序。"""
    rows = (
        await session.execute(
            select(Project, ProjectMember.last_read_seq)
            .join(ProjectMember, ProjectMember.project_id == Project.id)
            .where(ProjectMember.member_id == member_id)
        )
    ).all()
    if not rows:
        return []
    project_ids = [project.id for project, _ in rows]

    members: dict[uuid.UUID, list[MemberOut]] = {pid: [] for pid in project_ids}
    member_rows = await session.execute(
        select(ProjectMember.project_id, Member)
        .join(Member, Member.id == ProjectMember.member_id)
        .where(ProjectMember.project_id.in_(project_ids))
    )
    for project_id, member in member_rows:
        members[project_id].append(MemberOut.model_validate(member))

    last_keys = [(project.id, project.last_seq) for project, _ in rows if project.last_seq > 0]
    last_messages: dict[uuid.UUID, MessageOut] = {}
    if last_keys:
        messages = await session.scalars(
            select(Message).where(tuple_(Message.project_id, Message.seq).in_(last_keys))
        )
        last_messages = {m.project_id: MessageOut.model_validate(m) for m in messages}

    def activity(project: Project) -> datetime:
        last = last_messages.get(project.id)
        return last.created_at if last else project.created_at

    return [
        ProjectOut(
            id=project.id,
            kind=project.kind,
            topic=project.topic,
            members=members[project.id],
            last_seq=project.last_seq,
            last_read_seq=last_read_seq,
            last_message=last_messages.get(project.id),
        )
        for project, last_read_seq in sorted(rows, key=lambda r: activity(r[0]), reverse=True)
    ]
