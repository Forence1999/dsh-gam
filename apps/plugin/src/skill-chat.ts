// Skill 成员 PoC（方案 A）：以 Skill 正文为 system、对话历史为 messages，用 DSH 默认模型直接生成该成员的回复。
// 接口：POST /gam/skill-chat  { skill, cwd?, route?, messages: [{ role: 'user' | 'assistant', text }] } → { reply, skill, model }

import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { AssistantMessage, RequestMessage } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-skill'

export interface SkillChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface SkillChatRequest {
  skill: string
  cwd?: string
  /** 指定模型路由；省略时使用 DSH 默认模型。 */
  route?: { provider: string; model: string }
  messages: SkillChatTurn[]
}

export interface SkillChatReply {
  reply: string
  skill: string
  model: string
}

const MAX_BODY = 1_000_000
const TIMEOUT_MS = 120_000

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** 读取并校验请求体。 */
async function readRequest(req: IncomingMessage): Promise<SkillChatRequest> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY) throw new HttpError(413, 'request body too large')
    chunks.push(chunk)
  }
  let body: Partial<SkillChatRequest>
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'request body is not valid JSON')
  }
  const messages = Array.isArray(body.messages) ? body.messages : []
  const valid = messages.every(m => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string')
  if (typeof body.skill !== 'string' || !body.skill || !valid || messages.at(-1)?.role !== 'user') {
    throw new HttpError(400, 'expected { skill, messages } with the last message from the user')
  }
  const route = typeof body.route?.provider === 'string' && typeof body.route.model === 'string' ? body.route : undefined
  return { skill: body.skill, cwd: typeof body.cwd === 'string' ? body.cwd : undefined, route, messages }
}

/** 把一次调用的对话历史转换为模型请求消息；assistant 轮次标记为当前模型的产出。 */
function toRequestMessages(turns: SkillChatTurn[], provider: string, model: string): RequestMessage[] {
  return turns.map((turn): RequestMessage => {
    const content = [{ type: 'text' as const, text: turn.text }]
    if (turn.role === 'user') return { role: 'user', content }
    return { id: randomUUID(), role: 'assistant', content, source: { kind: 'model', provider, model } } as unknown as AssistantMessage
  })
}

/** 读取 Skill 正文，调用 DSH 默认模型生成 Skill 成员的回复。 */
export async function runSkillChat(ctx: Context, request: SkillChatRequest, signal: AbortSignal): Promise<SkillChatReply> {
  // Web 组合中 Skill 发现由 Agent preset 挂载，按默认 preset 的作用域读取
  await using scope = await ctx.agentPresets.acquireScope()
  const skill = await ctx.skills.get(request.skill, { cwd: request.cwd, scope: scope.key, signal })
  if (!skill) throw new HttpError(404, `skill "${request.skill}" not found`)
  const { provider, model } = request.route ?? ctx.agentDefaultModel.currentSelection()
  const call = await ctx.llm.prepareCall({ provider, model }, signal)
  let reply = ''
  for await (const chunk of call.stream({
    ...call.config,
    system: skill.content,
    messages: toRequestMessages(request.messages, provider, model),
    signal,
  })) {
    if (chunk.type === 'text-delta') reply += chunk.text
    else if (chunk.type === 'finish' && (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')) {
      throw new HttpError(502, chunk.reason.failure.message)
    }
  }
  return { reply, skill: skill.name, model }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

/**
 * 插件路由需要自行鉴权：复用 DSH connection 服务对 Host / Origin 与登录凭证的检查。
 * 返回拒绝时的状态码；可以继续时返回 undefined。拿不到鉴权能力时一律拒绝。
 */
function requestRejection(ctx: Context, req: IncomingMessage): number | undefined {
  const connection = ctx.get('connection' as never) as { requestRejection?: (r: { headers: IncomingMessage['headers'] }) => number | undefined } | undefined
  if (typeof connection?.requestRejection !== 'function') return 403
  return connection.requestRejection({ headers: req.headers })
}

/** POST /gam/skill-chat 的请求处理。 */
export function skillChatHandler(ctx: Context) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const rejection = requestRejection(ctx, req)
      if (rejection) throw new HttpError(rejection, 'unauthorized')
      if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
      const request = await readRequest(req)
      sendJson(res, 200, await runSkillChat(ctx, request, AbortSignal.timeout(TIMEOUT_MS)))
    } catch (error) {
      if (res.headersSent) return void res.end()
      const status = error instanceof HttpError ? error.status : 500
      sendJson(res, status, { error: error instanceof Error ? error.message : String(error) })
    }
  }
}
