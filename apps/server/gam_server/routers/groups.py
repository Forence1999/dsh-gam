"""群组接口：创建群组、改话题与转让管理者、成员增减、消息历史、发送消息、更新已读位置。

新消息与成员变化写进消息流后推送给群组成员；直接改动成员关系时额外推送 group.updated 与 group.removed。
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from gam_server.deps import HubDep, MemberDep, SessionDep
from gam_server.schemas import (
    AddMemberIn,
    CreateGroupIn,
    GroupFrameOut,
    GroupOut,
    MessageOut,
    ReactionIn,
    ReactionOut,
    ReadIn,
    SendMessageIn,
    UpdateGroupIn,
)
from gam_server.services import groups, membership, messages

router = APIRouter()


@router.get("/groups", response_model=list[GroupOut])
async def list_groups(session: SessionDep, member: MemberDep) -> list[GroupOut]:
    return await groups.list_groups(session, member.id)


@router.post("/groups", response_model=GroupFrameOut)
async def create_group(
    body: CreateGroupIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> GroupFrameOut:
    group = await groups.create_group(session, member.id, body.topic)
    await _publish(session, hub, group.id, member.id)
    return group


@router.patch("/groups/{group_id}", response_model=GroupFrameOut)
async def update_group(
    group_id: uuid.UUID,
    body: UpdateGroupIn,
    session: SessionDep,
    hub: HubDep,
    member: MemberDep,
) -> GroupFrameOut:
    """改话题、转让管理者；有成员关系变化时同时推送系统消息。"""
    await groups.update_group(
        session, group_id, member.id, topic=body.topic, owner_id=body.owner_id
    )
    return await _publish(session, hub, group_id, member.id)


@router.post("/groups/{group_id}/members", response_model=GroupFrameOut)
async def add_member(
    group_id: uuid.UUID,
    body: AddMemberIn,
    session: SessionDep,
    hub: HubDep,
    member: MemberDep,
) -> GroupFrameOut:
    await groups.add_member(session, group_id, member.id, body.member_id)
    return await _publish(session, hub, group_id, member.id)


@router.delete("/groups/{group_id}/members/{member_id}", status_code=204)
async def remove_member(
    group_id: uuid.UUID,
    member_id: uuid.UUID,
    session: SessionDep,
    hub: HubDep,
    member: MemberDep,
) -> None:
    """管理者移除他人或本人退出；被移除的成员收到 group.removed。"""
    remaining = [mid for mid in await membership.member_ids(session, group_id) if mid != member_id]
    deleted = await groups.remove_member(session, group_id, member.id, member_id)
    await hub.push([member_id], "group.removed", {"groupId": str(group_id)})
    if not deleted:
        await _publish(session, hub, group_id, member.id, recipients=remaining)


@router.get("/groups/{group_id}/messages", response_model=list[MessageOut])
async def list_messages(
    group_id: uuid.UUID,
    session: SessionDep,
    member: MemberDep,
    after: Annotated[int | None, Query(ge=0)] = None,
    before: Annotated[int | None, Query(ge=1)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[MessageOut]:
    rows = await messages.list_messages(
        session, group_id, member.id, after=after, before=before, limit=limit
    )
    return await messages.to_out(session, group_id, rows)


@router.post("/groups/{group_id}/messages", response_model=MessageOut)
async def send_message(
    group_id: uuid.UUID, body: SendMessageIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> MessageOut:
    message = await messages.send_message(
        session, group_id, member.id, body.content, body.reply_to_id
    )
    [out] = await messages.to_out(session, group_id, [message])
    await hub.push(
        await membership.member_ids(session, group_id),
        "message.created",
        out.model_dump(mode="json", by_alias=True),
    )
    return out


@router.put("/groups/{group_id}/messages/{message_id}/reactions", response_model=list[ReactionOut])
async def add_reaction(
    group_id: uuid.UUID,
    message_id: uuid.UUID,
    body: ReactionIn,
    session: SessionDep,
    hub: HubDep,
    member: MemberDep,
) -> list[ReactionOut]:
    await messages.add_reaction(session, group_id, message_id, member.id, body.emoji)
    return await _publish_reactions(session, hub, group_id, message_id)


@router.delete(
    "/groups/{group_id}/messages/{message_id}/reactions/{emoji}",
    response_model=list[ReactionOut],
)
async def remove_reaction(
    group_id: uuid.UUID,
    message_id: uuid.UUID,
    emoji: str,
    session: SessionDep,
    hub: HubDep,
    member: MemberDep,
) -> list[ReactionOut]:
    await messages.remove_reaction(session, group_id, message_id, member.id, emoji)
    return await _publish_reactions(session, hub, group_id, message_id)


@router.post("/groups/{group_id}/read")
async def mark_read(
    group_id: uuid.UUID, body: ReadIn, session: SessionDep, hub: HubDep, member: MemberDep
) -> dict[str, int]:
    """更新已读位置后推送给自己的所有连接，其他设备同步未读数。"""
    last_read_seq = await messages.mark_read(session, group_id, member.id, body.seq)
    payload = {"groupId": str(group_id), "lastReadSeq": last_read_seq}
    await hub.push([member.id], "group.read", payload)
    return {"lastReadSeq": last_read_seq}


async def _publish_reactions(
    session: SessionDep, hub: HubDep, group_id: uuid.UUID, message_id: uuid.UUID
) -> list[ReactionOut]:
    """返回该消息的完整 Reaction 列表，并推送给群组全部成员。"""
    reactions = await messages.reactions_of(session, group_id, message_id)
    payload = {
        "groupId": str(group_id),
        "messageId": str(message_id),
        "reactions": [r.model_dump(mode="json", by_alias=True) for r in reactions],
    }
    await hub.push(
        await membership.member_ids(session, group_id), "message.reactions.updated", payload
    )
    return reactions


async def _publish(
    session: SessionDep,
    hub: HubDep,
    group_id: uuid.UUID,
    viewer_id: uuid.UUID,
    recipients: list[uuid.UUID] | None = None,
) -> GroupFrameOut:
    """向群组全部成员（或指定成员）推送群组快照与最新一条消息，并返回快照给调用方。"""
    group = await groups.frame(session, group_id, viewer_id)
    targets = (
        recipients if recipients is not None else await membership.member_ids(session, group_id)
    )
    await hub.push(targets, "group.updated", group.model_dump(mode="json", by_alias=True))
    if group.last_message is not None:
        await hub.push(
            targets,
            "message.created",
            group.last_message.model_dump(mode="json", by_alias=True),
        )
    return group
