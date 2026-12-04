import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { createController as create, type ControllerDeps } from '@/entrypoints/annotator.content/controller'
import type { MessageListener } from '@/entrypoints/annotator.content/bridge-link'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createSettings } from '@/entrypoints/annotator.content/ui/settings'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { setLocale } from '@/lib/i18n'
import { KONAMI } from '@/lib/konami'
import type { BridgeStatus, PxaMessage } from '@/lib/messages'
import { defaultProfile, PROFILE_KEY, type Profile } from '@/lib/profile'
import { createProfileStorage, type ProfileStorage } from '@/lib/profile-storage'
import { draft } from './fixtures/annotations'

let ui: UiHost
let storage: ProfileStorage
let listeners: Set<MessageListener>
let sent: PxaMessage[]
let status: BridgeStatus
const windows: Array<ReturnType<typeof createSettings>> = []
const controllers: Array<ReturnType<typeof create>> = []

/** Background falso: responde o status e guarda o que a janela mandou. */
const send = vi.fn(async (msg: PxaMessage) => {
  sent.push(msg)
  return msg.type === 'pxa:bridge-status' ? status : undefined
})
const listen = (l: MessageListener) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
/** Mensagem do background para a aba (`tabs.sendMessage`). */
const toTab = (msg: PxaMessage) => {
  for (const l of [...listeners]) l(msg, {}, () => {})
}

beforeEach(() => {
  fakeBrowser.reset()
  document.documentElement.removeAttribute('style')
  document.documentElement.removeAttribute('data-pxa-theme')
  document.body.innerHTML = '<button id="alvo">Salvar</button>'
  ui = createHost()
  storage = createProfileStorage(fakeBrowser.storage.local as never)
  listeners = new Set()
  sent = []
  status = { state: 'unpaired' }
  send.mockClear()
})
afterEach(() => {
  for (const w of windows.splice(0)) w.hide()
  for (const c of controllers.splice(0)) if (c.isActive()) c.toggle()
  ui.host.remove()
})

function openWindow() {
  const w = createSettings(ui, { send, listen, storage })
  windows.push(w)
  w.open()
  return w
}
const flush = () => new Promise((r) => setTimeout(r, 0))
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => ui.root.querySelector<T>(sel)
const box = () => $('.pxa-settings')!
const visible = () => !!$('.pxa-settings') && box().style.display !== 'none'
const statusText = () => $('[data-pxa-status]')?.textContent ?? ''
const stored = async () => ((await fakeBrowser.storage.local.get(PROFILE_KEY))[PROFILE_KEY] ?? defaultProfile()) as Profile
const labeled = (text: string) => {
  const label = [...ui.root.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith(text))!
  return label.querySelector('input,select') as HTMLInputElement & HTMLSelectElement
}
const button = (name: string) =>
  [...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-settings button')].find((b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name)!
const key = (target: EventTarget, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true })
  target.dispatchEvent(e)
  return e
}

/** Controller com a ponte e o Perfil falsos; volta já ativo e com a janela aberta pelo menu ⋮. */
function controllerWithWindow(deps: ControllerDeps = {}) {
  const c = create({ ui, capture: async () => draft(), profile: storage, bridge: { send, listen }, ...deps })
  controllers.push(c)
  c.toggle()
  ui.root.querySelector<HTMLButtonElement>('header button[aria-label="Ações"]')!.click()
  ;[...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')].find((b) => b.textContent === 'Configurações')!.click()
  return c
}

describe('janela de Configurações', () => {
  test('JANE-01 Configurações no menu ⋮ abre a janela no Shadow DOM, sem pedir aba', async () => {
    controllerWithWindow()
    await flush()
    expect(visible()).toBe(true)
    expect(box().getRootNode()).toBe(ui.root)
    expect(ui.host.hasAttribute('data-pxa-ignore')).toBe(true)
    expect(box().getAttribute('aria-label')).toBe('Configurações do PxA')
    expect(box().querySelector('header')!.textContent).toContain('Configurações do PxA')
    expect(sent).not.toContainEqual({ type: 'pxa:open-options' })
    // Sem o cabeçalho da página de opções: o título é o da janela.
    expect(box().querySelector('h1')).toBeNull()
  })

  test('JANE-02 arrastável pela barra do título; × e Esc fecham; abrir de novo não cria outra', async () => {
    const w = openWindow()
    await flush()
    const header = box().querySelector<HTMLElement>(':scope > header')!
    expect(header.tabIndex).toBe(0)
    key(header, 'ArrowRight')
    expect(box().style.left).not.toBe('')

    w.open()
    expect(ui.root.querySelectorAll('.pxa-settings')).toHaveLength(1)
    expect(box().querySelectorAll('section > h2').length).toBe(5)

    button('Fechar configurações').click()
    expect(visible()).toBe(false)
    w.open()
    expect(visible()).toBe(true)
    const esc = key(window, 'Escape')
    expect(esc.defaultPrevented).toBe(true)
    expect(visible()).toBe(false)
    expect(w.isOpen()).toBe(false)
  })

  test('JANE-03 mesmas seções da página de opções; cada mudança grava no Perfil e acompanha outras abas', async () => {
    openWindow()
    await flush()
    const headings = [...box().querySelectorAll('section > h2')].map((h) => h.textContent)
    expect(headings).toEqual(['Conexão MCP', 'Claude pode…', 'Sites liberados', 'Captura', 'Perfil'])
    const print = labeled('Print') as HTMLInputElement
    expect(print.checked).toBe(true)
    print.checked = false
    print.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).capture.shot).toBe(false)
    // Outra aba (ou a página de opções) muda o Perfil: a janela acompanha.
    await fakeBrowser.storage.local.set({ [PROFILE_KEY]: { ...(await stored()), bridgePort: 8123 } })
    await expect.poll(() => labeled('Porta').value).toBe('8123')
  })

  test('JANE-04 status pedido ao abrir e atualizado pela mensagem do background, sem reabrir', async () => {
    status = { state: 'connecting' }
    const w = openWindow()
    await flush()
    expect(sent).toContainEqual({ type: 'pxa:bridge-status' })
    expect(statusText()).toContain('Conectando')
    toTab({ type: 'pxa:bridge-status-changed', status: { state: 'connected' } })
    expect(statusText()).toContain('Conectado')
    toTab({ type: 'pxa:bridge-status-changed', status: { state: 'disconnected', reason: 'replaced' } })
    expect(statusText()).toContain('Substituída por outro navegador')
    // Fechada, a janela larga o listener.
    w.hide()
    expect(listeners.size).toBe(0)
  })

  test('JANE-04 o listener da janela não segura o canal das outras mensagens', async () => {
    openWindow()
    await flush()
    const replies = [...listeners].map((l) => l({ type: 'pxa:bridge-req', op: 'get', args: {} }, {}, () => {}))
    expect(replies).toEqual([undefined])
  })

  test('JANE-05 trocar o tema na janela troca a janela e o Painel juntos, sem mexer na página', async () => {
    controllerWithWindow()
    await flush()
    const theme = labeled('Tema')
    theme.value = 'noite'
    theme.dispatchEvent(new Event('change'))
    expect(ui.layer.dataset.pxaTheme).toBe('noite')
    expect(ui.layer.style.getPropertyValue('--pxa-paper')).toBe('#1b1726')
    expect(document.documentElement.dataset.pxaTheme).toBeUndefined()
    expect(document.documentElement.style.getPropertyValue('--pxa-paper')).toBe('')
    await expect.poll(async () => (await stored()).theme).toBe('noite')
    // O Painel não tem seletor de Tema (TEMA-02): só Configurações troca.
    expect(ui.root.querySelector('.pxa-fun-bar select[aria-label="Tema"]')).toBeNull()
  })

  test('JANE-05 o CSS da janela vem do shadow root e usa só as variáveis do PxA', () => {
    expect(STYLES).toContain('.pxa-settings')
    expect(STYLES).toMatch(/\.pxa-page section \{[^}]*var\(--pxa-surface\)/)
    expect(STYLES).toContain('--pxa-wait:')
  })

  test('JANE-06 "Abrir numa aba" pede a página de opções ao background', async () => {
    openWindow()
    await flush()
    button('Abrir numa aba').click()
    expect(sent).toContainEqual({ type: 'pxa:open-options' })
  })

  test('JANE-07 digitar nos campos não chega à página nem ao Konami; clicar dentro não anota', async () => {
    controllerWithWindow()
    await flush()
    const page = vi.fn()
    document.addEventListener('keydown', page)
    const port = labeled('Porta')
    for (const k of ['8', '1', ...KONAMI]) expect(key(port, k).defaultPrevented).toBe(false)
    document.removeEventListener('keydown', page)
    expect(page).not.toHaveBeenCalled()
    expect(ui.root.querySelector<HTMLElement>('.pxa-mascot')!.dataset.mood).not.toBe('festa')

    const print = labeled('Print')
    print.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
    expect(ui.root.querySelector('.pxa-editor')).toBeNull()
    expect(visible()).toBe(true)
  })

  test('JANE-08 cabe em tela estreita: largura limitada à tela e rolagem interna', () => {
    const rule = (sel: string) => STYLES.slice(STYLES.indexOf(`${sel} {`), STYLES.indexOf('}', STYLES.indexOf(`${sel} {`)))
    expect(rule('.pxa-window')).toContain('max-width: calc(100vw - 24px)')
    expect(rule('.pxa-window')).toContain('max-height: calc(100vh - 80px)')
    expect(rule('.pxa-settings-body')).toContain('overflow-y: auto')
    expect(rule('.pxa-settings-body')).toContain('min-height: 0')
  })

  test('JANE-09 desligar o PxA fecha a janela', async () => {
    const c = controllerWithWindow()
    await flush()
    expect(visible()).toBe(true)
    c.toggle()
    expect(visible()).toBe(false)
    expect(listeners.size).toBe(0)
  })
})

describe('janela de Configurações em inglês', () => {
  afterEach(() => setLocale('pt'))

  test('IDIO-04 título, botões e rótulos acessíveis em inglês', async () => {
    setLocale('en')
    openWindow()
    await flush()
    const box = ui.root.querySelector<HTMLElement>('.pxa-settings')!
    expect(box.getAttribute('aria-label')).toBe('PxA Settings')
    expect(box.querySelector('.pxa-settings-title')!.textContent).toBe('PxA Settings')
    const [openTab, close] = [...box.querySelectorAll<HTMLButtonElement>('header button')]
    expect(openTab!.textContent).toBe('Open in a tab')
    expect(openTab!.title).toBe("Open the browser's options page")
    expect(close!.getAttribute('aria-label')).toBe('Close settings')
    expect(box.querySelector('section > h2')!.textContent).toBe('MCP connection')
  })
})
