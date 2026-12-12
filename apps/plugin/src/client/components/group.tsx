import { useState, type ReactNode } from 'react'
import {
  Button,
  IconCheckOutlineRegular,
  IconCloseOutlineRegular,
  IconCopyOutlineRegular,
  IconPlusOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { Member, Group } from '../../protocol.ts'
import { useGam } from '../store.ts'
import styles from './page.module.css'
import { Avatar, type Props, type Translate } from './ui.tsx'

export type GroupProps = Omit<Props, 't'> & { t: Translate }

/** 会话页右上角的「+」：创建群组 */
export function CreateGroup({ t, store }: GroupProps) {
  const [open, setOpen] = useState(false)
  const [topic, setTopic] = useState('')
  if (!open) {
    return (
      <Button variant="ghost" size="sm" icon={<IconPlusOutlineRegular size={16} />} onClick={() => setOpen(true)}>
        {t('groups.create')}
      </Button>
    )
  }
  const submit = async () => {
    if (!topic.trim()) return
    if (await store.createGroup(topic.trim())) {
      setTopic('')
      setOpen(false)
    }
  }
  return (
    <div className={styles.inlineForm}>
      <input
        className={styles.inlineInput}
        value={topic}
        maxLength={200}
        placeholder={t('groups.topicPlaceholder')}
        onChange={(e) => setTopic(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit()
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      <Button variant="primary" size="sm" disabled={!topic.trim()} onClick={() => void submit()}>
        {t('groups.createConfirm')}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
        {t('common.cancel')}
      </Button>
    </div>
  )
}

/** 群组的群组信息：话题、成员与管理者操作，以及退出群组 */
export function GroupInfo({ t, store, group }: GroupProps & { group: Group }) {
  const myId = useGam(store, (s) => s.account?.member.id ?? '')
  const contacts = useGam(store, (s) => s.contacts)
  const [editing, setEditing] = useState(false)
  const [topic, setTopic] = useState(group.topic ?? '')
  const [transfers, setTransfers] = useState(false)
  const [inviteUrl, setInviteUrl] = useState('')
  const [copied, setCopied] = useState(false)

  const createInvite = async () => {
    const link = await store.createGroupInvite(group.id)
    if (link) setInviteUrl(link.url)
  }

  const copyInvite = async () => {
    await navigator.clipboard.writeText(inviteUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const isOwner = group.ownerId === myId
  const candidates = contacts.filter((c) => !group.members.some((m) => m.id === c.id))
  return (
    <aside className={styles.info}>
      <div className={styles.infoHeader}>
        <span className={styles.infoTitle}>{t('groups.info')}</span>
        <Button variant="ghost" size="sm" icon={<IconCloseOutlineRegular size={16} />} onClick={() => store.toggleGroupInfo(false)} aria-label={t('common.close')} />
      </div>

      <div className={styles.infoSection}>
        <span className={styles.infoLabel}>{t('groups.topic')}</span>
        {editing && isOwner ? (
          <div className={styles.formRow}>
            <input
              className={styles.inlineInput}
              value={topic}
              maxLength={200}
              onChange={(e) => setTopic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && topic.trim()) {
                  void store.renameTopic(group.id, topic.trim())
                  setEditing(false)
                }
                if (e.key === 'Escape') setEditing(false)
              }}
            />
            <Button
              variant="primary"
              size="sm"
              disabled={!topic.trim() || topic.trim() === group.topic}
              onClick={() => {
                void store.renameTopic(group.id, topic.trim())
                setEditing(false)
              }}
            >
              {t('common.save')}
            </Button>
          </div>
        ) : (
          <div className={styles.formRow}>
            <span className={`${styles.infoValue} ${styles.grow}`}>{group.topic}</span>
            {isOwner ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTopic(group.topic ?? '')
                  setEditing(true)
                }}
              >
                {t('common.edit')}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <div className={styles.infoSection}>
        <span className={styles.infoLabel}>
          {t('groups.members')}
          <span className={styles.count}>{group.members.length}</span>
        </span>
        {group.members.map((member) => (
          <div key={member.id} className={styles.memberRow}>
            <Avatar member={member} size={32} />
            <div className={styles.rowMain}>
              <div className={styles.rowTitleText}>
                {member.displayName}
                {member.id === myId ? ` (${t('groups.you')})` : ''}
              </div>
            </div>
            {member.id === group.ownerId ? <span className={styles.pill}>{t('groups.owner')}</span> : null}
            {isOwner && transfers && member.id !== myId ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void store.transferOwner(group.id, member.id)
                  setTransfers(false)
                }}
              >
                {t('groups.transfer')}
              </Button>
            ) : null}
            {isOwner && member.id !== myId && !transfers ? (
              <Button
                variant="ghost"
                size="sm"
                className={styles.danger}
                onClick={() => void store.removeMember(group.id, member.id)}
              >
                {t('groups.remove')}
              </Button>
            ) : null}
          </div>
        ))}
        {isOwner ? (
          <div className={styles.infoActions}>
            <Button variant="outline" size="sm" onClick={() => setTransfers((v) => !v)}>
              {transfers ? t('common.cancel') : t('groups.transferStart')}
            </Button>
          </div>
        ) : null}
      </div>

      {isOwner ? (
        <div className={styles.infoSection}>
          <span className={styles.infoLabel}>
            {t('groups.add')}
            <span className={styles.count}>{candidates.length}</span>
          </span>
          {candidates.length === 0 ? <span className={styles.muted}>{t('groups.noContacts')}</span> : null}
          {candidates.map((member) => (
            <MemberRow key={member.id} member={member}>
              <Button
                variant="outline"
                size="sm"
                icon={<IconPlusOutlineRegular size={14} />}
                onClick={() => void store.addMember(group.id, member.id)}
              >
                {t('groups.add')}
              </Button>
            </MemberRow>
          ))}
        </div>
      ) : null}

      <div className={styles.infoSection}>
        <span className={styles.infoLabel}>{t('invites.group')}</span>
        {inviteUrl ? (
          <div className={styles.inviteLink}>
            <span className={styles.inviteUrl}>{inviteUrl}</span>
            <Button
              variant="outline"
              size="sm"
              icon={copied ? <IconCheckOutlineRegular size={14} /> : <IconCopyOutlineRegular size={14} />}
              onClick={() => void copyInvite()}
            >
              {copied ? t('settings.copied') : t('invites.copy')}
            </Button>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => void createInvite()}>
            {t('invites.createGroup')}
          </Button>
        )}
        <span className={styles.muted}>{t('invites.groupHint')}</span>
      </div>

      <div className={styles.infoSection}>
        <Button
          variant="outline"
          size="sm"
          className={styles.danger}
          onClick={() => void store.removeMember(group.id, myId)}
        >
          {t('groups.leave')}
        </Button>
        {isOwner ? <span className={styles.muted}>{t('groups.leaveHint')}</span> : null}
      </div>
    </aside>
  )
}

function MemberRow({ member, children }: { member: Member; children: ReactNode }) {
  return (
    <div className={styles.memberRow}>
      <Avatar member={member} size={32} />
      <div className={styles.rowMain}>
        <div className={styles.rowTitleText}>{member.displayName}</div>
      </div>
      <div className={styles.actions}>{children}</div>
    </div>
  )
}
