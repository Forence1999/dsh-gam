import { Fragment, useEffect, useRef, useState } from 'react'
import { Button, IconNewChatOutlineRegular, IconSendOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { Member, Message, Project } from '../../protocol.ts'
import { unreadOf, useGam } from '../store.ts'
import styles from './page.module.css'
import { Avatar, dividerTime, needsDivider, type Props, shortTime } from './ui.tsx'

export function Chats({ t, store }: Props) {
  const projects = useGam(store, (s) => s.projects)
  const activeProjectId = useGam(store, (s) => s.activeProjectId)
  const myId = useGam(store, (s) => s.account?.member.id ?? '')
  const project = projects.find((p) => p.id === activeProjectId)
  return (
    <>
      <div className={styles.list}>
        <div className={styles.listHeader}>{t('nav.chats' as never)}</div>
        {projects.length === 0 ? (
          <p className={styles.listEmpty}>{t('chats.empty' as never)}</p>
        ) : null}
        {projects.map((p) => {
          const unread = unreadOf(p)
          const peer = projectPeer(p, myId)
          return (
            <button
              key={p.id}
              type="button"
              className={`${styles.row} ${p.id === activeProjectId ? styles.rowActive : ''}`}
              onClick={() => void store.openProject(p.id)}
            >
              <Avatar member={peer} size={36} />
              <div className={styles.rowMain}>
                <div className={styles.rowTitle}>
                  <span className={styles.rowTitleText}>{peer.displayName}</span>
                  {p.lastMessage ? <span className={styles.rowTime}>{shortTime(p.lastMessage.createdAt)}</span> : null}
                </div>
                <div className={styles.rowTitle}>
                  <span className={styles.rowPreview}>{p.lastMessage?.content.text ?? t('chats.noMessages' as never)}</span>
                  {unread > 0 ? <span className={styles.badge}>{unread > 99 ? '99+' : unread}</span> : null}
                </div>
              </div>
            </button>
          )
        })}
      </div>
      {project ? (
        <ChatView t={t} store={store} project={project} myId={myId} />
      ) : (
        <div className={styles.empty}>
          <IconNewChatOutlineRegular size={28} />
          <span>{t('chat.select' as never)}</span>
        </div>
      )}
    </>
  )
}

function ChatView({ t, store, project, myId }: Props & { project: Project; myId: string }) {
  const messages = useGam(store, (s) => s.messages[project.id])
  const hasOlder = useGam(store, (s) => s.hasOlder[project.id])
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const peer = projectPeer(project, myId)
  const members = new Map(project.members.map((m) => [m.id, m]))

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

  const send = () => {
    const text = draft.trim()
    if (!text) return
    setDraft('')
    void store.sendText(project.id, text)
  }

  const list = messages ?? []
  return (
    <div className={styles.chat}>
      <div className={styles.chatHeader}>
        <Avatar member={peer} size={28} />
        <span className={styles.chatTitle}>{peer.displayName}</span>
      </div>
      <div className={styles.messages}>
        {hasOlder ? (
          <div className={styles.loadOlder}>
            <Button variant="ghost" size="sm" onClick={() => void store.loadOlder(project.id)}>
              {t('chat.loadOlder' as never)}
            </Button>
          </div>
        ) : null}
        {list.map((m, i) => {
          const prev = list[i - 1]
          const divider = needsDivider(prev, m)
          return (
            <Fragment key={m.id}>
              {divider ? <div className={styles.timeDivider}>{dividerTime(m.createdAt)}</div> : null}
              <Bubble
                message={m}
                sender={members.get(m.senderId)}
                mine={m.senderId === myId}
                grouped={!divider && prev?.senderId === m.senderId}
              />
            </Fragment>
          )
        })}
        <div ref={bottom} />
      </div>
      <div className={styles.composerWrap}>
        <div className={styles.composer}>
          <textarea
            ref={input}
            className={styles.composerInput}
            rows={1}
            value={draft}
            placeholder={t('chat.placeholder' as never, { name: peer.displayName })}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
          />
          <button
            type="button"
            className={styles.sendButton}
            disabled={!draft.trim()}
            aria-label={t('chat.send' as never)}
            title={t('chat.send' as never)}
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
  message,
  sender,
  mine,
  grouped,
}: {
  message: Message
  sender: Member | undefined
  mine: boolean
  grouped: boolean
}) {
  return (
    <div className={`${styles.message} ${mine ? styles.messageMine : ''} ${grouped ? styles.messageGrouped : ''}`}>
      {mine ? null : (
        <span className={styles.messageAvatar}>
          {grouped || !sender ? null : <Avatar member={sender} size={28} />}
        </span>
      )}
      <div
        className={`${styles.bubble} ${mine ? styles.bubbleMine : ''}`}
        title={new Date(message.createdAt).toLocaleString()}
      >
        {message.content.text}
      </div>
    </div>
  )
}

/** 一对一项目显示对方；有话题的项目显示话题 */
function projectPeer(project: Project, myId: string): Pick<Member, 'id' | 'displayName'> {
  if (project.topic) return { id: project.id, displayName: project.topic }
  const others = project.members.filter((m) => m.id !== myId)
  if (others.length === 1) return others[0]
  return { id: project.id, displayName: others.map((m) => m.displayName).join('、') || project.id }
}
