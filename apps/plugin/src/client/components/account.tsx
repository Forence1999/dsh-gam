import { useState } from 'react'
import { Button, IconCheckOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { IdentityProvider } from '../../protocol.ts'
import { useGam } from '../store.ts'
import styles from './page.module.css'
import type { Props } from './ui.tsx'

const PROVIDERS: IdentityProvider[] = ['phone', 'email', 'github']

/** 设置页的「登录方式」：绑定手机号、邮箱或 GitHub；该身份已属于其他账号时本设备切换过去 */
export function LoginMethods({ t, store }: Props) {
  const identities = useGam(store, (s) => s.identities)
  const hasData = useGam(store, (s) => s.contacts.length > 0 || s.projects.length > 0)
  if (identities === null) return null
  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>{t('login.title' as never)}</h3>
      <span className={styles.muted}>{t('login.hint' as never)}</span>
      {identities.length === 0 && hasData ? <div className={styles.warning}>{t('login.warning' as never)}</div> : null}
      <div className={styles.loginList}>
        {PROVIDERS.map((provider) => {
          const bound = identities.find((i) => i.provider === provider)
          return (
            <div key={provider} className={styles.loginRow}>
              <span className={styles.loginLabel}>{t(`login.${provider}` as never)}</span>
              {bound ? (
                <div className={styles.loginBound}>
                  <span className={styles.rowTitleText}>{bound.value}</span>
                  <span className={styles.pill}>
                    <IconCheckOutlineRegular size={12} />
                    {t('login.bound' as never)}
                  </span>
                </div>
              ) : provider === 'github' ? (
                <GithubBinder t={t} store={store} />
              ) : (
                <ValueBinder t={t} store={store} provider={provider} />
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function ValueBinder({ t, store, provider }: Props & { provider: 'phone' | 'email' }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!value.trim() || busy) return
    setBusy(true)
    if (await store.bindIdentity(provider, value.trim())) setValue('')
    setBusy(false)
  }
  return (
    <div className={`${styles.formRow} ${styles.grow}`}>
      <Input
        className={styles.grow}
        value={value}
        type={provider === 'email' ? 'email' : 'tel'}
        placeholder={t(`login.${provider}Placeholder` as never)}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void submit()}
      />
      <Button variant="outline" size="sm" disabled={busy || !value.trim()} onClick={() => void submit()}>
        {t('login.bind' as never)}
      </Button>
    </div>
  )
}

function GithubBinder({ t, store }: Props) {
  const githubAuth = useGam(store, (s) => s.githubAuth)
  if (!githubAuth) {
    return (
      <Button variant="outline" size="sm" onClick={() => void store.startGithub()}>
        {t('login.githubStart' as never)}
      </Button>
    )
  }
  return (
    <div className={`${styles.formRow} ${styles.grow}`}>
      <span className={`${styles.muted} ${styles.grow}`}>{t('login.githubWaiting' as never)}</span>
      <a className={styles.link} href={githubAuth.authorizeUrl} target="_blank" rel="noreferrer">
        {t('login.githubOpen' as never)}
      </a>
      <Button variant="ghost" size="sm" onClick={() => store.cancelGithub()}>
        {t('login.cancel' as never)}
      </Button>
    </div>
  )
}
