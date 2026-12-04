import { isValidPort, MAX_PORT, MIN_PORT, normalizeOrigin } from '@/lib/bridge-protocol'
import type { BridgeStatus, PairResult, ProbeResult, PxaMessage } from '@/lib/messages'
import { toneOf } from '@/lib/bridge-client'
import { defaultProfile, ERROR_WINDOWS, type ErrorWindowMs, type Profile, type ThemeId } from '@/lib/profile'
import type { ProfileStorage } from '@/lib/profile-storage'
import { defineMessages, LOCALE_LABELS, LOCALES, type Locale } from '@/lib/i18n'
import { DEFAULT_VARIANT_COUNTS, isVariantCount } from '@/lib/types'
import { el } from '../annotator.content/ui/dom'
import { pixelIcon } from '../annotator.content/ui/icons'
import { MASCOT, MASCOT_PALETTE } from '../annotator.content/ui/mascot'
import { applyTheme, THEMES } from '../annotator.content/ui/themes'

export interface OptionsDeps {
  /** `runtime.sendMessage` para o background. */
  send: (msg: PxaMessage) => Promise<unknown>
  /** Mensagens do background (`pxa:bridge-status-changed`); devolve o desligador. */
  onBroadcast: (cb: (msg: PxaMessage) => void) => () => void
  storage: ProfileStorage
  /** Onde aplicar o tema: o `<html>` da página de opções (padrão) ou o layer do PxA na janela (JANE-05). */
  themeTarget?: HTMLElement
  /** Cabeçalho com mascote e título; a janela na página tem o seu próprio (JANE-01). Padrão: `true`. */
  header?: boolean
}

const m = defineMessages(
  {
    pairInvalid: 'Invalid code.',
    pairExpired: 'Code expired. Ask Claude for a new one.',
    pairUsed: 'This code was already used. Ask Claude for a new one.',
    pairLocked: 'Too many wrong attempts. Ask Claude for a new code.',
    pairFailed: "Couldn't pair. Ask Claude for a new code.",
    noServer: (port: number) => `No PxA server answered on port ${port}. Is Claude Code open with pxa-mcp?`,
    siteError: 'Use an origin like http://localhost:3000',
    portError: (min: number, max: number) => `Use a port between ${min} and ${max}`,
    connected: 'Connected',
    connecting: 'Connecting…',
    unpaired: 'Not paired',
    disconnected: 'Disconnected',
    reconnectingIn: (secs: number) => `Disconnected · reconnecting in ${secs}s`,
    replaced: 'Replaced by another browser',
    versionMismatch: 'Version mismatch',
    reconnect: 'Reconnect',
    help1: '/pxa:connect shows a code: paste it below and click Pair.',
    help2: 'Then, in the Panel, pick the Claude MCP mode: Send to Claude sends your annotations straight to that Claude Code session.',
    help3: 'Stuck waiting for approval? In Claude Code, open /config and set "Messages from your other sessions" to accept.',
    help4: 'Nothing arrived? Use Copy request in the notice and paste it into Claude.',
    help5: 'Using another port? Type /pxa:connect 7400 (for example) and enter the same number in Port.',
    helpLabel: 'Help: how to connect to Claude Code',
    copy: 'Copy',
    copyTitle: 'Copy the command to paste in the terminal',
    copied: 'Copied',
    copyByHand: 'Copy it manually',
    installStep: '1. In the terminal, register the PxA server in Claude Code (only once):',
    pairStep: '2. Open Claude Code and type: ',
    pair: 'Pair',
    code: 'Code',
    test: 'Test',
    testing: 'Testing…',
    probeOk: (ms: number) => `Server answered in ${ms} ms`,
    probeFail: (port: number) => `No PxA server on port ${port}`,
    disconnect: 'Disconnect',
    secConnection: 'MCP connection',
    port: 'Port',
    secClaude: 'Claude can…',
    highlight: 'Highlight element',
    resolve: 'Resolve annotations',
    preview: 'Preview CSS',
    defaultVariants: 'Default variants',
    allTabs: 'All tabs with PxA on',
    origin: 'Origin',
    add: 'Add',
    secSites: 'Allowed sites',
    sitesNote: 'Origins Claude can see. An empty list allows all of them.',
    shot: 'Screenshot',
    consoleErrors: 'Console errors',
    secCapture: 'Capture',
    errorWindow: 'Error window',
    theme: 'Theme',
    sound: 'Sound',
    language: 'Language',
    secProfile: 'Profile',
    title: 'PxA Settings',
    remove: 'Remove',
    removeOrigin: (origin: string) => `Remove ${origin}`,
    versionNote: 'Update pxa-mcp and the extension to the same version.',
    newCodeNote: 'The previous pairing is no longer valid. Ask Claude for a new code.',
  },
  {
    pairInvalid: 'Código inválido.',
    pairExpired: 'Código expirado. Peça um novo ao Claude.',
    pairUsed: 'Este código já foi usado. Peça um novo ao Claude.',
    pairLocked: 'Muitas tentativas erradas. Peça um novo código ao Claude.',
    pairFailed: 'Não deu para parear. Peça um novo código ao Claude.',
    noServer: (port) => `Nenhum servidor PxA respondeu na porta ${port}. O Claude Code está aberto com o pxa-mcp?`,
    siteError: 'Use uma origem como http://localhost:3000',
    portError: (min, max) => `Use uma porta entre ${min} e ${max}`,
    connected: 'Conectado',
    connecting: 'Conectando…',
    unpaired: 'Não pareado',
    disconnected: 'Desconectado',
    reconnectingIn: (secs) => `Desconectado · reconectando em ${secs}s`,
    replaced: 'Substituída por outro navegador',
    versionMismatch: 'Versões diferentes',
    reconnect: 'Reconectar',
    help1: 'O /pxa:connect mostra um código: cole aqui embaixo e clique em Parear.',
    help2: 'Depois, no Painel, escolha o modo Claude MCP: Enviar pro Claude manda as anotações direto para essa sessão do Claude Code.',
    help3: 'Ficou esperando aprovação? No Claude Code, abra /config e deixe "Messages from your other sessions" em accept.',
    help4: 'Não chegou nada? Use Copiar pedido no aviso e cole no Claude.',
    help5: 'Usa outra porta? Digite /pxa:connect 7400 (por exemplo) e coloque o mesmo número em Porta.',
    helpLabel: 'Ajuda: como conectar ao Claude Code',
    copy: 'Copiar',
    copyTitle: 'Copiar o comando para colar no terminal',
    copied: 'Copiado',
    copyByHand: 'Copie à mão',
    installStep: '1. No terminal, cadastre o servidor do PxA no Claude Code (uma vez só):',
    pairStep: '2. Abra o Claude Code e digite: ',
    pair: 'Parear',
    code: 'Código',
    test: 'Testar',
    testing: 'Testando…',
    probeOk: (ms) => `Servidor respondeu em ${ms} ms`,
    probeFail: (port) => `Nenhum servidor PxA na porta ${port}`,
    disconnect: 'Desconectar',
    secConnection: 'Conexão MCP',
    port: 'Porta',
    secClaude: 'Claude pode…',
    highlight: 'Destacar elemento',
    resolve: 'Resolver anotações',
    preview: 'Pré-visualizar CSS',
    defaultVariants: 'Variantes padrão',
    allTabs: 'Todas as abas com o PxA ligado',
    origin: 'Origem',
    add: 'Adicionar',
    secSites: 'Sites liberados',
    sitesNote: 'Origens que o Claude pode ver. Lista vazia libera todas.',
    shot: 'Print',
    consoleErrors: 'Erros do console',
    secCapture: 'Captura',
    errorWindow: 'Janela de erros',
    theme: 'Tema',
    sound: 'Som',
    language: 'Idioma',
    secProfile: 'Perfil',
    title: 'Configurações do PxA',
    remove: 'Remover',
    removeOrigin: (origin) => `Remover ${origin}`,
    versionNote: 'Atualize o pxa-mcp e a extensão para a mesma versão.',
    newCodeNote: 'O pareamento anterior não vale mais. Peça um código novo ao Claude.',
  },
)

/** CONE-06: motivo do `pair-error` → texto da tela, no idioma atual. `no-server` depende da porta: `pairErrorText`. */
export function pairErrors(): Record<string, string> {
  return { invalid: m('pairInvalid'), expired: m('pairExpired'), used: m('pairUsed'), locked: m('pairLocked') }
}
const pairErrorText = (reason: string, port: number) =>
  reason === 'no-server' ? m('noServer')(port) : (pairErrors()[reason] ?? m('pairFailed'))

/** Comando do Claude Code que gera o código de pareamento (prompt `connect` do pxa-mcp, CONE-06). */
export const CONNECT_COMMAND = '/pxa:connect'
/** INST-01: cadastro do servidor no Claude Code, uma vez, valendo em todos os projetos (pacote `pxa-mcp` do npm). */
export const INSTALL_COMMAND = 'claude mcp add pxa --scope user -- npx -y pxa-mcp'

const WINDOW_LABELS: Record<ErrorWindowMs, string> = { 30_000: '30 s', 60_000: '1 min', 300_000: '5 min' }

/** Texto da bolinha de cada estado da ponte (a cor vem de `toneOf`). `secs`: segundos até a próxima tentativa. */
function statusText(s: BridgeStatus, secs: number | null): string {
  switch (s.state) {
    case 'connected': return m('connected')
    case 'connecting': return m('connecting')
    case 'unpaired': return m('unpaired')
    case 'disconnected':
      if ('retryInMs' in s) return secs === null ? m('disconnected') : m('reconnectingIn')(secs)
      return s.reason === 'replaced' ? m('replaced') : m('versionMismatch')
  }
}

function checkbox(text: string, onToggle: (on: boolean) => void) {
  const input = el('input', { type: 'checkbox' })
  input.addEventListener('change', () => onToggle(input.checked))
  return { label: el('label', { className: 'pxa-check' }, input, text), input }
}

/** Nome da tela, também usado na janela da página (JANE-01) e no `<title>` da página de opções. */
export const settingsTitle = (): string => m('title')

function section(title: string, ...children: Node[]) {
  const id = `pxa-sec-${title.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase()}`
  const h2 = el('h2', { id }, title)
  const node = el('section', {}, h2, ...children)
  node.setAttribute('aria-labelledby', id)
  return node
}

/**
 * Página de Configurações (CONF-01..04): Conexão MCP, Claude pode…, Sites liberados, Captura e Perfil.
 * Toda mudança grava no Perfil na hora (CONF-02); o status da ponte vem do background.
 */
export function createOptionsUi(root: HTMLElement, deps: OptionsDeps) {
  const themeTarget = deps.themeTarget ?? document.documentElement
  let profile: Profile = defaultProfile()
  let status: BridgeStatus = { state: 'unpaired' }
  let retryAt: number | null = null
  let ticker: ReturnType<typeof setInterval> | undefined
  let destroyed = false

  /** Pede ao background; sem resposta (ou com erro), vale o `fallback`. */
  async function ask<T>(msg: PxaMessage, fallback: T): Promise<T> {
    try {
      return ((await deps.send(msg)) as T | undefined) ?? fallback
    } catch {
      return fallback
    }
  }

  const save = (fn: (p: Profile) => Profile) =>
    deps.storage.update(fn).then((p) => {
      if (!destroyed) render(p)
    })

  // ── Conexão MCP ────────────────────────────────────────────────────────────
  const dot = el('span', { className: 'pxa-dot' })
  const statusLabel = el('span')
  const statusBox = el('div', { className: 'pxa-status' }, dot, statusLabel)
  statusBox.dataset.pxaStatus = ''
  statusBox.setAttribute('role', 'status')
  statusBox.setAttribute('aria-live', 'polite')
  const statusNote = el('p', { className: 'pxa-note pxa-muted' })

  const reconnectBtn = el('button', { type: 'button', className: 'pxa-primary' }, m('reconnect'))
  reconnectBtn.addEventListener('click', () => void deps.send({ type: 'pxa:bridge-reconnect' }).catch(() => {}))

  // CONE-05: uma instrução só, e só enquanto não pareado (some com o pairBox); o resto fica no ? (MODO-05).
  // Uma ideia por bloco (`.pxa-tip-line`): o texto corrido era difícil de entender.
  const CONNECT_HELP = [m('help1'), m('help2'), m('help3'), m('help4'), m('help5')]
  // Tooltip próprio: o `title` nativo demora e não aparecia na janela de Configurações do Painel.
  const help = el('span', { className: 'pxa-help', tabIndex: 0, textContent: '?' })
  help.setAttribute('aria-label', m('helpLabel'))
  help.setAttribute('aria-describedby', 'pxa-channel-tip')
  // O espaço entre os blocos mantém as frases separadas para o leitor de tela.
  const tip = el('span', { className: 'pxa-tip', id: 'pxa-channel-tip' }, ...CONNECT_HELP.flatMap((t, i) => [...(i ? [' '] : []), el('span', { className: 'pxa-tip-line' }, t)]))
  tip.setAttribute('role', 'tooltip')
  // INST-01: antes do /pxa:connect, o cadastro do servidor (uma vez), com Copiar.
  const copyInstall = el('button', { type: 'button', textContent: m('copy'), title: m('copyTitle') })
  copyInstall.addEventListener('click', () => {
    void navigator.clipboard?.writeText(INSTALL_COMMAND).then(
      () => { copyInstall.textContent = m('copied') },
      () => { copyInstall.textContent = m('copyByHand') },
    )
  })
  const installIntro = el('div', { className: 'pxa-install' },
    el('p', { textContent: m('installStep') }),
    el('div', { className: 'pxa-row' }, el('code', { className: 'pxa-install-cmd' }, INSTALL_COMMAND), copyInstall),
  )
  const pairIntro = el('p', { className: 'pxa-connect' }, m('pairStep'), el('span', { className: 'pxa-nowrap' }, el('code', {}, CONNECT_COMMAND), ' ', help, tip))
  const codeInput = el('input', { type: 'text', className: 'pxa-code', placeholder: 'PXA-XXXX', autocomplete: 'off', spellcheck: false })
  codeInput.addEventListener('input', () => {
    const at = codeInput.selectionStart
    codeInput.value = codeInput.value.toUpperCase()
    if (at !== null) codeInput.setSelectionRange(at, at)
  })
  const pairBtn = el('button', { type: 'submit', className: 'pxa-primary' }, m('pair'))
  const pairError = el('p', { className: 'pxa-error' })
  pairError.setAttribute('role', 'alert')
  const pairForm = el('form', { className: 'pxa-row' }, el('label', { className: 'pxa-grow' }, el('span', { className: 'pxa-field-label' }, m('code')), codeInput), pairBtn)
  pairForm.addEventListener('submit', (ev) => {
    ev.preventDefault()
    void pair()
  })
  const pairBox = el('div', {}, installIntro, pairIntro, pairForm, pairError)

  async function pair() {
    const code = codeInput.value.trim().toUpperCase()
    if (!code) {
      pairError.textContent = m('pairInvalid')
      return
    }
    pairBtn.disabled = true
    pairError.textContent = ''
    const res = await ask<PairResult>({ type: 'pxa:bridge-pair', code }, { ok: false, reason: 'no-server' })
    pairBtn.disabled = false
    if (destroyed) return
    if (!res.ok) {
      pairError.textContent = pairErrorText(res.reason, profile.bridgePort)
      return
    }
    codeInput.value = ''
    await refreshStatus()
  }

  const portInput = el('input', { type: 'number', min: String(MIN_PORT), max: String(MAX_PORT), step: '1' })
  const portError = el('p', { className: 'pxa-error' })
  portError.setAttribute('role', 'alert')
  portInput.addEventListener('change', () => {
    const port = Number(portInput.value)
    if (!isValidPort(port)) {
      portError.textContent = m('portError')(MIN_PORT, MAX_PORT)
      return
    }
    portError.textContent = ''
    void save((p) => (p.bridgePort === port ? p : { ...p, bridgePort: port }))
  })

  const probeBtn = el('button', { type: 'button' }, m('test'))
  const probeResult = el('span', { className: 'pxa-note pxa-muted' })
  probeBtn.addEventListener('click', async () => {
    probeBtn.disabled = true
    probeResult.textContent = m('testing')
    const res = await ask<ProbeResult>({ type: 'pxa:bridge-probe' }, { ok: false })
    probeBtn.disabled = false
    if (destroyed) return
    probeResult.textContent = res.ok ? m('probeOk')(res.ms) : m('probeFail')(profile.bridgePort)
  })

  const disconnectBtn = el('button', { type: 'button' }, m('disconnect'))
  disconnectBtn.addEventListener('click', () => void deps.send({ type: 'pxa:bridge-disconnect' }).then(refreshStatus, () => {}))

  const connection = section(
    m('secConnection'),
    statusBox,
    statusNote,
    el('div', { className: 'pxa-row' }, reconnectBtn),
    pairBox,
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, el('span', { className: 'pxa-field-label' }, m('port')), portInput), probeBtn, disconnectBtn, probeResult),
    portError,
  )
  const reconnectRow = reconnectBtn.parentElement!

  // ── Claude pode… ───────────────────────────────────────────────────────────
  const highlight = checkbox(m('highlight'), (on) => void save((p) => ({ ...p, claude: { ...p.claude, highlight: on } })))
  const resolve = checkbox(m('resolve'), (on) => void save((p) => ({ ...p, claude: { ...p.claude, resolve: on } })))
  const preview = checkbox(m('preview'), (on) => void save((p) => ({ ...p, claude: { ...p.claude, preview: on } })))
  // QTDE-02/GERA-01: quantas variantes o Claude propõe nas anotações com "Gerar variantes" ligado.
  const variantsSelect = el('select', {}, ...DEFAULT_VARIANT_COUNTS.map((n) => el('option', { value: String(n) }, String(n))))
  variantsSelect.addEventListener('change', () => {
    const n = Number(variantsSelect.value)
    if (isVariantCount(n)) void save((p) => ({ ...p, claude: { ...p.claude, variants: n } }))
  })
  const claude = section(
    m('secClaude'),
    // Uma permissão por linha (pedido do dev).
    el('div', { className: 'pxa-checks pxa-checks--stack' }, highlight.label, resolve.label, preview.label),
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, m('defaultVariants'), variantsSelect)),
  )

  // ── Sites liberados ────────────────────────────────────────────────────────
  const siteList = el('ul', { className: 'pxa-sites' })
  siteList.dataset.pxaSites = ''
  const siteEmpty = el('p', { className: 'pxa-muted' }, m('allTabs'))
  const siteInput = el('input', { type: 'text', placeholder: 'http://localhost:3000', autocomplete: 'off', spellcheck: false })
  const siteError = el('p', { className: 'pxa-error' })
  siteError.setAttribute('role', 'alert')
  const siteForm = el('form', { className: 'pxa-row' }, el('label', { className: 'pxa-grow' }, m('origin'), siteInput), el('button', { type: 'submit' }, m('add')))
  siteForm.addEventListener('submit', (ev) => {
    ev.preventDefault()
    const origin = normalizeOrigin(siteInput.value)
    if (!origin) {
      siteError.textContent = m('siteError')
      return
    }
    siteError.textContent = ''
    siteInput.value = ''
    void save((p) => (p.sites.includes(origin) ? p : { ...p, sites: [...p.sites, origin] }))
  })
  const sites = section(
    m('secSites'),
    el('p', { className: 'pxa-muted' }, m('sitesNote')),
    siteList,
    siteEmpty,
    siteForm,
    siteError,
  )

  // ── Captura ────────────────────────────────────────────────────────────────
  const capture = (key: 'shot' | 'css' | 'errors') => (on: boolean) => void save((p) => ({ ...p, capture: { ...p.capture, [key]: on } }))
  const shot = checkbox(m('shot'), capture('shot'))
  const css = checkbox('CSS', capture('css'))
  const errors = checkbox(m('consoleErrors'), capture('errors'))
  const windowSelect = el('select', {}, ...ERROR_WINDOWS.map((ms) => el('option', { value: String(ms) }, WINDOW_LABELS[ms])))
  windowSelect.addEventListener('change', () => {
    const ms = Number(windowSelect.value) as ErrorWindowMs
    void save((p) => ({ ...p, capture: { ...p.capture, errorWindowMs: ms } }))
  })
  const captureSec = section(
    m('secCapture'),
    el('div', { className: 'pxa-checks' }, shot.label, css.label, errors.label),
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, m('errorWindow'), windowSelect)),
  )

  // ── Perfil ─────────────────────────────────────────────────────────────────
  const themeSelect = el('select', {}, ...THEMES.map((t) => el('option', { value: t.id }, t.label)))
  themeSelect.addEventListener('change', () => {
    const id = themeSelect.value as ThemeId
    applyTheme(themeTarget, id) // CONF-04: na hora, antes de gravar
    void save((p) => ({ ...p, theme: id }))
  })
  const sound = checkbox(m('sound'), (on) => void save((p) => ({ ...p, sound: on })))
  // IDIO-02: cada idioma no próprio nome. Gravar dispara a troca: o PxA e esta tela se remontam no idioma novo.
  const localeSelect = el('select', {}, ...LOCALES.map((l) => el('option', { value: l }, LOCALE_LABELS[l])))
  localeSelect.addEventListener('change', () => {
    const locale = localeSelect.value as Locale
    void save((p) => ({ ...p, locale }))
  })
  const profileSec = section(
    m('secProfile'),
    // Rótulos em coluna fixa: os dois seletores alinham um embaixo do outro nos dois idiomas.
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, el('span', { className: 'pxa-field-label pxa-field-label-wide' }, m('theme')), themeSelect), sound.label),
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, el('span', { className: 'pxa-field-label pxa-field-label-wide' }, m('language')), localeSelect)),
  )

  const header = deps.header === false ? [] : [el('header', {}, pixelIcon(MASCOT.idle, 2, MASCOT_PALETTE), el('h1', {}, m('title')))]
  root.replaceChildren(el('main', { className: 'pxa-page' }, ...header, connection, claude, sites, captureSec, profileSec))

  // ── Render ─────────────────────────────────────────────────────────────────
  function render(p: Profile) {
    profile = p
    applyTheme(themeTarget, p.theme)
    // Na janela o foco fica no shadow root: `document.activeElement` seria o host do PxA.
    const focused = (portInput.getRootNode() as Document | ShadowRoot).activeElement
    if (focused !== portInput) portInput.value = String(p.bridgePort)
    highlight.input.checked = p.claude.highlight
    resolve.input.checked = p.claude.resolve
    preview.input.checked = p.claude.preview
    variantsSelect.value = String(p.claude.variants)
    shot.input.checked = p.capture.shot
    css.input.checked = p.capture.css
    errors.input.checked = p.capture.errors
    windowSelect.value = String(p.capture.errorWindowMs)
    themeSelect.value = p.theme
    localeSelect.value = p.locale
    sound.input.checked = p.sound
    siteList.replaceChildren(
      ...p.sites.map((origin) => {
        const remove = el('button', { type: 'button', title: m('remove') }, '✕')
        remove.setAttribute('aria-label', m('removeOrigin')(origin))
        remove.addEventListener('click', () => void save((q) => ({ ...q, sites: q.sites.filter((s) => s !== origin) })))
        return el('li', {}, el('span', {}, origin), remove)
      }),
    )
    siteList.hidden = p.sites.length === 0
    siteEmpty.hidden = p.sites.length > 0
  }

  function paintStatus() {
    const secs = retryAt === null ? null : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
    dot.dataset.tone = toneOf(status)
    statusLabel.textContent = statusText(status, secs)
  }

  function setStatus(s: BridgeStatus) {
    status = s
    clearInterval(ticker)
    ticker = undefined
    retryAt = s.state === 'disconnected' && 'retryInMs' in s ? Date.now() + s.retryInMs : null
    if (retryAt !== null) ticker = setInterval(paintStatus, 1000)
    paintStatus()

    const unpaired = s.state === 'unpaired'
    const replaced = s.state === 'disconnected' && 'reason' in s && s.reason === 'replaced'
    const version = s.state === 'disconnected' && 'reason' in s && s.reason === 'version'
    statusNote.textContent = version
      ? m('versionNote')
      : unpaired && s.hint === 'novo-codigo'
        ? m('newCodeNote')
        : ''
    reconnectRow.hidden = !replaced
    pairBox.hidden = !unpaired
    disconnectBtn.hidden = unpaired
    if (!unpaired) pairError.textContent = ''
  }

  async function refreshStatus() {
    try {
      const s = (await deps.send({ type: 'pxa:bridge-status' })) as BridgeStatus | undefined
      if (s && !destroyed) setStatus(s)
    } catch {
      // Background indisponível: fica o último status conhecido.
    }
  }

  const offBroadcast = deps.onBroadcast((msg) => {
    if (msg?.type === 'pxa:bridge-status-changed' && !destroyed) setStatus(msg.status)
  })
  const offProfile = deps.storage.onChange((p) => {
    if (!destroyed) render(p)
  })
  render(profile)
  setStatus(status)

  const ready = Promise.all([deps.storage.load().then((p) => !destroyed && render(p)), refreshStatus()]).then(() => {})

  return {
    ready,
    destroy() {
      destroyed = true
      clearInterval(ticker)
      offBroadcast()
      offProfile()
    },
  }
}
