"""接口数据格式：JSON 字段统一使用 camelCase，与插件端 `protocol.ts` 的 TypeScript 定义一一对应。"""

import uuid
from datetime import datetime
from typing import Literal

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


class MessageOut(WireModel):
    id: uuid.UUID
    project_id: uuid.UUID
    seq: int
    sender_id: uuid.UUID
    content: TextContent
    created_at: datetime


class ProjectOut(WireModel):
    id: uuid.UUID
    kind: Literal["direct", "group"]
    topic: str | None
    members: list[MemberOut]
    last_seq: int
    last_read_seq: int
    last_message: MessageOut | None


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


class SendMessageIn(WireModel):
    content: TextContent


class ReadIn(WireModel):
    seq: int = Field(ge=0)
