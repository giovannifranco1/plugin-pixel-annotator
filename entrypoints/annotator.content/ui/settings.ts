import { createOptionsUi } from '@/entrypoints/options/options-ui'
import type { PxaMessage } from '@/lib/messages'
import type { ProfileStorage } from '@/lib/profile-storage'
import type { MessageListener } from '../bridge-link'
import { captureKeys, el } from './dom'
import { makeDraggable } from './draggable'
import type { UiHost } from './host'

export interface SettingsDeps {
  /** `runtime.sendMessage` ao background (status, pair, probe, disconnect, reconnect, open-options). */
  send: (msg: PxaMessage) => Promise<unknown>
  /** `runtime.onMessage` da aba: o background manda `pxa:bridge-status-changed` às abas ligadas (JANE-04). */
  listen: (listener: MessageListener) => () => void
  storage: ProfileStorage
}

/** Teclas que não saem da janela: digitar na Porta, no Código ou nos Sites não chega à página (JANE-07). */
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'] as const

/**
 * Janela "Configurações do PxA" (JANE-01..09): a mesma tela da página de opções (`createOptionsUi`)
 * numa `.pxa-window` arrastável dentro do shadow root. Montada a cada abertura e desmontada ao fechar:
 * enquanto fechada não escuta o Perfil nem o background.
 */
export function createSettings(ui: UiHost, deps: SettingsDeps) {
  let mounted: ReturnType<typeof createOptionsUi> | null = null
  let releaseKeys: (() => void) | null = null

  const openTab = el('button', { type: 'button', className: 'pxa-head-btn', textContent: 'Abrir numa aba' })
  openTab.title = 'Abrir a página de opções do navegador'
  openTab.addEventListener('click', () => void Promise.resolve(deps.send({ type: 'pxa:open-options' })).catch(() => {})) // JANE-06
  const close = el('button', { type: 'button', className: 'pxa-icon pxa-head-btn', textContent: '×', onclick: () => hide() })
  close.setAttribute('aria-label', 'Fechar configurações')
  const header = el('header', {}, el('span', { className: 'pxa-settings-title', textContent: 'Configurações do PxA' }), openTab, close)
  const body = el('div', { className: 'pxa-settings-body' })
  const box = el('section', { className: 'pxa-window pxa-settings' }, header, body)
  box.setAttribute('aria-label', 'Configurações do PxA')
  box.style.display = 'none'
  // Bolha: Esc (captureKeys, na captura em window) já agiu; o resto para aqui, longe dos atalhos da página.
  for (const type of KEY_EVENTS) box.addEventListener(type, (e) => e.stopPropagation())
  ui.layer.append(box)
  makeDraggable(box, header) // JANE-02

  function open() {
    if (mounted) return close.focus() // JANE-02: uma janela só
    mounted = createOptionsUi(body, {
      send: deps.send,
      onBroadcast: (cb) =>
        deps.listen((msg) => {
          cb(msg)
          return undefined // só escuta: quem responde às outras mensagens é a bridge-link
        }),
      storage: deps.storage,
      themeTarget: ui.layer, // JANE-05: o tema do PxA, não o da página
      header: false,
    })
    box.style.display = 'flex'
    releaseKeys = captureKeys((e) => (e.key === 'Escape' ? hide : undefined))
    close.focus()
  }

  function hide() {
    if (!mounted) return
    mounted.destroy()
    mounted = null
    releaseKeys?.()
    releaseKeys = null
    box.style.display = 'none'
    body.replaceChildren()
  }

  return { open, hide, isOpen: () => mounted !== null }
}
