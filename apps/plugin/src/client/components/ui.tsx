import type { Member, Message } from '../../protocol.ts'
import type { GamStore } from '../store.ts'
import styles from './page.module.css'

export type Translate = (key: never, params?: Record<string, string | number>) => string

export type Props = {
  t: Translate
  store: GamStore
}

// 头像底色：按成员 ID 取固定颜色，同一成员在各处颜色一致
const AVATAR_COLORS = ['#4176e6', '#2fa36c', '#8a5fe0', '#d39a2c', '#d1603d', '#2b9bb3']

function colorOf(id: string): string {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

/** 成员头像：昵称首字 + 按 ID 分配的颜色 */
export function Avatar({ member, size = 32 }: { member: Pick<Member, 'id' | 'displayName'>; size?: number }) {
  const color = colorOf(member.id)
  return (
    <span
      className={styles.avatar}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        color,
        background: `color-mix(in srgb, ${color} 16%, var(--dsw-alias-bg-base))`,
      }}
      aria-hidden
    >
      {[...member.displayName.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  )
}

function isToday(date: Date): boolean {
  return date.toDateString() === new Date().toDateString()
}

/** 会话列表中的时间：今天显示时:分，更早显示月/日 */
export function shortTime(iso: string): string {
  const date = new Date(iso)
  return isToday(date)
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'numeric', day: 'numeric' })
}

/** 聊天窗口中的时间分隔线：今天只显示时:分，更早加上日期 */
export function dividerTime(iso: string): string {
  const date = new Date(iso)
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return isToday(date) ? time : `${date.toLocaleDateString([], { month: 'numeric', day: 'numeric' })} ${time}`
}

/** 两条消息间隔超过 5 分钟时显示时间分隔线 */
export function needsDivider(prev: Message | undefined, message: Message): boolean {
  return !prev || Date.parse(message.createdAt) - Date.parse(prev.createdAt) > 5 * 60_000
}
