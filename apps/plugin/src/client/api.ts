// 中心服务端 HTTP 接口：除创建账号外都附带 Bearer token；失败时抛出 ApiError，message 为服务端返回的说明。

import type {
  AuthResult,
  ContactRequest,
  GithubAuth,
  GithubAuthStatus,
  Invite,
  InviteAccepted,
  InviteLink,
  Me,
  Group,
  GroupFrame,
  Member,
  Message,
  MessageContent,
  Reaction,
  RegisterResult,
} from '../protocol.ts'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export type Api = ReturnType<typeof createApi>

export function createApi(serverUrl: string, token?: string) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {}
    if (token) headers.authorization = `Bearer ${token}`
    if (body !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(new URL(path, serverUrl), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => null)
      const detail = typeof data?.detail === 'string' ? data.detail : `HTTP ${res.status}`
      throw new ApiError(res.status, detail)
    }
    return res.status === 204 ? (undefined as T) : res.json()
  }

  return {
    register: () => request<RegisterResult>('POST', '/api/accounts'),
    rename: (displayName: string) => request<Me>('PATCH', '/api/me', { displayName }),
    signOut: () => request<void>('DELETE', '/api/session'),
    bindIdentity: (provider: 'phone' | 'email', value: string) =>
      request<AuthResult>('POST', '/api/auth/identities', { provider, value }),
    startGithub: () => request<GithubAuth>('POST', '/api/auth/github'),
    pollGithub: (id: string) => request<GithubAuthStatus>('GET', `/api/auth/github/${id}`),
    contacts: () => request<Member[]>('GET', '/api/contacts'),
    contactRequests: () => request<ContactRequest[]>('GET', '/api/contact-requests'),
    sendContactRequest: (toMemberId: string) =>
      request<ContactRequest>('POST', '/api/contact-requests', { toMemberId }),
    respondContactRequest: (id: string, accept: boolean) =>
      request<ContactRequest>('POST', `/api/contact-requests/${id}/${accept ? 'accept' : 'reject'}`),
    groups: () => request<Group[]>('GET', '/api/groups'),
    createGroup: (topic: string) => request<GroupFrame>('POST', '/api/groups', { topic }),
    updateGroup: (groupId: string, patch: { topic?: string; ownerId?: string }) =>
      request<GroupFrame>('PATCH', `/api/groups/${groupId}`, patch),
    addMember: (groupId: string, memberId: string) =>
      request<GroupFrame>('POST', `/api/groups/${groupId}/members`, { memberId }),
    removeMember: (groupId: string, memberId: string) =>
      request<void>('DELETE', `/api/groups/${groupId}/members/${memberId}`),
    messages: (groupId: string, query: { after?: number; before?: number; limit: number }) => {
      const params = new URLSearchParams({ limit: String(query.limit) })
      if (query.after !== undefined) params.set('after', String(query.after))
      if (query.before !== undefined) params.set('before', String(query.before))
      return request<Message[]>('GET', `/api/groups/${groupId}/messages?${params}`)
    },
    sendMessage: (groupId: string, content: MessageContent, replyToId?: string) =>
      request<Message>('POST', `/api/groups/${groupId}/messages`, { content, replyToId }),
    addReaction: (groupId: string, messageId: string, emoji: string) =>
      request<Reaction[]>('PUT', `/api/groups/${groupId}/messages/${messageId}/reactions`, {
        emoji,
      }),
    removeReaction: (groupId: string, messageId: string, emoji: string) =>
      request<Reaction[]>(
        'DELETE',
        `/api/groups/${groupId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`,
      ),
    markRead: (groupId: string, seq: number) =>
      request<{ lastReadSeq: number }>('POST', `/api/groups/${groupId}/read`, { seq }),
    createInvite: (body: { kind: 'contact' | 'group'; groupId?: string; maxUses?: number }) =>
      request<InviteLink>('POST', '/api/invites', body),
    getInvite: (code: string) => request<Invite>('GET', `/api/invites/${encodeURIComponent(code)}`),
    acceptInvite: (code: string) =>
      request<InviteAccepted>('POST', `/api/invites/${encodeURIComponent(code)}/accept`),
    member: (memberId: string) => request<Member>('GET', `/api/members/${memberId}`),
  }
}
