import { useEffect, useState } from 'react'
import { Button, IconCheckOutlineRegular, IconCopyOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import { useGam } from '../store.ts'
import { LoginMethods } from './account.tsx'
import styles from './page.module.css'
import { Avatar, type Props } from './ui.tsx'

export function Settings({ t, store }: Props) {
  const member = useGam(store, (s) => s.account?.member)
  const serverUrl = useGam(store, (s) => s.serverUrl)
  const [copied, setCopied] = useState(false)
  const [displayName, setDisplayName] = useState(member?.displayName ?? '')
  const [url, setUrl] = useState(serverUrl)
  useEffect(() => setDisplayName(member?.displayName ?? ''), [member?.displayName])
  if (!member) return null

  const copy = async () => {
    await navigator.clipboard.writeText(member.id)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const nextName = displayName.trim()
  const nextUrl = url.trim().replace(/\/$/, '')

  return (
    <div className={styles.scroll}>
      <div className={styles.column}>
        <section className={styles.card}>
          <div className={styles.profile}>
            <Avatar member={member} size={52} />
            <div className={styles.rowMain}>
              <div className={styles.profileName}>{member.displayName}</div>
              <button type="button" className={styles.idChip} onClick={() => void copy()} title={t('settings.copy' as never)}>
                <span className={styles.idChipText}>{member.id}</span>
                {copied ? <IconCheckOutlineRegular size={14} /> : <IconCopyOutlineRegular size={14} />}
              </button>
            </div>
          </div>
          <span className={styles.muted}>{t('settings.memberIdHint' as never)}</span>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t('settings.displayName' as never)}</span>
            <div className={styles.formRow}>
              <Input
                className={styles.grow}
                value={displayName}
                maxLength={64}
                onChange={(e) => setDisplayName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && nextName && void store.rename(nextName)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!nextName || nextName === member.displayName}
                onClick={() => void store.rename(nextName)}
              >
                {t('settings.save' as never)}
              </Button>
            </div>
          </label>
        </section>

        <LoginMethods t={t} store={store} />

        <section className={styles.card}>
          <h3 className={styles.cardTitle}>{t('settings.serverUrl' as never)}</h3>
          <div className={styles.formRow}>
            <Input className={styles.grow} value={url} onChange={(e) => setUrl(e.target.value)} />
            <Button
              variant="outline"
              size="sm"
              disabled={!nextUrl || nextUrl === serverUrl}
              onClick={() => void store.signOut(nextUrl)}
            >
              {t('settings.switchServer' as never)}
            </Button>
          </div>
          <span className={styles.muted}>{t('settings.serverUrlHint' as never)}</span>
        </section>

        <section className={styles.card}>
          <div className={styles.signOutRow}>
            <span className={styles.muted}>{t('settings.signOutHint' as never)}</span>
            <Button variant="outline" size="sm" className={styles.danger} onClick={() => void store.signOut()}>
              {t('settings.signOut' as never)}
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
