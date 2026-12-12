"""PostgreSQL 表结构：账号与登录身份、成员、群组、消息、联系人。"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from gam_server.db import Base


def _id_column() -> Mapped[uuid.UUID]:
    return mapped_column(primary_key=True, default=uuid.uuid4)


def _created_at_column() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[uuid.UUID] = _id_column()
    created_at: Mapped[datetime] = _created_at_column()


class AccountToken(Base):
    """登录凭证：只保存 token 的 SHA-256，一个账号可在多台设备各持一个 token。"""

    __tablename__ = "account_tokens"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"), index=True)
    created_at: Mapped[datetime] = _created_at_column()


class AccountIdentity(Base):
    """账号绑定的登录身份：provider 为 phone、email、github；subject 用于判断归属，value 用于显示。

    主键 (provider, subject) 保证一个身份只属于一个账号；(account_id, provider) 唯一保证每类身份只绑定一个。
    """

    __tablename__ = "account_identities"
    __table_args__ = (UniqueConstraint("account_id", "provider"),)

    provider: Mapped[str] = mapped_column(String(16), primary_key=True)
    subject: Mapped[str] = mapped_column(String(320), primary_key=True)
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"), index=True)
    value: Mapped[str] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created_at_column()


class AuthSession(Base):
    """GitHub 登录会话：id 同时作为 OAuth state；status 为 pending、completed、failed、consumed。"""

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = _id_column()
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    result_account_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("accounts.id"))
    error: Mapped[str | None] = mapped_column(String(200))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created_at_column()


class Member(Base):
    """收发消息的主体；kind 目前只有 human，以后加入 agent、skill、connector。"""

    __tablename__ = "members"

    id: Mapped[uuid.UUID] = _id_column()
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    display_name: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = _created_at_column()


class Group(Base):
    """会话即群组：direct 是恰好两个成员的一对一群组，multi 有话题与管理者 owner_id。"""

    __tablename__ = "groups"

    id: Mapped[uuid.UUID] = _id_column()
    kind: Mapped[str] = mapped_column(String(16))
    topic: Mapped[str | None] = mapped_column(String(200))
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("members.id"))
    direct_key: Mapped[str | None] = mapped_column(String(80), unique=True)
    last_seq: Mapped[int] = mapped_column(BigInteger, default=0)
    created_at: Mapped[datetime] = _created_at_column()


class GroupMember(Base):
    __tablename__ = "group_members"

    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id"), primary_key=True)
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("members.id"), primary_key=True, index=True
    )
    last_read_seq: Mapped[int] = mapped_column(BigInteger, default=0)
    joined_at: Mapped[datetime] = _created_at_column()


class Message(Base):
    """消息：seq 在群组内单调递增；content 按 type 区分；reply_to_id 指向被引用的消息。"""

    __tablename__ = "messages"
    __table_args__ = (UniqueConstraint("group_id", "seq"),)

    id: Mapped[uuid.UUID] = _id_column()
    group_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("groups.id"))
    seq: Mapped[int] = mapped_column(BigInteger)
    sender_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    reply_to_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("messages.id"))
    created_at: Mapped[datetime] = _created_at_column()


class MessageReaction(Base):
    """消息上的 Reaction：同一成员对同一消息的同一 Emoji 只有一行。"""

    __tablename__ = "message_reactions"

    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("messages.id"), primary_key=True)
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"), primary_key=True)
    emoji: Mapped[str] = mapped_column(String(32), primary_key=True)
    created_at: Mapped[datetime] = _created_at_column()


class Invite(Base):
    """邀请链接：kind 为 contact 时邀请人加为联系人，为 group 时加入 group_id 指定的群组。

    code 是链接中的随机串；max_uses 为 NULL 表示不限次数；群组删除时邀请一并删除。
    """

    __tablename__ = "invites"

    code: Mapped[str] = mapped_column(String(16), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16))
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("groups.id", ondelete="CASCADE"), index=True
    )
    inviter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int | None] = mapped_column()
    used_count: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = _created_at_column()


class Contact(Base):
    """联系人关系：双方各一行，owner 的联系人列表即 owner_id 等于自己的所有行。"""

    __tablename__ = "contacts"

    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"), primary_key=True)
    contact_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"), primary_key=True)
    created_at: Mapped[datetime] = _created_at_column()


class ContactRequest(Base):
    """好友申请：status 为 pending、accepted、rejected；同一对成员同时只有一条 pending 申请。"""

    __tablename__ = "contact_requests"
    __table_args__ = (
        Index(
            "uq_contact_requests_pending",
            "from_id",
            "to_id",
            unique=True,
            postgresql_where="status = 'pending'",
        ),
    )

    id: Mapped[uuid.UUID] = _id_column()
    from_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"))
    to_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id"), index=True)
    status: Mapped[str] = mapped_column(String(16), default="pending")
    created_at: Mapped[datetime] = _created_at_column()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
