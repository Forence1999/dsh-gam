// 浏览器端状态与操作：账号保存在 localStorage，联系人、申请、项目、消息只保存在内存，以服务端为准。
// 本地没有账号时自动创建；绑定登录身份时若该身份已属于其他账号，本设备切换到那个账号。
// 界面通过 useGam(store, selector) 订阅状态；所有服务端请求都经由本模块发出。

import { useSyncExternalStore } from 'react'
import type {
  AuthResult,
  ContactRequest,
  GithubAuth,
  Identity,
  Me,
  Member,
  Message,
  Project,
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
  projects: Project[]
  /** projectId → 已加载的消息，按 seq 升序；未加载的项目没有键 */
  messages: Record<string, Message[]>
  /** projectId → 是否还有更早的消息 */
  hasOlder: Record<string, boolean>
  activeProjectId: string | null
  error: string | null
}

const STORAGE_KEY = 'dsh-gam:session'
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
  'identities' | 'githubAuth' | 'contacts' | 'requests' | 'projects' | 'messages' | 'hasOlder' | 'activeProjectId'
>

function emptyData(): AccountData {
  return {
    identities: null,
    githubAuth: null,
    contacts: [],
    requests: [],
    projects: [],
    messages: {},
    hasOlder: {},
    activeProjectId: null,
  }
}

export function unreadOf(project: Project): number {
  return Math.max(0, project.lastSeq - project.lastReadSeq)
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
    this.state = { ...saved, connection: 'offline', view: 'chats', error: null, ...emptyData() }
  }

  getSnapshot = (): GamState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** 有账号时建立连接，没有账号时自动创建 */
  start(): void {
    if (this.state.account) this.connect()
    else void this.createAccount()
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
    const active = this.state.activeProjectId
    if (visible && active) void this.run(() => this.markRead(active))
  }

  // ---- 会话与消息 ----

  openProject(projectId: string): Promise<boolean> {
    this.update({ activeProjectId: projectId, view: 'chats' })
    return this.run(async () => {
      if (!this.state.messages[projectId]) await this.loadLatest(projectId)
      await this.markRead(projectId)
    })
  }

  /** 打开与某个联系人的一对一项目 */
  openDirect(memberId: string): Promise<boolean> {
    const project = this.state.projects.find(
      (p) => p.kind === 'direct' && p.members.some((m) => m.id === memberId),
    )
    return project ? this.openProject(project.id) : Promise.resolve(false)
  }

  loadOlder(projectId: string): Promise<boolean> {
    return this.run(async () => {
      const loaded = this.state.messages[projectId] ?? []
      const before = loaded[0]?.seq
      if (before === undefined) return
      const older = await this.api().messages(projectId, { before, limit: PAGE_SIZE })
      this.update((s) => ({
        messages: { ...s.messages, [projectId]: mergeMessages(older, s.messages[projectId] ?? []) },
        hasOlder: { ...s.hasOlder, [projectId]: older.length === PAGE_SIZE },
      }))
    })
  }

  sendText(projectId: string, text: string): Promise<boolean> {
    return this.run(async () => {
      const message = await this.api().sendMessage(projectId, { type: 'text', text })
      this.receiveMessage(message)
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
      case 'project.read': {
        const { projectId, lastReadSeq } = frame.payload
        this.update((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, lastReadSeq: Math.max(p.lastReadSeq, lastReadSeq) } : p,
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
    }
  }

  /** 连接建立后重新拉取全部列表，并补齐当前会话断线期间的消息 */
  private async refresh(): Promise<void> {
    const api = this.api()
    const [contacts, requests, projects] = await Promise.all([
      api.contacts(),
      api.contactRequests(),
      api.projects(),
    ])
    this.update({ contacts, requests, projects })
    const active = this.state.activeProjectId
    if (active) {
      await this.catchUp(active)
      await this.markRead(active)
    }
  }

  private async loadLatest(projectId: string): Promise<void> {
    const latest = await this.api().messages(projectId, { limit: PAGE_SIZE })
    this.update((s) => ({
      messages: { ...s.messages, [projectId]: latest },
      hasOlder: { ...s.hasOlder, [projectId]: latest.length === PAGE_SIZE },
    }))
  }

  private async catchUp(projectId: string): Promise<void> {
    const loaded = this.state.messages[projectId]
    if (!loaded?.length) return this.loadLatest(projectId)
    let after = loaded[loaded.length - 1].seq
    for (;;) {
      const newer = await this.api().messages(projectId, { after, limit: PAGE_SIZE })
      if (newer.length === 0) return
      this.update((s) => ({
        messages: { ...s.messages, [projectId]: mergeMessages(s.messages[projectId] ?? [], newer) },
      }))
      if (newer.length < PAGE_SIZE) return
      after = newer[newer.length - 1].seq
    }
  }

  private receiveMessage(message: Message): void {
    const project = this.state.projects.find((p) => p.id === message.projectId)
    if (!project) {
      void this.run(async () => this.update({ projects: await this.api().projects() }))
      return
    }
    const mine = message.senderId === this.state.account?.member.id
    const updated: Project = {
      ...project,
      lastSeq: Math.max(project.lastSeq, message.seq),
      lastReadSeq: mine ? Math.max(project.lastReadSeq, message.seq) : project.lastReadSeq,
      lastMessage:
        project.lastMessage && project.lastMessage.seq > message.seq ? project.lastMessage : message,
    }
    this.update((s) => ({
      projects: [updated, ...s.projects.filter((p) => p.id !== project.id)],
      messages: s.messages[project.id]
        ? { ...s.messages, [project.id]: mergeMessages(s.messages[project.id], [message]) }
        : s.messages,
    }))
    if (!mine && message.projectId === this.state.activeProjectId) {
      void this.run(() => this.markRead(message.projectId))
    }
  }

  private async createAccount(): Promise<void> {
    if (this.creatingAccount || this.state.account) return
    this.creatingAccount = true
    await this.run(async () => {
      const account = await createApi(this.state.serverUrl).register()
      this.update({ account, error: null })
      this.save()
      this.connect()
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
    this.connect()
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

  private receiveMember(member: Member): void {
    const replace = (m: Member) => (m.id === member.id ? member : m)
    this.update((s) => ({
      contacts: s.contacts.map(replace),
      requests: s.requests.map((r) => ({ ...r, from: replace(r.from), to: replace(r.to) })),
      projects: s.projects.map((p) => ({ ...p, members: p.members.map(replace) })),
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
        const [contacts, projects] = await Promise.all([api.contacts(), api.projects()])
        this.update({ contacts, projects })
      })
    }
  }

  private async markRead(projectId: string): Promise<void> {
    if (!this.pageVisible || document.visibilityState !== 'visible') return
    const project = this.state.projects.find((p) => p.id === projectId)
    if (!project || project.lastReadSeq >= project.lastSeq) return
    const seq = project.lastSeq
    this.update((s) => ({
      projects: s.projects.map((p) => (p.id === projectId ? { ...p, lastReadSeq: seq } : p)),
    }))
    await this.api().markRead(projectId, seq)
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
