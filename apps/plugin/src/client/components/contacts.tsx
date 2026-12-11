import { useState } from 'react'
import { Button, IconPlusOutlineRegular, IconUserOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { Member } from '../../protocol.ts'
import { useGam } from '../store.ts'
import styles from './page.module.css'
import { Avatar, type Props } from './ui.tsx'

export function Contacts({ t, store }: Props) {
  const myId = useGam(store, (s) => s.account?.member.id)
  const requests = useGam(store, (s) => s.requests)
  const contacts = useGam(store, (s) => s.contacts)
  const [target, setTarget] = useState('')
  const [sent, setSent] = useState(false)
  const incoming = requests.filter((r) => r.to.id === myId)
  const outgoing = requests.filter((r) => r.from.id === myId)

  const send = async () => {
    if (!target.trim()) return
    if (await store.sendContactRequest(target)) {
      setTarget('')
      setSent(true)
    }
  }

  return (
    <div className={styles.scroll}>
      <div className={styles.column}>
        <section className={styles.card}>
          <h3 className={styles.cardTitle}>{t('contacts.add' as never)}</h3>
          <div className={styles.formRow}>
            <Input
              className={styles.grow}
              icon={<IconUserOutlineRegular size={16} />}
              value={target}
              placeholder={t('contacts.memberId' as never)}
              onChange={(e) => {
                setTarget(e.target.value)
                setSent(false)
              }}
              onKeyDown={(e) => e.key === 'Enter' && void send()}
            />
            <Button
              variant="primary"
              size="sm"
              icon={<IconPlusOutlineRegular size={16} />}
              disabled={!target.trim()}
              onClick={() => void send()}
            >
              {t('contacts.send' as never)}
            </Button>
          </div>
          {sent ? <span className={styles.success}>{t('contacts.sent' as never)}</span> : null}
        </section>

        {incoming.length > 0 ? (
          <section className={styles.card}>
            <h3 className={styles.cardTitle}>
              {t('contacts.incoming' as never)}
              <span className={styles.badge}>{incoming.length}</span>
            </h3>
            {incoming.map((r) => (
              <MemberRow key={r.id} member={r.from}>
                <Button variant="ghost" size="sm" onClick={() => void store.respondContactRequest(r.id, false)}>
                  {t('contacts.reject' as never)}
                </Button>
                <Button variant="primary" size="sm" onClick={() => void store.respondContactRequest(r.id, true)}>
                  {t('contacts.accept' as never)}
                </Button>
              </MemberRow>
            ))}
          </section>
        ) : null}

        {outgoing.length > 0 ? (
          <section className={styles.card}>
            <h3 className={styles.cardTitle}>{t('contacts.outgoing' as never)}</h3>
            {outgoing.map((r) => (
              <MemberRow key={r.id} member={r.to}>
                <span className={styles.muted}>{t('contacts.pending' as never)}</span>
              </MemberRow>
            ))}
          </section>
        ) : null}

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>
            {t('contacts.list' as never)}
            <span className={styles.count}>{contacts.length}</span>
          </h3>
          {contacts.length === 0 ? <span className={styles.muted}>{t('contacts.empty' as never)}</span> : null}
          {contacts.map((member) => (
            <MemberRow key={member.id} member={member}>
              <Button variant="outline" size="sm" onClick={() => void store.openDirect(member.id)}>
                {t('contacts.chat' as never)}
              </Button>
            </MemberRow>
          ))}
        </section>
      </div>
    </div>
  )
}

function MemberRow({ member, children }: { member: Member; children: React.ReactNode }) {
  return (
    <div className={styles.memberRow}>
      <Avatar member={member} size={36} />
      <div className={styles.rowMain}>
        <div className={styles.rowTitleText}>{member.displayName}</div>
        <div className={styles.idHint}>{member.id}</div>
      </div>
      <div className={styles.actions}>{children}</div>
    </div>
  )
}
