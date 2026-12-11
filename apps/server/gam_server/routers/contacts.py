"""联系人接口：联系人列表与好友申请；申请状态变化推送给双方。"""

import uuid

from fastapi import APIRouter

from gam_server.deps import HubDep, MemberDep, SessionDep
from gam_server.schemas import ContactRequestIn, ContactRequestOut, MemberOut
from gam_server.services import contacts

router = APIRouter()


@router.get("/contacts", response_model=list[MemberOut])
async def list_contacts(session: SessionDep, member: MemberDep) -> list[MemberOut]:
    return [MemberOut.model_validate(m) for m in await contacts.list_contacts(session, member.id)]


@router.get("/contact-requests", response_model=list[ContactRequestOut])
async def list_requests(session: SessionDep, member: MemberDep) -> list[ContactRequestOut]:
    return await contacts.list_pending_requests(session, member.id)


@router.post("/contact-requests", response_model=ContactRequestOut)
async def create_request(
    body: ContactRequestIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> ContactRequestOut:
    request, _ = await contacts.create_request(session, member.id, body.to_member_id)
    return await _publish(session, hub, request)


@router.post("/contact-requests/{request_id}/accept", response_model=ContactRequestOut)
async def accept(
    request_id: uuid.UUID, session: SessionDep, hub: HubDep, member: MemberDep
) -> ContactRequestOut:
    request, _ = await contacts.respond(session, member.id, request_id, accept=True)
    return await _publish(session, hub, request)


@router.post("/contact-requests/{request_id}/reject", response_model=ContactRequestOut)
async def reject(
    request_id: uuid.UUID, session: SessionDep, hub: HubDep, member: MemberDep
) -> ContactRequestOut:
    request, _ = await contacts.respond(session, member.id, request_id, accept=False)
    return await _publish(session, hub, request)


async def _publish(session: SessionDep, hub: HubDep, request) -> ContactRequestOut:
    out = await contacts.to_out(session, request)
    payload = out.model_dump(mode="json", by_alias=True)
    await hub.push([request.from_id, request.to_id], "contactRequest.updated", payload)
    return out
