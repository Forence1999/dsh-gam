// 浏览器端状态与操作：账号保存在 localStorage，联系人、申请、群组、消息只保存在内存，以服务端为准。
// 本地没有账号时自动创建；绑定登录身份时若该身份已属于其他账号，本设备切换到那个账号。
// 界面通过 useGam(store, selector) 订阅状态；所有服务端请求都经由本模块发出。

import { useSyncExternalStore } from 'react'
import type {
  AuthResult,
  ContactRequest,
  GithubAuth,
  Identity,
  InviteAccepted,
  InviteLink,
  Me,
  Group,
  GroupFrame,
  Member,
  Message,
  MessagePreview,
  Reaction,
  ServerFrame,
} from '../protocol.ts'
import { createApi } from './api.ts'
import { type ConnectionStatus, PushConnection } from './connection.ts'

export interface Account {
  member: Member
  token: string
}

export type View = 'chats' | 'contacts' | 'settings'

export interface GamState {
  serverUrl: string
  account: Account | null
  /** 当前账号绑定的登录身份；null 表示尚未从服务端取得 */
  identities: Identity[] | null
  /** 正在进行的 GitHub 登录会话 */
  githubAuth: GithubAuth | null
  connection: ConnectionStatus
  view: View
  contacts: Member[]
  requests: ContactRequest[]
  /** 按最新活动时间倒序 */
  groups: Group[]
  /** groupId → 已加载的消息，按 seq 升序；未加载的群组没有键 */
  messages: Record<string, Message[]>
  /** groupId → 是否还有更早的消息 */
  hasOlder: Record<string, boolean>
  activeGroupId: string | null
  /** 正在引用的消息：按群组保存，发送后清空 */
  replyDraft: Record<string, MessagePreview | null>
  /** 刚生成的联系人邀请链接 */
  contactInvite: InviteLink | null
  /** 会话页右侧是否展开群组信息面板 */
  groupInfoOpen: boolean
  error: string | null
}

const STORAGE_KEY = 'dsh-gam:session'
// 打开邀请链接时浏览器带过来的邀请码，账号就绪后接受；链接本身不再保留
const INVITE_PARAM = 'gam_invite'
const PENDING_INVITE_KEY = 'dsh-gam:pendingInvite'
const DEFAULT_SERVER_URL = 'http://localhost:8787'
const PAGE_SIZE = 50
const GITHUB_POLL_MS = 2000

interface Saved {
  serverUrl: string
  account: Account | null
}

function loadSaved(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Saved> | null
    return { serverUrl: saved?.serverUrl ?? DEFAULT_SERVER_URL, account: saved?.account ?? null }
  } catch {
    return { serverUrl: DEFAULT_SERVER_URL, account: null }
  }
}

type AccountData = Pick<
  GamState,
  'identities' | 'githubAuth' | 'contacts' | 'requests' | 'groups' | 'messages' | 'hasOlder' | 'activeGroupId'
>

function emptyData(): AccountData {
  return {
    identities: null,
    githubAuth: null,
    contacts: [],
    requests: [],
    groups: [],
    messages: {},
    hasOlder: {},
    activeGroupId: null,
  }
}

export function unreadOf(group: Group): number {
  return Math.max(0, group.lastSeq - group.lastReadSeq)
}

export class GamStore {
  private state: GamState
  private readonly listeners = new Set<() => void>()
  private connection: PushConnection | null = null
  private pageVisible = false
  private creatingAccount = false
  private githubTimer: ReturnType<typeof setTimeout> | null = null

  constructor() {
    const saved = loadSaved()
    this.state = {
      ...saved,
      connection: 'offline',
      view: 'chats',
      groupInfoOpen: false,
      replyDraft: {},
      contactInvite: null,
      error: null,
      ...emptyData(),
    }
  }

  getSnapshot = (): GamState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** 有账号时建立连接并接受待处理的邀请，没有账号时自动创建 */
  start(): void {
    if (this.state.account) this.connectAndJoin()
    else void this.createAccount()
  }

  private connectAndJoin(): void {
    this.connect()
    void this.run(() => this.takePendingInvite())
  }

  stop(): void {
    this.connection?.stop()
    this.connection = null
    if (this.githubTimer) clearTimeout(this.githubTimer)
    this.githubTimer = null
  }

  // ---- 账号 ----

  rename(displayName: string): Promise<boolean> {
    return this.run(async () => this.applyMe(await this.api().rename(displayName)))
  }

  /** 吊销本设备 token 后自动创建新账号；传入 serverUrl 时在新服务器上创建 */
  async signOut(serverUrl = this.state.serverUrl): Promise<void> {
    const api = this.api()
    this.discardAccount(serverUrl)
    await api.signOut().catch(() => undefined)
    await this.createAccount()
  }

  bindIdentity(provider: 'phone' | 'email', value: string): Promise<boolean> {
    return this.run(async () => this.applyAuthResult(await this.api().bindIdentity(provider, value)))
  }

  /** 创建 GitHub 登录会话并打开授权页，之后轮询结果 */
  startGithub(): Promise<boolean> {
    return this.run(async () => {
      const auth = await this.api().startGithub()
      this.update({ githubAuth: auth })
      window.open(auth.authorizeUrl, '_blank')
      this.pollGithub(auth.id)
    })
  }

  cancelGithub(): void {
    if (this.githubTimer) clearTimeout(this.githubTimer)
    this.githubTimer = null
    this.update({ githubAuth: null })
  }

  // ---- 界面状态 ----

  setView(view: View): void {
    this.update({ view })
  }

  dismissError(): void {
    this.update({ error: null })
  }

  /** 主面板挂载时为 true；只有面板可见时，收到的消息才自动标为已读 */
  setPageVisible(visible: boolean): void {
    this.pageVisible = visible
    const active = this.state.activeGroupId
    if (visible && active) void this.run(() => this.markRead(active))
  }

  // ---- 会话与消息 ----

  openGroup(groupId: string): Promise<boolean> {
    this.update({ activeGroupId: groupId, groupInfoOpen: false, view: 'chats' })
    return this.run(async () => {
      if (!this.state.messages[groupId]) await this.loadLatest(groupId)
      await this.markRead(groupId)
    })
  }

  /** 打开与某个联系人的一对一群组 */
  openDirect(memberId: string): Promise<boolean> {
    const group = this.state.groups.find(
      (p) => p.kind === 'direct' && p.members.some((m) => m.id === memberId),
    )
    return group ? this.openGroup(group.id) : Promise.resolve(false)
  }

  // ---- 多人群组 ----

  // ---- 邀请 ----

  /** 生成自己的联系人邀请链接 */
  createContactInvite(): Promise<boolean> {
    return this.run(async () => {
      this.update({ contactInvite: await this.api().createInvite({ kind: 'contact' }) })
    })
  }

  /** 生成群组邀请链接；群组任意成员都可以生成 */
  createGroupInvite(groupId: string): Promise<InviteLink | null> {
    return this.guard(async () => this.api().createInvite({ kind: 'group', groupId }))
  }

  /** 接受邀请码并返回落地结果，由调用方决定是否打开会话 */
  acceptInvite(code: string): Promise<InviteAccepted | null> {
    return this.guard(async () => {
      const accepted = await this.api().acceptInvite(code.trim())
      this.receiveGroup(accepted.group)
      if (accepted.kind === 'contact') await this.reloadContacts()
      return accepted
    })
  }

  /** 启动时若地址栏带 gam_invite，账号就绪后接受一次并从地址栏去掉 */
  private async takePendingInvite(): Promise<void> {
    const url = new URL(window.location.href)
    const code = url.searchParams.get(INVITE_PARAM) ?? localStorage.getItem(PENDING_INVITE_KEY)
    if (!code) return
    localStorage.setItem(PENDING_INVITE_KEY, code.trim())
    if (url.searchParams.has(INVITE_PARAM)) {
      url.searchParams.delete(INVITE_PARAM)
      history.replaceState(null, '', url.toString())
    }
    const accepted = await this.acceptInvite(code)
    if (accepted) {
      localStorage.removeItem(PENDING_INVITE_KEY)
      this.update({ activeGroupId: accepted.group.id, view: 'chats', groupInfoOpen: false })
    }
  }

  private async reloadContacts(): Promise<void> {
    const [contacts, groups] = await Promise.all([this.api().contacts(), this.api().groups()])
    this.update({ contacts, groups })
  }

  /** 创建群组并打开它 */
  createGroup(topic: string): Promise<boolean> {
    return this.run(async () => {
      const group = await this.api().createGroup(topic)
      this.receiveGroup(group)
      this.update({ activeGroupId: group.id, groupInfoOpen: false, view: 'chats' })
    })
  }

  toggleGroupInfo(open: boolean): void {
    this.update({ groupInfoOpen: open })
  }

  /** 管理者把联系人加入群组；成员变化由推送帧带到各端 */
  addMember(groupId: string, memberId: string): Promise<boolean> {
    return this.run(async () => this.receiveGroup(await this.api().addMember(groupId, memberId)))
  }

  /** 移除他人或退出自己 */
  removeMember(groupId: string, memberId: string): Promise<boolean> {
    return this.run(async () => {
      await this.api().removeMember(groupId, memberId)
      if (memberId === this.state.account?.member.id) this.dropGroup(groupId)
    })
  }

  renameTopic(groupId: string, topic: string): Promise<boolean> {
    return this.run(async () => this.receiveGroup(await this.api().updateGroup(groupId, { topic })))
  }

  transferOwner(groupId: string, ownerId: string): Promise<boolean> {
    return this.run(async () =>
      this.receiveGroup(await this.api().updateGroup(groupId, { ownerId })),
    )
  }

  loadOlder(groupId: string): Promise<boolean> {
    return this.run(async () => {
      const loaded = this.state.messages[groupId] ?? []
      const before = loaded[0]?.seq
      if (before === undefined) return
      const older = await this.api().messages(groupId, { before, limit: PAGE_SIZE })
      this.update((s) => ({
        messages: { ...s.messages, [groupId]: mergeMessages(older, s.messages[groupId] ?? []) },
        hasOlder: { ...s.hasOlder, [groupId]: older.length === PAGE_SIZE },
      }))
    })
  }

  sendText(groupId: string, text: string, mentions: string[]): Promise<boolean> {
    return this.run(async () => {
      const replyToId = this.state.replyDraft[groupId]?.id
      const message = await this.api().sendMessage(groupId, { type: 'text', text, mentions }, replyToId)
      this.clearReply(groupId)
      this.receiveMessage(message)
    })
  }

  /** 设置或清除正在引用的消息 */
  setReply(groupId: string, message: MessagePreview | null): void {
    this.update((s) => ({ replyDraft: { ...s.replyDraft, [groupId]: message } }))
  }

  clearReply(groupId: string): void {
    this.setReply(groupId, null)
  }

  /** 添加或撤销自己的 Reaction：已添加时撤销，否则添加 */
  toggleReaction(groupId: string, message: Message, emoji: string): Promise<boolean> {
    return this.run(async () => {
      const api = this.api()
      const mine = this.state.account?.member.id ?? ''
      const reacted = message.reactions.some((r) => r.emoji === emoji && r.memberIds.includes(mine))
      const reactions = reacted
        ? await api.removeReaction(groupId, message.id, emoji)
        : await api.addReaction(groupId, message.id, emoji)
      this.applyReactions(groupId, message.id, reactions)
    })
  }

  // ---- 联系人 ----

  sendContactRequest(memberId: string): Promise<boolean> {
    return this.run(async () => {
      const request = await this.api().sendContactRequest(memberId.trim())
      this.receiveRequest(request)
    })
  }

  respondContactRequest(requestId: string, accept: boolean): Promise<boolean> {
    return this.run(async () => {
      const request = await this.api().respondContactRequest(requestId, accept)
      this.receiveRequest(request)
    })
  }

  // ---- 内部 ----

  private api() {
    return createApi(this.state.serverUrl, this.state.account?.token)
  }

  private connect(): void {
    const { serverUrl, account } = this.state
    if (!account) return
    this.connection?.stop()
    this.connection = new PushConnection(serverUrl, account.token, {
      onStatus: (connection) => this.update({ connection }),
      onFrame: (frame) => this.handleFrame(frame),
      onRejected: () => {
        this.discardAccount(this.state.serverUrl)
        void this.createAccount()
      },
    })
    this.connection.start()
  }

  private handleFrame(frame: ServerFrame): void {
    switch (frame.type) {
      case 'ready':
        this.applyMe(frame.payload)
        void this.run(() => this.refresh())
        break
      case 'me.updated':
        this.applyMe(frame.payload)
        break
      case 'member.updated':
        this.receiveMember(frame.payload)
        break
      case 'group.read': {
        const { groupId, lastReadSeq } = frame.payload
        this.update((s) => ({
          groups: s.groups.map((p) =>
            p.id === groupId ? { ...p, lastReadSeq: Math.max(p.lastReadSeq, lastReadSeq) } : p,
          ),
        }))
        break
      }
      case 'message.created':
        this.receiveMessage(frame.payload)
        break
      case 'contactRequest.updated':
        this.receiveRequest(frame.payload)
        break
      case 'group.updated':
        this.receiveGroup(frame.payload)
        break
      case 'group.removed':
        this.dropGroup(frame.payload.groupId)
        break
      case 'contact.added':
        void this.run(() => this.reloadContacts())
        break
      case 'message.reactions.updated': {
        const { groupId, messageId, reactions } = frame.payload
        this.applyReactions(groupId, messageId, reactions)
        break
      }
    }
  }

  /** 连接建立后重新拉取全部列表，并补齐当前会话断线期间的消息 */
  private async refresh(): Promise<void> {
    const api = this.api()
    const [contacts, requests, groups] = await Promise.all([
      api.contacts(),
      api.contactRequests(),
      api.groups(),
    ])
    this.update({ contacts, requests, groups })
    const active = this.state.activeGroupId
    if (active) {
      await this.catchUp(active)
      await this.markRead(active)
    }
  }

  private async loadLatest(groupId: string): Promise<void> {
    const latest = await this.api().messages(groupId, { limit: PAGE_SIZE })
    this.update((s) => ({
      messages: { ...s.messages, [groupId]: latest },
      hasOlder: { ...s.hasOlder, [groupId]: latest.length === PAGE_SIZE },
    }))
  }

  private async catchUp(groupId: string): Promise<void> {
    const loaded = this.state.messages[groupId]
    if (!loaded?.length) return this.loadLatest(groupId)
    let after = loaded[loaded.length - 1].seq
    for (;;) {
      const newer = await this.api().messages(groupId, { after, limit: PAGE_SIZE })
      if (newer.length === 0) return
      this.update((s) => ({
        messages: { ...s.messages, [groupId]: mergeMessages(s.messages[groupId] ?? [], newer) },
      }))
      if (newer.length < PAGE_SIZE) return
      after = newer[newer.length - 1].seq
    }
  }

  private receiveMessage(message: Message): void {
    const group = this.state.groups.find((p) => p.id === message.groupId)
    if (!group) {
      void this.run(async () => this.update({ groups: await this.api().groups() }))
      return
    }
    const mine = message.senderId === this.state.account?.member.id
    const updated: Group = {
      ...group,
      lastSeq: Math.max(group.lastSeq, message.seq),
      lastReadSeq: mine ? Math.max(group.lastReadSeq, message.seq) : group.lastReadSeq,
      lastMessage:
        group.lastMessage && group.lastMessage.seq > message.seq ? group.lastMessage : message,
    }
    this.update((s) => ({
      groups: [updated, ...s.groups.filter((p) => p.id !== group.id)],
      messages: s.messages[group.id]
        ? { ...s.messages, [group.id]: mergeMessages(s.messages[group.id], [message]) }
        : s.messages,
    }))
    if (!mine && message.groupId === this.state.activeGroupId) {
      void this.run(() => this.markRead(message.groupId))
    }
  }

  private async createAccount(): Promise<void> {
    if (this.creatingAccount || this.state.account) return
    this.creatingAccount = true
    await this.run(async () => {
      const account = await createApi(this.state.serverUrl).register()
      this.update({ account, error: null })
      this.save()
      this.connectAndJoin()
    })
    this.creatingAccount = false
  }

  /** 断开连接并清空本地账号与数据 */
  private discardAccount(serverUrl: string): void {
    this.stop()
    this.update({ serverUrl, account: null, view: 'chats', ...emptyData() })
    this.save()
  }

  private applyMe(me: Me): void {
    const account = this.state.account
    if (!account) return
    this.update({ account: { ...account, member: me.member }, identities: me.identities })
    this.save()
  }

  /** bound 只更新个人信息；switched 换用新 token、清空数据并重连 */
  private applyAuthResult(result: AuthResult): void {
    if (result.outcome === 'bound' || !result.token) {
      this.applyMe(result.me)
      return
    }
    this.stop()
    this.update({
      account: { member: result.me.member, token: result.token },
      view: 'chats',
      ...emptyData(),
      identities: result.me.identities,
    })
    this.save()
    this.connectAndJoin()
  }

  private pollGithub(id: string): void {
    this.githubTimer = setTimeout(async () => {
      const ok = await this.run(async () => {
        const status = await this.api().pollGithub(id)
        // completed 结果只返回一次，且 switched 时服务端已吊销旧 token，即使用户已取消也要应用
        if (status.status === 'completed' && status.result) {
          this.update({ githubAuth: null })
          this.applyAuthResult(status.result)
          return
        }
        if (this.state.githubAuth?.id !== id) return
        if (status.status === 'pending') return this.pollGithub(id)
        this.update({ githubAuth: null })
        throw new Error(status.reason ?? 'GitHub')
      })
      if (!ok) this.update({ githubAuth: null })
    }, GITHUB_POLL_MS)
  }

  private applyReactions(groupId: string, messageId: string, reactions: Reaction[]): void {
    this.update((s) => ({
      messages: s.messages[groupId]
        ? {
            ...s.messages,
            [groupId]: s.messages[groupId].map((m) => (m.id === messageId ? { ...m, reactions } : m)),
          }
        : s.messages,
    }))
  }

  /** 新增或更新会话：沿用本地已读位置；已打开且尚未加载消息的会话立即拉取 */
  private receiveGroup(frame: GroupFrame): void {
    const existing = this.state.groups.find((p) => p.id === frame.id)
    const group: Group = { ...frame, lastReadSeq: existing?.lastReadSeq ?? 0 }
    this.update((s) => ({
      groups: existing
        ? s.groups.map((p) => (p.id === group.id ? group : p))
        : [group, ...s.groups],
    }))
    if (group.id === this.state.activeGroupId && !this.state.messages[group.id]) {
      void this.run(() => this.loadLatest(group.id))
    }
  }

  private dropGroup(groupId: string): void {
    this.update((s) => {
      const messages = { ...s.messages }
      const hasOlder = { ...s.hasOlder }
      delete messages[groupId]
      delete hasOlder[groupId]
      return {
        groups: s.groups.filter((p) => p.id !== groupId),
        messages,
        hasOlder,
        activeGroupId: s.activeGroupId === groupId ? null : s.activeGroupId,
        groupInfoOpen: s.activeGroupId === groupId ? false : s.groupInfoOpen,
      }
    })
  }

  private receiveMember(member: Member): void {
    const replace = (m: Member) => (m.id === member.id ? member : m)
    this.update((s) => ({
      contacts: s.contacts.map(replace),
      requests: s.requests.map((r) => ({ ...r, from: replace(r.from), to: replace(r.to) })),
      groups: s.groups.map((p) => ({ ...p, members: p.members.map(replace) })),
    }))
  }

  private receiveRequest(request: ContactRequest): void {
    this.update((s) => ({
      requests:
        request.status === 'pending'
          ? [request, ...s.requests.filter((r) => r.id !== request.id)]
          : s.requests.filter((r) => r.id !== request.id),
    }))
    if (request.status === 'accepted') {
      void this.run(async () => {
        const api = this.api()
        const [contacts, groups] = await Promise.all([api.contacts(), api.groups()])
        this.update({ contacts, groups })
      })
    }
  }

  private async markRead(groupId: string): Promise<void> {
    if (!this.pageVisible || document.visibilityState !== 'visible') return
    const group = this.state.groups.find((p) => p.id === groupId)
    if (!group || group.lastReadSeq >= group.lastSeq) return
    const seq = group.lastSeq
    this.update((s) => ({
      groups: s.groups.map((p) => (p.id === groupId ? { ...p, lastReadSeq: seq } : p)),
    }))
    await this.api().markRead(groupId, seq)
  }

  /** 执行一个返回值的操作，失败时把错误说明写入 state.error 并返回 null */
  private async guard<T>(action: () => Promise<T>): Promise<T | null> {
    try {
      return await action()
    } catch (error) {
      this.update({ error: error instanceof Error ? error.message : String(error) })
      return null
    }
  }

  /** 执行一个操作，失败时把错误说明写入 state.error；返回是否成功 */
  private async run(action: () => Promise<void>): Promise<boolean> {
    try {
      await action()
      return true
    } catch (error) {
      this.update({ error: error instanceof Error ? error.message : String(error) })
      return false
    }
  }

  private update(patch: Partial<GamState> | ((state: GamState) => Partial<GamState>)): void {
    const next = typeof patch === 'function' ? patch(this.state) : patch
    this.state = { ...this.state, ...next }
    for (const listener of this.listeners) listener()
  }

  private save(): void {
    const saved: Saved = { serverUrl: this.state.serverUrl, account: this.state.account }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved))
  }
}

/** 按 seq 合并两段消息并按 id 去重 */
function mergeMessages(a: Message[], b: Message[]): Message[] {
  const byId = new Map<string, Message>()
  for (const message of [...a, ...b]) byId.set(message.id, message)
  return [...byId.values()].sort((x, y) => x.seq - y.seq)
}

export function useGam<T>(store: GamStore, selector: (state: GamState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getSnapshot()))
}
