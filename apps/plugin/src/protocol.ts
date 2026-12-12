// 插件与中心服务端之间的数据格式，与 apps/server/gam_server/schemas.py 一一对应。

export interface Member {
  id: string
  kind: 'human'
  displayName: string
}

export interface TextContent {
  type: 'text'
  text: string
  /** @ 的成员 ID；为空表示没有 @ */
  mentions: string[]
}

/** 成员变化写进消息流的事件：actorId 是操作者，targetId 是新增成员、退出的成员或新管理者 */
export interface SystemContent {
  type: 'system'
  event: 'group_created' | 'member_added' | 'member_left' | 'member_removed' | 'owner_transferred'
  actorId: string
  targetId: string | null
}

export type MessageContent = TextContent | SystemContent

/** 引用摘要：只带一层，不含 replyTo 与 reactions */
export interface MessagePreview {
  id: string
  seq: number
  senderId: string
  content: MessageContent
}

export interface Reaction {
  emoji: string
  /** 已添加该 Emoji 的成员 */
  memberIds: string[]
}

export interface Message {
  id: string
  groupId: string
  /** 群组内单调递增的序号 */
  seq: number
  senderId: string
  content: MessageContent
  replyTo: MessagePreview | null
  /** 按首次添加时间排序 */
  reactions: Reaction[]
  createdAt: string
}

/** group.updated 推送的群组快照：成员各自的已读位置不同，不带 lastReadSeq */
export type GroupFrame = Omit<Group, 'lastReadSeq'>

export interface Group {
  id: string
  kind: 'direct' | 'multi'
  topic: string | null
  /** 多人群组的管理者；一对一为 null */
  ownerId: string | null
  members: Member[]
  lastSeq: number
  /** 当前成员的已读位置；未读数为 lastSeq - lastReadSeq */
  lastReadSeq: number
  lastMessage: Message | null
}

export interface ContactRequest {
  id: string
  from: Member
  to: Member
  status: 'pending' | 'accepted' | 'rejected'
  createdAt: string
}

export interface RegisterResult {
  member: Member
  token: string
}

export type IdentityProvider = 'phone' | 'email' | 'github'

/** 账号绑定的登录身份：手机号（E.164）、邮箱或 GitHub 用户名 */
export interface Identity {
  provider: IdentityProvider
  value: string
}

export interface Me {
  member: Member
  identities: Identity[]
}

export interface AuthResult {
  /** bound：身份绑定到当前账号；switched：身份已属于其他账号，本设备切换过去 */
  outcome: 'bound' | 'switched'
  me: Me
  /** 只在 switched 时返回：目标账号在本设备的新 token */
  token: string | null
}

export interface GithubAuth {
  id: string
  authorizeUrl: string
}

export interface GithubAuthStatus {
  status: 'pending' | 'failed' | 'completed'
  reason: string | null
  result: AuthResult | null
}

export interface Invite {
  code: string
  kind: 'contact' | 'group'
  /** 群组邀请时被加入的群组；联系人邀请为 null */
  groupId: string | null
  inviter: Member
  /** 展示用：群组邀请为话题，联系人邀请为邀请人昵称 */
  title: string
  expiresAt: string
  /** null 表示不限次数 */
  remainingUses: number | null
}

export interface InviteLink extends Invite {
  url: string
}

export interface InviteAccepted {
  kind: 'contact' | 'group'
  /** 接受后打开的会话 */
  group: GroupFrame
}

/** 服务端经 WebSocket 推送的帧 */
export type ServerFrame =
  | { type: 'ready'; payload: Me }
  | { type: 'me.updated'; payload: Me }
  | { type: 'member.updated'; payload: Member }
  | { type: 'group.read'; payload: { groupId: string; lastReadSeq: number } }
  | { type: 'message.created'; payload: Message }
  | {
      type: 'message.reactions.updated'
      payload: { groupId: string; messageId: string; reactions: Reaction[] }
    }
  | { type: 'contactRequest.updated'; payload: ContactRequest }
  | { type: 'group.updated'; payload: GroupFrame }
  | { type: 'group.removed'; payload: { groupId: string } }
  | { type: 'contact.added'; payload: Member }

/** 客户端经 WebSocket 发送的帧 */
export type ClientFrame = { type: 'auth'; payload: { token: string } }
