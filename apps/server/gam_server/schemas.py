"""接口数据格式：JSON 字段统一使用 camelCase，与插件端 `protocol.ts` 的 TypeScript 定义一一对应。"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class WireModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class MemberOut(WireModel):
    id: uuid.UUID
    kind: Literal["human"]
    display_name: str


class TextContent(WireModel):
    type: Literal["text"]
    text: str = Field(min_length=1, max_length=10000)
    # @ 的成员 ID；为空表示没有 @
    mentions: list[uuid.UUID] = Field(default_factory=list)


class SystemEvent(WireModel):
    """成员变化写进消息流的事件：actor 是操作者，target 是新增成员、退出的成员或新管理者。"""

    type: Literal["system"] = "system"
    event: Literal[
        "group_created", "member_added", "member_left", "member_removed", "owner_transferred"
    ]
    actor_id: uuid.UUID
    target_id: uuid.UUID | None


MessageContent = Annotated[TextContent | SystemEvent, Field(discriminator="type")]


class MessagePreviewOut(WireModel):
    """引用摘要：只带一层，不含 reply_to 与 reactions。"""

    id: uuid.UUID
    seq: int
    sender_id: uuid.UUID
    content: MessageContent


class ReactionOut(WireModel):
    emoji: str
    member_ids: list[uuid.UUID]


class MessageOut(WireModel):
    id: uuid.UUID
    group_id: uuid.UUID
    seq: int
    sender_id: uuid.UUID
    content: MessageContent
    reply_to: MessagePreviewOut | None
    reactions: list[ReactionOut]
    created_at: datetime


class GroupFrameOut(WireModel):
    """推送用的群组快照：成员各自的已读位置不同，不带 last_read_seq，由客户端保留本地值。"""

    id: uuid.UUID
    kind: Literal["direct", "multi"]
    topic: str | None
    owner_id: uuid.UUID | None
    members: list[MemberOut]
    last_seq: int
    last_message: MessageOut | None


class GroupOut(GroupFrameOut):
    last_read_seq: int


class ContactRequestOut(WireModel):
    id: uuid.UUID
    from_member: MemberOut = Field(alias="from")
    to_member: MemberOut = Field(alias="to")
    status: Literal["pending", "accepted", "rejected"]
    created_at: datetime


class RegisterOut(WireModel):
    member: MemberOut
    token: str


class IdentityOut(WireModel):
    provider: Literal["phone", "email", "github"]
    value: str


class MeOut(WireModel):
    member: MemberOut
    identities: list[IdentityOut]


class RenameIn(WireModel):
    display_name: str = Field(min_length=1, max_length=64)


class BindIn(WireModel):
    provider: Literal["phone", "email"]
    value: str = Field(min_length=1, max_length=320)


class AuthResultOut(WireModel):
    outcome: Literal["bound", "switched"]
    me: MeOut
    # 只在 switched 时返回：目标账号在本设备的新 token
    token: str | None


class GithubAuthOut(WireModel):
    id: uuid.UUID
    authorize_url: str


class GithubAuthStatusOut(WireModel):
    status: Literal["pending", "failed", "completed"]
    reason: str | None = None
    result: AuthResultOut | None = None


class ContactRequestIn(WireModel):
    to_member_id: uuid.UUID


class CreateGroupIn(WireModel):
    topic: str = Field(min_length=1, max_length=200)


class UpdateGroupIn(WireModel):
    """改话题与转让管理者可以同时出现；不传的字段不变。"""

    topic: str | None = Field(default=None, min_length=1, max_length=200)
    owner_id: uuid.UUID | None = None


class AddMemberIn(WireModel):
    member_id: uuid.UUID


class CreateInviteIn(WireModel):
    kind: Literal["contact", "group"]
    # 群组邀请必填
    group_id: uuid.UUID | None = None
    expires_in_hours: int = Field(default=168, ge=1, le=720)
    # 不传表示不限次数
    max_uses: int | None = Field(default=None, ge=1, le=500)


class InviteOut(WireModel):
    code: str
    kind: Literal["contact", "group"]
    group_id: uuid.UUID | None
    inviter: MemberOut
    # 展示用：群组邀请为话题，联系人邀请为邀请人昵称
    title: str
    expires_at: datetime
    # null 表示不限次数
    remaining_uses: int | None


class InviteLinkOut(InviteOut):
    url: str


class AcceptInviteOut(WireModel):
    kind: Literal["contact", "group"]
    # 接受后打开的会话：联系人邀请为一对一会话，群组邀请为该群组
    group: GroupFrameOut


class SendMessageIn(WireModel):
    content: TextContent
    reply_to_id: uuid.UUID | None = None


class ReactionIn(WireModel):
    emoji: str = Field(min_length=1, max_length=32)


class ReadIn(WireModel):
    seq: int = Field(ge=0)
