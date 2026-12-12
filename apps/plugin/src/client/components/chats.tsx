import { Fragment, useEffect, useRef, useState } from 'react'
import {
  Button,
  IconCloseOutlineRegular,
  IconNewChatOutlineRegular,
  IconSendOutlineRegular,
  IconUsersOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { Member, Message, MessageContent, MessagePreview, Group } from '../../protocol.ts'
import { unreadOf, useGam } from '../store.ts'
import styles from './page.module.css'
import { CreateGroup, GroupInfo } from './group.tsx'
import { Avatar, dividerTime, eventText, needsDivider, previewText, type Props, shortTime } from './ui.tsx'

/** 气泡悬停时可选的表情，与消息上的 Reaction 一一对应 */
const REACTION_EMOJIS = ['👍', '❤️', '🎉', '😄', '👀']

export function Chats({ t, store }: Props) {
  const groups = useGam(store, (s) => s.groups)
  const activeGroupId = useGam(store, (s) => s.activeGroupId)
  const groupInfoOpen = useGam(store, (s) => s.groupInfoOpen)
  const myId = useGam(store, (s) => s.account?.member.id ?? '')
  const group = groups.find((p) => p.id === activeGroupId)
  return (
    <>
      <div className={styles.list}>
        <div className={styles.listHeader}>
          <span className={styles.grow}>{t('nav.chats')}</span>
          <CreateGroup t={t} store={store} />
        </div>
        {groups.length === 0 ? (
          <p className={styles.listEmpty}>{t('chats.empty')}</p>
        ) : null}
        {groups.map((p) => {
          const unread = unreadOf(p)
          const nameOf = (id: string) => p.members.find((m) => m.id === id)?.displayName ?? id
          return (
            <button
              key={p.id}
              type="button"
              className={`${styles.row} ${p.id === activeGroupId ? styles.rowActive : ''}`}
              onClick={() => void store.openGroup(p.id)}
            >
              <Avatar member={groupPeer(p, myId)} size={36} group={p.kind === 'multi'} />
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>
                  <span className={styles.rowTitleText}>{groupTitle(p, myId)}</span>
                  {p.lastMessage ? <span className={styles.rowTime}>{shortTime(p.lastMessage.createdAt)}</span> : null}
                </div>
                <div className={styles.rowTitle}>
                  <span className={styles.rowPreview}>{previewText(t, p.lastMessage, nameOf)}</span>
                  {unread > 0 ? <span className={styles.badge}>{unread > 99 ? '99+' : unread}</span> : null}
                </div>
              </div>
            </button>
          )
        })}
      </div>
      {group ? (
        <>
          <ChatView t={t} store={store} group={group} myId={myId} infoOpen={groupInfoOpen} />
          {group.kind === 'multi' && groupInfoOpen ? (
            <GroupInfo t={t} store={store} group={group} />
          ) : null}
        </>
      ) : (
        <div className={styles.empty}>
          <IconNewChatOutlineRegular size={28} />
          <span>{t('chat.select')}</span>
        </div>
      )}
    </>
  )
}

function ChatView({
  t,
  store,
  group,
  myId,
  infoOpen,
}: Props & { group: Group; myId: string; infoOpen: boolean }) {
  const messages = useGam(store, (s) => s.messages[group.id])
  const hasOlder = useGam(store, (s) => s.hasOlder[group.id])
  const reply = useGam(store, (s) => s.replyDraft[group.id] ?? null)
  const [draft, setDraft] = useState('')
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const members = new Map(group.members.map((m) => [m.id, m]))
  const nameOf = (id: string | null) => (id ? (members.get(id)?.displayName ?? id) : '')
  const peers = group.members.filter((m) => m.id !== myId)
  const mentionCandidates =
    mentionQuery === null
      ? []
      : peers.filter((m) => m.displayName.toLowerCase().includes(mentionQuery.toLowerCase()))

  useEffect(() => {
    bottom.current?.scrollIntoView()
  }, [messages?.length])

  // 输入框随内容增高，超过 CSS 中的 max-height 后滚动
  useEffect(() => {
    const el = input.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])

  /** 输入框里的 @昵称 对应的成员 ID；群组才发送 @ */
  const mentionedIds = (text: string): string[] =>
    group.kind === 'multi' ? peers.filter((m) => text.includes(`@${m.displayName}`)).map((m) => m.id) : []

  const send = () => {
    const text = draft.trim()
    if (!text) return
    setDraft('')
    setMentionQuery(null)
    void store.sendText(group.id, text, mentionedIds(text))
  }

  const pickMention = (member: Member) => {
    if (mentionQuery === null) return
    const cut = draft.length - mentionQuery.length - 1
    setDraft(`${draft.slice(0, cut)}@${member.displayName} ${draft.slice(draft.length)}`)
    setMentionQuery(null)
    input.current?.focus()
  }

  const jumpTo = (messageId: string) => {
    const element = document.getElementById(`gam-msg-${messageId}`)
    if (!element) return
    element.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setHighlighted(messageId)
    setTimeout(() => setHighlighted(null), 1200)
  }

  const list = messages ?? []
  const placeholder =
    group.kind === 'multi'
      ? t('chat.placeholderGroup', { name: group.topic ?? '' })
      : t('chat.placeholder', { name: groupPeer(group, myId).displayName })
  return (
    <div className={styles.chat}>
      <div className={styles.chatHeader}>
        <Avatar member={groupPeer(group, myId)} size={28} group={group.kind === 'multi'} />
        <span className={styles.chatTitle}>{groupTitle(group, myId)}</span>
        {group.kind === 'multi' ? (
          <>
            <span className={styles.muted}>{t('groups.memberCount', { count: group.members.length })}</span>
            <span className={styles.grow} />
            <Button
              variant={infoOpen ? 'toolbar' : 'ghost'}
              size="sm"
              icon={<IconUsersOutlineRegular size={16} />}
              onClick={() => store.toggleGroupInfo(!infoOpen)}
            >
              {t('groups.info')}
            </Button>
          </>
        ) : null}
      </div>
      <div className={styles.messages}>
        {hasOlder ? (
          <div className={styles.loadOlder}>
            <Button variant="ghost" size="sm" onClick={() => void store.loadOlder(group.id)}>
              {t('chat.loadOlder')}
            </Button>
          </div>
        ) : null}
        {list.map((m, i) => {
          const prev = list[i - 1]
          const divider = needsDivider(prev, m)
          if (m.content.type === 'system') {
            return (
              <Fragment key={m.id}>
                {divider ? <div className={styles.timeDivider}>{dividerTime(m.createdAt)}</div> : null}
                <div className={styles.systemLine}>{eventText(t, m.content, nameOf)}</div>
              </Fragment>
            )
          }
          return (
            <Fragment key={m.id}>
              {divider ? <div className={styles.timeDivider}>{dividerTime(m.createdAt)}</div> : null}
              <Bubble
                t={t}
                id={`gam-msg-${m.id}`}
                message={m}
                sender={members.get(m.senderId)}
                mine={m.senderId === myId}
                highlight={highlighted === m.id}
                grouped={!divider && prev?.senderId === m.senderId && prev.content.type === 'text'}
                nameOf={nameOf}
                onReply={() => store.setReply(group.id, toPreview(m))}
                onJump={jumpTo}
                onReact={(emoji) => void store.toggleReaction(group.id, m, emoji)}
              />
            </Fragment>
          )
        })}
        <div ref={bottom} />
      </div>
      <div className={styles.composerWrap}>
        {reply ? (
          <div className={styles.replyBar}>
            <div className={styles.replyBarText}>
              <span className={styles.replyName}>{nameOf(reply.senderId)}</span>
              <span className={styles.replyPreview}>{previewOf(reply.content)}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={<IconCloseOutlineRegular size={14} />}
              onClick={() => store.clearReply(group.id)}
              aria-label={t('chat.cancelReply')}
            />
          </div>
        ) : null}
        {mentionCandidates.length > 0 ? (
          <div className={styles.mentionList}>
            <span className={styles.mentionTitle}>{t('chat.mentionTitle')}</span>
            {mentionCandidates.map((member) => (
              <button
                key={member.id}
                type="button"
                className={styles.mentionRow}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pickMention(member)
                }}
              >
                <Avatar member={member} size={22} />
                <span>{member.displayName}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.composer}>
          <textarea
            ref={input}
            className={styles.composerInput}
            rows={1}
            value={draft}
            placeholder={placeholder}
            onChange={(e) => {
              const value = e.target.value
              setDraft(value)
              // 光标前是 @ 或 @后面没有空格时，弹出成员列表
              const match = /(?:^|\s)@([^\s@]*)$/.exec(value)
              setMentionQuery(group.kind === 'multi' && match ? match[1] : null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && mentionQuery !== null) {
                e.preventDefault()
                setMentionQuery(null)
                return
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (mentionCandidates.length > 0) pickMention(mentionCandidates[0])
                else send()
              }
            }}
          />
          <button
            type="button"
            className={styles.sendButton}
            disabled={!draft.trim()}
            aria-label={t('chat.send')}
            title={t('chat.send')}
            onClick={send}
          >
            <IconSendOutlineRegular size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

function Bubble({
  t,
  id,
  message,
  sender,
  mine,
  grouped,
  highlight,
  nameOf,
  onReply,
  onJump,
  onReact,
}: {
  t: Props['t']
  id: string
  message: Message
  sender: Member | undefined
  mine: boolean
  grouped: boolean
  highlight: boolean
  nameOf: (id: string | null) => string
  onReply: () => void
  onJump: (messageId: string) => void
  onReact: (emoji: string) => void
}) {
  const [picker, setPicker] = useState(false)
  if (message.content.type !== 'text') return null
  const content = message.content
  const mineId = mine ? message.senderId : null
  const names = [...new Set([...content.mentions, ...(mineId ? [mineId] : [])])].map(nameOf)
  return (
    <div className={`${styles.messageRow} ${mine ? styles.messageRowMine : ''}`}>
      <div
        id={id}
        className={`${styles.message} ${mine ? styles.messageMine : ''} ${grouped ? styles.messageGrouped : ''} ${highlight ? styles.messageHighlight : ''}`}
      >
        {mine ? null : (
          <span className={styles.messageAvatar}>
            {grouped || !sender ? null : <Avatar member={sender} size={28} />}
          </span>
        )}
        <div className={`${styles.bubble} ${mine ? styles.bubbleMine : ''}`} title={new Date(message.createdAt).toLocaleString()}>
          {message.replyTo ? (
            <button type="button" className={styles.quote} onClick={() => message.replyTo && onJump(message.replyTo.id)}>
              <span className={styles.quoteName}>{nameOf(message.replyTo.senderId)}</span>
              <span className={styles.quoteText}>{previewOf(message.replyTo.content)}</span>
            </button>
          ) : null}
          <Highlighted text={content.text} names={names} />
          {message.reactions.length > 0 ? (
            <div className={styles.reactions}>
              {message.reactions.map((reaction) => (
                <button
                  key={reaction.emoji}
                  type="button"
                  className={`${styles.reaction} ${mine && reaction.memberIds.includes(message.senderId) ? styles.reactionMine : ''}`}
                  title={reaction.memberIds.map(nameOf).join('、')}
                  onClick={() => onReact(reaction.emoji)}
                >
                  {reaction.emoji} {reaction.memberIds.length}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className={styles.messageActions}>
        {picker
          ? REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={styles.emojiButton}
                onClick={() => {
                  onReact(emoji)
                  setPicker(false)
                }}
              >
                {emoji}
              </button>
            ))
          : null}
        <button
          type="button"
          className={styles.actionButton}
          title={t('chat.react')}
          aria-label={t('chat.react')}
          onClick={() => setPicker((v) => !v)}
        >
          ☺
        </button>
        <button
          type="button"
          className={styles.actionButton}
          title={t('chat.reply')}
          aria-label={t('chat.reply')}
          onClick={onReply}
        >
          ↩
        </button>
      </div>
    </div>
  )
}

/** 正文中的 @昵称 高亮 */
function Highlighted({ text, names }: { text: string; names: string[] }) {
  if (names.length === 0) return <>{text}</>
  const escaped = names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(`(@(?:${escaped.join('|')}))`, 'g')
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className={styles.mention}>
            {part}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  )
}

function toPreview(message: Message): MessagePreview {
  return { id: message.id, seq: message.seq, senderId: message.senderId, content: message.content }
}

/** 引用与预览中的单行摘要 */
function previewOf(content: MessageContent): string {
  return content.type === 'text' ? content.text : ''
}

/** 群组显示话题；一对一显示对方昵称 */
function groupTitle(group: Group, myId: string): string {
  return group.kind === 'multi' ? (group.topic ?? group.id) : groupPeer(group, myId).displayName
}

/** 会话列表与聊天头部显示的头像主体：群组用话题，一对一用对方 */
function groupPeer(group: Group, myId: string): Pick<Member, 'id' | 'displayName'> {
  if (group.kind === 'multi') return { id: group.id, displayName: group.topic ?? group.id }
  const other = group.members.find((m) => m.id !== myId)
  return other ?? { id: group.id, displayName: group.id }
}
