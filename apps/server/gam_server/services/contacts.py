"""联系人服务：发送、同意、拒绝好友申请；同意后建立双向联系人关系与一对一项目。"""

import uuid

from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from gam_server.errors import AppError, ForbiddenError, NotFoundError
from gam_server.models import Contact, ContactRequest, Member, Project
from gam_server.schemas import ContactRequestOut, MemberOut
from gam_server.services.projects import ensure_direct_project


async def list_contacts(session: AsyncSession, owner_id: uuid.UUID) -> list[Member]:
    rows = await session.scalars(
        select(Member)
        .join(Contact, Contact.contact_id == Member.id)
        .where(Contact.owner_id == owner_id)
        .order_by(Member.display_name)
    )
    return list(rows)


async def list_pending_requests(
    session: AsyncSession, member_id: uuid.UUID
) -> list[ContactRequestOut]:
    """成员收到和发出的全部待处理申请。"""
    rows = await session.scalars(
        select(ContactRequest)
        .where(
            ContactRequest.status == "pending",
            or_(ContactRequest.from_id == member_id, ContactRequest.to_id == member_id),
        )
        .order_by(ContactRequest.created_at.desc())
    )
    return [await to_out(session, request) for request in rows]


async def create_request(
    session: AsyncSession, from_id: uuid.UUID, to_id: uuid.UUID
) -> tuple[ContactRequest, Project | None]:
    """发送申请；对方已向自己发出待处理申请时直接同意它，返回的项目不为 None。"""
    if from_id == to_id:
        raise AppError("不能添加自己为联系人")
    if await session.get(Member, to_id) is None:
        raise NotFoundError("成员不存在")
    if await session.get(Contact, (from_id, to_id)) is not None:
        raise AppError("对方已经是你的联系人")

    reverse = await _pending(session, to_id, from_id)
    if reverse is not None:
        return reverse, await _accept(session, reverse)

    existing = await _pending(session, from_id, to_id)
    if existing is not None:
        return existing, None
    request = ContactRequest(from_id=from_id, to_id=to_id, status="pending")
    session.add(request)
    await session.commit()
    await session.refresh(request)
    return request, None


async def respond(
    session: AsyncSession, member_id: uuid.UUID, request_id: uuid.UUID, *, accept: bool
) -> tuple[ContactRequest, Project | None]:
    """申请的接收方同意或拒绝；同意时返回新建或已有的一对一项目。"""
    request = await session.get(ContactRequest, request_id)
    if request is None or request.status != "pending":
        raise NotFoundError("申请不存在或已处理")
    if request.to_id != member_id:
        raise ForbiddenError("只有申请的接收方可以处理申请")
    if accept:
        return request, await _accept(session, request)
    request.status = "rejected"
    await session.commit()
    await session.refresh(request)
    return request, None


async def to_out(session: AsyncSession, request: ContactRequest) -> ContactRequestOut:
    from_member = await session.get(Member, request.from_id)
    to_member = await session.get(Member, request.to_id)
    return ContactRequestOut(
        id=request.id,
        from_member=MemberOut.model_validate(from_member),
        to_member=MemberOut.model_validate(to_member),
        status=request.status,
        created_at=request.created_at,
    )


async def _pending(
    session: AsyncSession, from_id: uuid.UUID, to_id: uuid.UUID
) -> ContactRequest | None:
    return await session.scalar(
        select(ContactRequest).where(
            ContactRequest.from_id == from_id,
            ContactRequest.to_id == to_id,
            ContactRequest.status == "pending",
        )
    )


async def _accept(session: AsyncSession, request: ContactRequest) -> Project:
    request.status = "accepted"
    await session.execute(
        insert(Contact)
        .values(
            [
                {"owner_id": request.from_id, "contact_id": request.to_id},
                {"owner_id": request.to_id, "contact_id": request.from_id},
            ]
        )
        .on_conflict_do_nothing()
    )
    project = await ensure_direct_project(session, request.from_id, request.to_id)
    await session.commit()
    await session.refresh(request)
    return project
