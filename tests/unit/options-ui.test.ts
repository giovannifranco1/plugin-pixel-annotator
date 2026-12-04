import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { createOptionsUi, pairErrors } from '@/entrypoints/options/options-ui'
import { SETTINGS_CSS } from '@/entrypoints/annotator.content/ui/settings-styles'
import type { BridgeStatus, PxaMessage } from '@/lib/messages'
import { defaultProfile, PROFILE_KEY, type Profile } from '@/lib/profile'
import { createProfileStorage } from '@/lib/profile-storage'
import { setLocale } from '@/lib/i18n'

type Reply = (msg: PxaMessage) => unknown

let root: HTMLElement
let ui: ReturnType<typeof createOptionsUi> | undefined
let broadcast: ((msg: PxaMessage) => void) | undefined

beforeEach(() => {
  fakeBrowser.reset()
  document.documentElement.removeAttribute('style')
  document.documentElement.removeAttribute('data-pxa-theme')
  root = document.createElement('div')
  document.body.replaceChildren(root)
})

afterEach(() => {
  ui?.destroy()
  ui = undefined
  vi.useRealTimers()
})

/** Monta a página com o status e as respostas do background escolhidas pelo teste. */
async function mount(
  status: BridgeStatus = { state: 'unpaired' },
  reply: Reply = () => undefined,
  extra: Pick<Parameters<typeof createOptionsUi>[1], 'themeTarget' | 'header'> = {},
) {
  const send = vi.fn(async (msg: PxaMessage) => (msg.type === 'pxa:bridge-status' ? status : reply(msg)))
  const storage = createProfileStorage(fakeBrowser.storage.local as never)
  ui = createOptionsUi(root, {
    send,
    onBroadcast: (cb) => {
      broadcast = cb
      return () => (broadcast = undefined)
    },
    storage,
    ...extra,
  })
  await ui.ready
  return { send, storage }
}

const q = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T & HTMLElement>(sel)!
/** Só o que está visível: o que a tela esconde (`hidden`) não conta. */
const byText = (sel: string, text: string) =>
  [...root.querySelectorAll<HTMLElement>(sel)].find((n) => n.textContent?.trim() === text && !n.closest('[hidden]'))!
const statusText = () => q('[data-pxa-status]').textContent ?? ''
const stored = async () => ((await fakeBrowser.storage.local.get(PROFILE_KEY))[PROFILE_KEY] ?? defaultProfile()) as Profile
const flush = () => new Promise((r) => setTimeout(r, 0))
const labeled = (text: string) => {
  const label = [...root.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith(text))!
  return (label.control ?? label.querySelector('input,select')) as HTMLInputElement & HTMLSelectElement
}

describe('options-ui', () => {
  test('CONF-01 renderiza as cinco seções', async () => {
    await mount()
    const headings = [...root.querySelectorAll('section > h2')].map((h) => h.textContent)
    expect(headings).toEqual(['Conexão MCP', 'Claude pode…', 'Sites liberados', 'Captura', 'Perfil'])
    expect(root.textContent).not.toMatch(/settings/i)
    expect(q('[data-pxa-status]').getAttribute('aria-live')).toBe('polite')
    expect(statusText()).toContain('Não pareado')
    expect(root.textContent).toContain('Abra o Claude Code e digite: /pxa:connect')
    expect(labeled('Porta').value).toBe('7357')
  })

  test('CONE-04 colar código e Parear chama pxa:bridge-pair e mostra Conectado; CONE-06 erro mostra a mensagem', async () => {
    let result: unknown = { ok: false, reason: 'expired' }
    const { send } = await mount({ state: 'unpaired' }, (msg) => (msg.type === 'pxa:bridge-pair' ? result : undefined))
    const code = labeled('Código')
    code.value = 'pxa-ab12'
    code.dispatchEvent(new Event('input'))
    expect(code.value).toBe('PXA-AB12') // maiúsculas automáticas
    byText('button', 'Parear').click()
    await flush()
    expect(send).toHaveBeenCalledWith({ type: 'pxa:bridge-pair', code: 'PXA-AB12' })
    expect(root.textContent).toContain(pairErrors().expired)
    expect(pairErrors().expired).toBe('Código expirado. Peça um novo ao Claude.')
    expect(statusText()).toContain('Não pareado')

    result = { ok: false, reason: 'no-server' }
    byText('button', 'Parear').click()
    await flush()
    expect(root.textContent).toContain('Nenhum servidor PxA respondeu na porta 7357. O Claude Code está aberto com o pxa-mcp?')

    result = { ok: true }
    send.mockImplementation(async (msg: PxaMessage) => (msg.type === 'pxa:bridge-status' ? { state: 'connected' } : result))
    byText('button', 'Parear').click()
    await flush()
    await flush()
    expect(statusText()).toContain('Conectado')
    expect(root.textContent).not.toContain('Nenhum servidor PxA respondeu')
    expect(byText('button', 'Parear')).toBeUndefined()
  })

  test('CONE-06 status sem pareamento com hint novo-codigo avisa que o pareamento anterior não vale', async () => {
    await mount({ state: 'unpaired', hint: 'novo-codigo' })
    expect(root.textContent).toContain('O pareamento anterior não vale mais. Peça um código novo ao Claude.')
  })

  test('CONE-07 desconectado mostra a contagem até reconectar e acompanha o broadcast', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    await mount({ state: 'disconnected', retryInMs: 4000, reason: 'server-gone' })
    expect(statusText()).toContain('Desconectado')
    expect(statusText()).toContain('em 4s')
    vi.advanceTimersByTime(1000)
    expect(statusText()).toContain('em 3s')
    broadcast!({ type: 'pxa:bridge-status-changed', status: { state: 'connecting' } })
    expect(statusText()).toContain('Conectando')
    broadcast!({ type: 'pxa:bridge-status-changed', status: { state: 'disconnected', reason: 'version' } })
    expect(root.textContent).toContain('Atualize o pxa-mcp e a extensão para a mesma versão')
  })

  test('CONE-09 Testar mostra o tempo ou que não há servidor', async () => {
    let probe: unknown = { ok: true, ms: 12 }
    const { send } = await mount({ state: 'connected' }, (msg) => (msg.type === 'pxa:bridge-probe' ? probe : undefined))
    byText('button', 'Testar').click()
    await flush()
    expect(send).toHaveBeenCalledWith({ type: 'pxa:bridge-probe' })
    expect(root.textContent).toContain('Servidor respondeu em 12 ms')
    probe = { ok: false }
    byText('button', 'Testar').click()
    await flush()
    expect(root.textContent).toContain('Nenhum servidor PxA na porta 7357')
  })

  test('CONE-01 Porta grava no Perfil; porta fora da faixa é recusada', async () => {
    await mount()
    const port = labeled('Porta')
    port.value = '80'
    port.dispatchEvent(new Event('change'))
    await flush()
    expect(root.textContent).toContain('Use uma porta entre 1024 e 65535')
    expect((await stored()).bridgePort).toBe(7357)
    port.value = '8123'
    port.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).bridgePort).toBe(8123)
    expect(root.textContent).not.toContain('Use uma porta entre 1024 e 65535')
  })

  test('CONE-08 Desconectar chama pxa:bridge-disconnect', async () => {
    const { send } = await mount({ state: 'connected' }, () => ({ ok: true }))
    expect(statusText()).toContain('Conectado')
    byText('button', 'Desconectar').click()
    await flush()
    expect(send).toHaveBeenCalledWith({ type: 'pxa:bridge-disconnect' })
    broadcast!({ type: 'pxa:bridge-status-changed', status: { state: 'unpaired' } })
    expect(statusText()).toContain('Não pareado')
    expect(byText('button', 'Desconectar')).toBeUndefined() // só pareado
  })

  test('CONE-12 status substituída mostra Reconectar, que chama pxa:bridge-reconnect', async () => {
    const { send } = await mount({ state: 'disconnected', reason: 'replaced' }, () => ({ ok: true }))
    expect(statusText()).toContain('Substituída por outro navegador')
    byText('button', 'Reconectar').click()
    await flush()
    expect(send).toHaveBeenCalledWith({ type: 'pxa:bridge-reconnect' })
    broadcast!({ type: 'pxa:bridge-status-changed', status: { state: 'connected' } })
    expect(byText('button', 'Reconectar')).toBeUndefined()
  })

  test('CONF-01 manifest tem options_ui com open_in_tab', () => {
    const html = readFileSync('entrypoints/options/index.html', 'utf8')
    expect(html).toContain('<meta name="manifest.open_in_tab" content="true" />')
    expect(html).toContain('<title>PxA Settings</title>') // IDIO-01: o título nasce em inglês; o main.ts troca pelo idioma do Perfil
    expect(readFileSync('scripts/check-manifest.mjs', 'utf8')).toContain('options_ui')
  })

  test('SITE-02 adicionar origem inválida mostra erro; válida entra normalizada; ✕ remove', async () => {
    await mount()
    const empty = () => byText('p', 'Todas as abas com o PxA ligado')
    expect(empty()).toBeDefined()
    const input = labeled('Origem')
    input.value = 'localhost'
    byText('button', 'Adicionar').click()
    await flush()
    expect(root.textContent).toContain('Use uma origem como http://localhost:3000')
    expect((await stored()).sites).toEqual([])

    input.value = 'http://localhost:3000/clientes?x=1'
    byText('button', 'Adicionar').click()
    await expect.poll(async () => (await stored()).sites).toEqual(['http://localhost:3000'])
    await expect.poll(() => root.querySelectorAll('[data-pxa-sites] li').length).toBe(1)
    expect(root.textContent).not.toContain('Use uma origem como')
    expect(empty()).toBeUndefined()
    expect(input.value).toBe('')

    root.querySelector<HTMLButtonElement>('button[aria-label="Remover http://localhost:3000"]')!.click()
    await expect.poll(async () => (await stored()).sites).toEqual([])
    await expect.poll(() => empty()).toBeDefined()
  })

  test('CONF-02 mudar checkbox grava no Perfil', async () => {
    await mount()
    for (const text of ['Destacar elemento', 'Resolver anotações', 'Print', 'CSS', 'Erros do console']) expect(labeled(text).checked).toBe(true)
    const toggle = (text: string) => {
      const box = labeled(text)
      box.checked = !box.checked
      box.dispatchEvent(new Event('change'))
    }
    toggle('Destacar elemento')
    await expect.poll(async () => (await stored()).claude).toEqual({ highlight: false, resolve: true, preview: true, variants: 4 })
    toggle('Print')
    toggle('Erros do console')
    await expect.poll(async () => (await stored()).capture).toEqual({ shot: false, css: true, errors: false, errorWindowMs: 60_000 })
    const win = labeled('Janela de erros')
    expect([...win.options].map((o) => o.textContent)).toEqual(['30 s', '1 min', '5 min'])
    win.value = '300000'
    win.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).capture.errorWindowMs).toBe(300_000)
    toggle('Som')
    await expect.poll(async () => (await stored()).sound).toBe(true)
  })

  test('SEGC-03 Pré-visualizar CSS em "Claude pode…": ligado por padrão, desligar grava no Perfil', async () => {
    await mount()
    const box = labeled('Pré-visualizar CSS')
    expect(box.closest('section')!.querySelector('h2')!.textContent).toBe('Claude pode…')
    expect(box.checked).toBe(true)
    box.checked = false
    box.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).claude.preview).toBe(false)
  })

  test('QTDE-02/GERA-01 Variantes padrão (2–4) em "Claude pode…" grava no Perfil e acompanha outra aba', async () => {
    await mount()
    const select = labeled('Variantes padrão')
    expect(select.closest('section')!.querySelector('h2')!.textContent).toBe('Claude pode…')
    expect([...select.options].map((o) => o.textContent)).toEqual(['2', '3', '4'])
    expect(select.value).toBe('4')
    select.value = '3'
    select.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).claude.variants).toBe(3)
    await fakeBrowser.storage.local.set({ [PROFILE_KEY]: { ...(await stored()), claude: { ...(await stored()).claude, variants: 4 } } })
    await expect.poll(() => select.value).toBe('4')
  })

  test('CONF-04 trocar tema aplica as variáveis na página', async () => {
    await mount()
    const html = document.documentElement
    const theme = labeled('Tema')
    expect([...theme.options].map((o) => o.textContent)).toEqual(['Padrão', 'Noite'])
    theme.value = 'noite'
    theme.dispatchEvent(new Event('change'))
    await expect.poll(async () => (await stored()).theme).toBe('noite')
    expect(html.style.getPropertyValue('--pxa-paper')).toBe('#1b1726')
    expect(html.dataset.pxaTheme).toBe('noite')
    // Outra aba (o Painel) troca o tema: a página acompanha.
    await fakeBrowser.storage.local.set({ [PROFILE_KEY]: { ...(await stored()), theme: 'padrao' } })
    await expect.poll(() => html.dataset.pxaTheme).toBe('padrao')
    expect(theme.value).toBe('padrao')
  })

  test('CONF-01 a página de opções continua com o cabeçalho e o tema no <html>', async () => {
    await mount()
    expect(q('h1').textContent).toBe('Configurações do PxA')
  })

  test('JANE-01 dentro da janela: sem cabeçalho próprio', async () => {
    await mount(undefined, undefined, { header: false })
    expect(root.querySelector('h1')).toBeNull()
    expect(root.querySelectorAll('section > h2')).toHaveLength(5)
  })

  test('JANE-05 com themeTarget o tema vai para o alvo, não para o <html>', async () => {
    const layer = document.createElement('div')
    await mount(undefined, undefined, { themeTarget: layer })
    const theme = labeled('Tema')
    theme.value = 'noite'
    theme.dispatchEvent(new Event('change'))
    expect(layer.dataset.pxaTheme).toBe('noite')
    expect(document.documentElement.dataset.pxaTheme).toBeUndefined()
    await expect.poll(async () => (await stored()).theme).toBe('noite')
    expect(document.documentElement.style.getPropertyValue('--pxa-paper')).toBe('')
  })

  test('JANE-03 dentro de um shadow root, a Porta em edição não é sobrescrita por outra aba', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const shadow = host.attachShadow({ mode: 'open' })
    root = document.createElement('div')
    shadow.append(root)
    await mount()
    const port = labeled('Porta')
    port.focus()
    expect(shadow.activeElement).toBe(port)
    port.value = '9'
    await fakeBrowser.storage.local.set({ [PROFILE_KEY]: { ...(await stored()), sound: true } })
    await expect.poll(async () => labeled('Som').checked).toBe(true)
    expect(port.value).toBe('9')
  })

  test('CONE-05 conectado: a instrução de pareamento some', async () => {
    await mount({ state: 'connected' })
    const intro = root.querySelector<HTMLElement>('.pxa-connect')!
    expect(intro.closest('[hidden]')).not.toBeNull()
    expect(root.querySelector('.pxa-install')!.closest('[hidden]')).not.toBeNull()
  })

  test('INST-01 sem pareamento: passo 1 mostra o comando de instalação do pacote pxa-mcp, com Copiar', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    await mount()
    const install = root.querySelector<HTMLElement>('.pxa-install')!
    expect(install.textContent).toContain('1. No terminal, cadastre o servidor do PxA no Claude Code (uma vez só):')
    expect(install.querySelector('code')!.textContent).toBe('claude mcp add pxa --scope user -- npx -y pxa-mcp')
    const copy = [...install.querySelectorAll('button')].find((b) => b.textContent === 'Copiar')!
    copy.click()
    await vi.waitFor(() => expect(copy.textContent).toBe('Copiado'))
    expect(writeText).toHaveBeenCalledWith('claude mcp add pxa --scope user -- npx -y pxa-mcp')
  })

  test('MODO-05/CONE-05 Conexão MCP não tem mais Modo de envio; uma instrução só, /pxa:connect, com o resto no ?', async () => {
    await mount()
    const section = root.querySelector('section[aria-labelledby="pxa-sec-conexaomcp"]')!
    expect(section.querySelector('[aria-label="Modo de envio"]')).toBeNull()
    expect(section.textContent).not.toContain('Modo de envio')
    const intro = section.querySelector<HTMLElement>('.pxa-connect')!
    expect(intro.querySelector('code')!.textContent).toBe('/pxa:connect')
    expect(section.querySelector('h3')).toBeNull()
    const tipless = intro.cloneNode(true) as HTMLElement
    tipless.querySelector('.pxa-tip')!.remove()
    expect(tipless.textContent).toBe('2. Abra o Claude Code e digite: /pxa:connect ?')
    // Texto longo no tooltip (pedido do dev): na tela, só a instrução e o ícone de ajuda.
    const help = section.querySelector<HTMLElement>('.pxa-help')!
    expect(help.tabIndex).toBe(0)
    // Tooltip próprio (o `title` nativo demora e não aparecia na janela do Painel): `role=tooltip`, ligado por aria-describedby.
    expect(help.hasAttribute('title')).toBe(false)
    const tip = section.querySelector<HTMLElement>(`#${help.getAttribute('aria-describedby')}`)!
    expect(tip.getAttribute('role')).toBe('tooltip')
    expect(tip.textContent).toContain('Copiar pedido')
    expect(tip.textContent).toContain('Claude MCP')
    expect(tip.textContent).toContain('/pxa:connect 7400')
    expect(tip.textContent).not.toContain('dangerously')
    expect(tip.textContent).toContain('Messages from your other sessions')
    expect(tip.querySelectorAll('.pxa-tip-line')).toHaveLength(5) // uma ideia por bloco
    expect(SETTINGS_CSS).toMatch(/\.pxa-page \.pxa-tip-line \{[^}]*display: block/)
    expect(help.getAttribute('aria-label')).toBe('Ajuda: como conectar ao Claude Code')
    // Escondido até passar o mouse ou focar o ?.
    expect(SETTINGS_CSS).toMatch(/\.pxa-page \.pxa-tip \{[^}]*display: none/)
    expect(SETTINGS_CSS).toMatch(/\.pxa-help:hover \+ \.pxa-tip, \.pxa-page \.pxa-help:focus-visible \+ \.pxa-tip \{[^}]*display: block/)
  })

  test('CONF-02 Claude pode…: uma permissão por linha', async () => {
    await mount()
    const checks = root.querySelector('section[aria-labelledby="pxa-sec-claudepode"] .pxa-checks')!
    expect(checks.classList.contains('pxa-checks--stack')).toBe(true)
    expect(checks.querySelectorAll('input[type="checkbox"]')).toHaveLength(3)
    expect(SETTINGS_CSS).toMatch(/\.pxa-checks--stack \{[^}]*flex-direction: column/)
  })
})

describe('options-ui em inglês', () => {
  beforeEach(() => setLocale('en'))
  afterEach(() => setLocale('pt'))

  test('IDIO-04 seções, status, rótulos e erros de pareamento em inglês', async () => {
    let result: unknown = { ok: false, reason: 'expired' }
    await mount({ state: 'unpaired' }, (msg) => (msg.type === 'pxa:bridge-pair' ? result : undefined))
    const headings = [...root.querySelectorAll('section > h2')].map((h) => h.textContent)
    expect(headings).toEqual(['MCP connection', 'Claude can…', 'Allowed sites', 'Capture', 'Profile'])
    expect(statusText()).toContain('Not paired')
    expect(root.textContent).toContain('Open Claude Code and type: /pxa:connect')
    expect(root.querySelector('h1')!.textContent).toBe('PxA Settings')
    expect(labeled('Port').value).toBe('7357')
    expect(labeled('Language').value).toBe('en')
    expect(root.querySelector('.pxa-help')!.getAttribute('aria-label')).toBe('Help: how to connect to Claude Code')
    expect(root.textContent).not.toMatch(/Conexão|Porta|Parear/)

    labeled('Code').value = 'PXA-AB12'
    byText('button', 'Pair').click()
    await flush()
    expect(pairErrors().expired).toBe('Code expired. Ask Claude for a new one.')
    expect(root.textContent).toContain('Code expired. Ask Claude for a new one.')
    result = { ok: false, reason: 'no-server' }
    byText('button', 'Pair').click()
    await flush()
    expect(root.textContent).toContain('No PxA server answered on port 7357. Is Claude Code open with pxa-mcp?')
  })

  test('IDIO-04 contagem de reconexão em inglês', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    await mount({ state: 'disconnected', retryInMs: 4000, reason: 'server-gone' })
    expect(statusText()).toContain('Disconnected · reconnecting in 4s')
  })
})
