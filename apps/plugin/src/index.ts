// 宿主端入口。人与人 IM 的功能全部在浏览器端（src/client）；宿主端提供 Skill 成员的执行接口。
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { skillChatHandler } from './skill-chat.ts'

export const inject = ['webServer', 'llm', 'skills', 'agentDefaultModel', 'agentPresets']

export function apply(ctx: Context) {
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: '/gam/skill-chat', handler: skillChatHandler(ctx) }), 'dsh-gam: /gam/skill-chat')
}
