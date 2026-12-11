// 插件与中心服务端之间的数据格式，与 apps/server/gam_server/schemas.py 一一对应。

export interface Member {
  id: string
  kind: 'human'
  displayName: string
}

export interface TextContent {
  type: 'text'
  text: string
}

export type MessageContent = TextContent

export interface Message {
  id: string
  projectId: string
  /** 项目内单调递增的序号 */
  seq: number
  senderId: string
  content: MessageContent
  createdAt: string
}

export interface Project {
  id: string
  kind: 'direct' | 'group'
  topic: string | null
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

/** 服务端经 WebSocket 推送的帧 */
export type ServerFrame =
  | { type: 'ready'; payload: Me }
  | { type: 'me.updated'; payload: Me }
  | { type: 'member.updated'; payload: Member }
  | { type: 'project.read'; payload: { projectId: string; lastReadSeq: number } }
  | { type: 'message.created'; payload: Message }
  | { type: 'contactRequest.updated'; payload: ContactRequest }

/** 客户端经 WebSocket 发送的帧 */
export type ClientFrame = { type: 'auth'; payload: { token: string } }
