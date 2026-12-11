// 中心服务端 HTTP 接口：除创建账号外都附带 Bearer token；失败时抛出 ApiError，message 为服务端返回的说明。

import type {
  AuthResult,
  ContactRequest,
  GithubAuth,
  GithubAuthStatus,
  Me,
  Member,
  Message,
  MessageContent,
  Project,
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
    projects: () => request<Project[]>('GET', '/api/projects'),
    messages: (projectId: string, query: { after?: number; before?: number; limit: number }) => {
      const params = new URLSearchParams({ limit: String(query.limit) })
      if (query.after !== undefined) params.set('after', String(query.after))
      if (query.before !== undefined) params.set('before', String(query.before))
      return request<Message[]>('GET', `/api/projects/${projectId}/messages?${params}`)
    },
    sendMessage: (projectId: string, content: MessageContent) =>
      request<Message>('POST', `/api/projects/${projectId}/messages`, { content }),
    markRead: (projectId: string, seq: number) =>
      request<{ lastReadSeq: number }>('POST', `/api/projects/${projectId}/read`, { seq }),
  }
}
