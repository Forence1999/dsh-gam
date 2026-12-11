// 浏览器端入口：注册文案、创建 store、在左侧栏图标与主面板上挂载界面。

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { bindStore, Page, PanelIcon } from './components/page.tsx'
import { en, NS, zh } from './locales.ts'
import { GamStore } from './store.ts'

export const inject = ['slots', 'locale']

const PANEL_ID = 'gam'

// slots 服务的 register / inject 依赖调用时的 this 指向服务实例，必须通过 ctx.slots 调用，
// 不能把方法取出来单独调用。
type BrowserContext = Pick<Context, 'effect' | 'slots'> & {
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    bind(ns: string): (key: never, params?: Record<string, string | number>) => string
  }
}

export function apply(context: Context) {
  const ctx = context as unknown as BrowserContext
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'gam: dictionaries')
  const t = ctx.locale.bind(NS)
  const store = new GamStore()
  bindStore(store)
  ctx.effect(() => () => store.stop(), 'gam: store')

  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key: PANEL_ID, inject: () => ({ t, store }) }, Page as never),
  )
  ctx.effect(
    () =>
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 50, label: () => t('panel' as never) },
          PanelIcon,
        ),
      ),
    'gam: sidebar entry',
  )

  if (document.visibilityState === 'visible') store.start()
  const onVisibility = () => document.visibilityState === 'visible' && store.start()
  document.addEventListener('visibilitychange', onVisibility)
  ctx.effect(() => () => document.removeEventListener('visibilitychange', onVisibility), 'gam: store start')
}
