"""项目接口：项目列表、消息历史、发送消息、更新已读位置；新消息推送给项目全部成员，已读位置推送给自己的其他设备。"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from gam_server.deps import HubDep, MemberDep, SessionDep
from gam_server.schemas import MessageOut, ProjectOut, ReadIn, SendMessageIn
from gam_server.services import messages, projects

router = APIRouter()


@router.get("/projects", response_model=list[ProjectOut])
async def list_projects(session: SessionDep, member: MemberDep) -> list[ProjectOut]:
    return await projects.list_projects(session, member.id)


@router.get("/projects/{project_id}/messages", response_model=list[MessageOut])
async def list_messages(
    project_id: uuid.UUID,
    session: SessionDep,
    member: MemberDep,
    after: Annotated[int | None, Query(ge=0)] = None,
    before: Annotated[int | None, Query(ge=1)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[MessageOut]:
    rows = await messages.list_messages(
        session, project_id, member.id, after=after, before=before, limit=limit
    )
    return [MessageOut.model_validate(m) for m in rows]


@router.post("/projects/{project_id}/messages", response_model=MessageOut)
async def send_message(
    project_id: uuid.UUID, body: SendMessageIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> MessageOut:
    message = await messages.send_message(
        session, project_id, member.id, body.content.model_dump(by_alias=True)
    )
    out = MessageOut.model_validate(message)
    recipients = await projects.member_ids(session, project_id)
    await hub.push(recipients, "message.created", out.model_dump(mode="json", by_alias=True))
    return out


@router.post("/projects/{project_id}/read")
async def mark_read(
    project_id: uuid.UUID, body: ReadIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> dict[str, int]:
    """更新已读位置后推送给自己的所有连接，其他设备同步未读数。"""
    last_read_seq = await messages.mark_read(session, project_id, member.id, body.seq)
    payload = {"projectId": str(project_id), "lastReadSeq": last_read_seq}
    await hub.push([member.id], "project.read", payload)
    return {"lastReadSeq": last_read_seq}
