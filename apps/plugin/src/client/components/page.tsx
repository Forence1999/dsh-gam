import { useEffect } from 'react'
import {
  Button,
  IconInfoOutlineRegular,
  IconNewChatOutlineRegular,
  IconSettingsOutlineRegular,
  IconUserOutlineRegular,
  IconUsersOutlineRegular,
  StateDot,
  TextShimmer,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConnectionStatus } from '../connection.ts'
import { type GamStore, type View, unreadOf, useGam } from '../store.ts'
import { Chats } from './chats.tsx'
import { Contacts } from './contacts.tsx'
import styles from './page.module.css'
import { Settings } from './settings.tsx'
import { Avatar, type Props, type Translate } from './ui.tsx'

// 主面板注册时可绑定到模块变量，左侧栏未读数组件与面板共用同一个 store 实例
let store: GamStore | null = null

export function bindStore(instance: GamStore): void {
  store = instance
}

const VIEWS: { view: View; icon: typeof IconNewChatOutlineRegular }[] = [
  { view: 'chats', icon: IconNewChatOutlineRegular },
  { view: 'contacts', icon: IconUsersOutlineRegular },
  { view: 'settings', icon: IconSettingsOutlineRegular },
]

const CONNECTION_DOT = { online: 'done', connecting: 'ongoing', offline: 'error' } as const satisfies Record<
  ConnectionStatus,
  string
>

export function Page({ t, store: instance }: { t: Translate; store: GamStore }) {
  const state = useGam(instance, (s) => s)

  useEffect(() => {
    instance.setPageVisible(true)
    const onVisibility = () => instance.setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      instance.setPageVisible(false)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [instance])

  if (!state.account) {
    return (
      <div className={styles.root}>
        <Preparing t={t} store={instance} error={state.error} />
      </div>
    )
  }
  const unread = state.projects.reduce((sum, p) => sum + (p.id === state.activeProjectId ? 0 : unreadOf(p)), 0)
  const incoming = state.requests.filter((r) => r.to.id === state.account?.member.id).length
  const badges: Partial<Record<View, number>> = { chats: unread, contacts: incoming }

  return (
    <div className={styles.root}>
      <nav className={styles.rail}>
        <button
          type="button"
          className={styles.railAvatar}
          title={state.account.member.displayName}
          onClick={() => instance.setView('settings')}
        >
          <Avatar member={state.account.member} size={32} />
        </button>
        {VIEWS.map(({ view, icon: Icon }) => {
          const badge = badges[view] ?? 0
          return (
            <button
              key={view}
              type="button"
              className={`${styles.railButton} ${state.view === view ? styles.railButtonActive : ''}`}
              onClick={() => instance.setView(view)}
            >
              <span className={styles.railIcon}>
                <Icon size={20} />
                {badge > 0 ? <span className={styles.railBadge}>{badge > 99 ? '99+' : badge}</span> : null}
              </span>
              <span className={styles.railLabel}>{t(`nav.${view}` as never)}</span>
            </button>
          )
        })}
        <div className={styles.railFoot} title={t(`connection.${state.connection}` as never)}>
          <StateDot state={CONNECTION_DOT[state.connection]} size={8} />
        </div>
      </nav>
      <div className={styles.main}>
        {state.error ? (
          <div className={styles.error}>
            <span className={styles.grow}>{state.error}</span>
            <Button variant="ghost" size="sm" onClick={() => instance.dismissError()}>
              {t('error.dismiss' as never)}
            </Button>
          </div>
        ) : null}
        {state.identities?.length === 0 && state.view !== 'settings' ? (
          <div className={styles.banner}>
            <IconInfoOutlineRegular size={16} />
            <span className={styles.grow}>{t('bindBanner.text' as never)}</span>
            <Button variant="outline" size="sm" onClick={() => instance.setView('settings')}>
              {t('bindBanner.action' as never)}
            </Button>
          </div>
        ) : null}
        <div className={styles.content}>
          {state.view === 'chats' ? <Chats t={t} store={instance} /> : null}
          {state.view === 'contacts' ? <Contacts t={t} store={instance} /> : null}
          {state.view === 'settings' ? <Settings t={t} store={instance} /> : null}
        </div>
      </div>
    </div>
  )
}

/** 左侧栏图标：有未读消息时右上角显示红点 */
export function PanelIcon({ size }: { size: number }) {
  if (store === null) return <IconUserOutlineRegular size={size} />
  const unread = useGam(store, (s) =>
    s.projects.reduce((sum, p) => sum + (p.id === s.activeProjectId ? 0 : unreadOf(p)), 0),
  )
  return (
    <span className={styles.panelIcon}>
      <IconUserOutlineRegular size={size} />
      {unread > 0 ? <span className={styles.panelIconBadge} /> : null}
    </span>
  )
}

/** 本地没有账号时自动创建；创建失败时显示错误与重试按钮 */
function Preparing({ t, store: instance, error }: Props & { error: string | null }) {
  return (
    <div className={styles.preparing}>
      <div className={styles.preparingCard}>
        <span className={styles.preparingLogo}>
          <IconUsersOutlineRegular size={24} />
        </span>
        {error ? (
          <>
            <h2 className={styles.preparingTitle}>{t('preparing.failedTitle' as never)}</h2>
            <p className={styles.muted}>{t('preparing.failed' as never, { error })}</p>
            <Button variant="primary" onClick={() => instance.start()}>
              {t('preparing.retry' as never)}
            </Button>
          </>
        ) : (
          <h2 className={styles.preparingTitle}>
            <TextShimmer active>{t('preparing.title' as never)}</TextShimmer>
          </h2>
        )}
      </div>
    </div>
  )
}
