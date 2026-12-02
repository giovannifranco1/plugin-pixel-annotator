import { isValidPort, MAX_PORT, MIN_PORT, normalizeOrigin } from '@/lib/bridge-protocol'
import type { BridgeStatus, PairResult, ProbeResult, PxaMessage } from '@/lib/messages'
import { toneOf } from '@/lib/bridge-client'
import { defaultProfile, ERROR_WINDOWS, type ErrorWindowMs, type Profile, type SendMode, type ThemeId } from '@/lib/profile'
import type { ProfileStorage } from '@/lib/profile-storage'
import { isVariantCount, VARIANT_COUNTS } from '@/lib/types'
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

/** CONE-06: motivo do `pair-error` → texto da tela. `no-server` depende da porta: `noServerText`. */
export const PAIR_ERRORS: Record<string, string> = {
  invalid: 'Código inválido.',
  expired: 'Código expirado. Peça um novo ao Claude.',
  used: 'Este código já foi usado. Peça um novo ao Claude.',
  locked: 'Muitas tentativas erradas. Peça um novo código ao Claude.',
}
const noServerText = (port: number) => `Nenhum servidor PxA respondeu na porta ${port}. O Claude Code está aberto com o pxa-mcp?`
const pairErrorText = (reason: string, port: number) =>
  reason === 'no-server' ? noServerText(port) : (PAIR_ERRORS[reason] ?? 'Não deu para parear. Peça um novo código ao Claude.')

/** Comando da sessão do Claude Code que recebe o canal do PxA (ENVI-01). */
export const CHANNEL_COMMAND = 'claude --dangerously-load-development-channels server:pxa'
const SEND_MODE_LABELS: Record<SendMode, string> = { copy: 'Copiar pedido', channel: 'Canal do Claude Code' }

const WINDOW_LABELS: Record<ErrorWindowMs, string> = { 30_000: '30 s', 60_000: '1 min', 300_000: '5 min' }
const SITE_ERROR = 'Use uma origem como http://localhost:3000'
const PORT_ERROR = `Use uma porta entre ${MIN_PORT} e ${MAX_PORT}`

/** Texto da bolinha de cada estado da ponte (a cor vem de `toneOf`). `secs`: segundos até a próxima tentativa. */
function statusText(s: BridgeStatus, secs: number | null): string {
  switch (s.state) {
    case 'connected': return 'Conectado'
    case 'connecting': return 'Conectando…'
    case 'unpaired': return 'Não pareado'
    case 'disconnected':
      if ('retryInMs' in s) return secs === null ? 'Desconectado' : `Desconectado · reconectando em ${secs}s`
      return s.reason === 'replaced' ? 'Substituída por outro navegador' : 'Versões diferentes'
  }
}

function checkbox(text: string, onToggle: (on: boolean) => void) {
  const input = el('input', { type: 'checkbox' })
  input.addEventListener('change', () => onToggle(input.checked))
  return { label: el('label', { className: 'pxa-check' }, input, text), input }
}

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

  const reconnectBtn = el('button', { type: 'button', className: 'pxa-primary' }, 'Reconectar')
  reconnectBtn.addEventListener('click', () => void deps.send({ type: 'pxa:bridge-reconnect' }).catch(() => {}))

  const pairIntro = el('p', {}, 'Peça ao Claude: “conecta no PxA”. Ele vai te mostrar um código.')
  const codeInput = el('input', { type: 'text', className: 'pxa-code', placeholder: 'PXA-XXXX', autocomplete: 'off', spellcheck: false })
  codeInput.addEventListener('input', () => {
    const at = codeInput.selectionStart
    codeInput.value = codeInput.value.toUpperCase()
    if (at !== null) codeInput.setSelectionRange(at, at)
  })
  const pairBtn = el('button', { type: 'submit', className: 'pxa-primary' }, 'Parear')
  const pairError = el('p', { className: 'pxa-error' })
  pairError.setAttribute('role', 'alert')
  const pairForm = el('form', { className: 'pxa-row' }, el('label', { className: 'pxa-grow' }, 'Código', codeInput), pairBtn)
  pairForm.addEventListener('submit', (ev) => {
    ev.preventDefault()
    void pair()
  })
  const pairBox = el('div', {}, pairIntro, pairForm, pairError)

  async function pair() {
    const code = codeInput.value.trim().toUpperCase()
    if (!code) {
      pairError.textContent = PAIR_ERRORS.invalid!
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
      portError.textContent = PORT_ERROR
      return
    }
    portError.textContent = ''
    void save((p) => (p.bridgePort === port ? p : { ...p, bridgePort: port }))
  })

  const probeBtn = el('button', { type: 'button' }, 'Testar')
  const probeResult = el('span', { className: 'pxa-note pxa-muted' })
  probeBtn.addEventListener('click', async () => {
    probeBtn.disabled = true
    probeResult.textContent = 'Testando…'
    const res = await ask<ProbeResult>({ type: 'pxa:bridge-probe' }, { ok: false })
    probeBtn.disabled = false
    if (destroyed) return
    probeResult.textContent = res.ok ? `Servidor respondeu em ${res.ms} ms` : `Nenhum servidor PxA na porta ${profile.bridgePort}`
  })

  const disconnectBtn = el('button', { type: 'button' }, 'Desconectar')
  disconnectBtn.addEventListener('click', () => void deps.send({ type: 'pxa:bridge-disconnect' }).then(refreshStatus, () => {}))

  // ENVI-01: o que o botão "Mandar pro Claude" do Painel faz.
  const sendModeName = `pxa-send-mode-${Math.random().toString(36).slice(2)}`
  const sendModeInputs = (Object.keys(SEND_MODE_LABELS) as SendMode[]).map((mode) => {
    const input = el('input', { type: 'radio', name: sendModeName, value: mode })
    input.addEventListener('change', () => {
      if (input.checked) void save((p) => (p.sendMode === mode ? p : { ...p, sendMode: mode }))
    })
    return { mode, input, label: el('label', {}, input, SEND_MODE_LABELS[mode]) }
  })
  const sendModeGroup = el('div', { className: 'pxa-radios' }, ...sendModeInputs.map((r) => r.label))
  sendModeGroup.setAttribute('role', 'radiogroup')
  sendModeGroup.setAttribute('aria-label', 'Modo de envio')
  const sendMode = el(
    'div',
    {},
    el('h3', {}, 'Modo de envio'),
    sendModeGroup,
    el('p', { className: 'pxa-muted' }, 'Copiar pedido: o botão copia um pedido pronto para colar no Claude Code. Funciona sempre, até sem a Ponte.'),
    el(
      'p',
      { className: 'pxa-muted' },
      'Canal do Claude Code: o pedido vai direto para a sessão, que começa a trabalhar sozinha. É prévia de pesquisa do Claude Code: ' +
        'abra a sessão com o comando abaixo (ele mostra um aviso em tela cheia). Em org Team/Enterprise, um Owner precisa ativar Channels. ' +
        'Sem o canal a mensagem some sem aviso.',
    ),
    el('code', {}, CHANNEL_COMMAND),
  )

  const connection = section(
    'Conexão MCP',
    statusBox,
    statusNote,
    el('div', { className: 'pxa-row' }, reconnectBtn),
    pairBox,
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, 'Porta', portInput), probeBtn, disconnectBtn, probeResult),
    portError,
    sendMode,
  )
  const reconnectRow = reconnectBtn.parentElement!

  // ── Claude pode… ───────────────────────────────────────────────────────────
  const highlight = checkbox('Destacar elemento', (on) => void save((p) => ({ ...p, claude: { ...p.claude, highlight: on } })))
  const resolve = checkbox('Resolver anotações', (on) => void save((p) => ({ ...p, claude: { ...p.claude, resolve: on } })))
  const preview = checkbox('Pré-visualizar CSS', (on) => void save((p) => ({ ...p, claude: { ...p.claude, preview: on } })))
  // QTDE-02/VARV-01: a quantidade de variantes que o Claude propõe (o editor de nota não tem seletor).
  const variantsSelect = el('select', {}, ...VARIANT_COUNTS.map((n) => el('option', { value: String(n) }, String(n))))
  variantsSelect.addEventListener('change', () => {
    const n = Number(variantsSelect.value)
    if (isVariantCount(n)) void save((p) => ({ ...p, claude: { ...p.claude, variants: n } }))
  })
  const claude = section(
    'Claude pode…',
    el('div', { className: 'pxa-checks' }, highlight.label, resolve.label, preview.label),
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, 'Variantes padrão', variantsSelect)),
  )

  // ── Sites liberados ────────────────────────────────────────────────────────
  const siteList = el('ul', { className: 'pxa-sites' })
  siteList.dataset.pxaSites = ''
  const siteEmpty = el('p', { className: 'pxa-muted' }, 'Todas as abas com o PxA ligado')
  const siteInput = el('input', { type: 'text', placeholder: 'http://localhost:3000', autocomplete: 'off', spellcheck: false })
  const siteError = el('p', { className: 'pxa-error' })
  siteError.setAttribute('role', 'alert')
  const siteForm = el('form', { className: 'pxa-row' }, el('label', { className: 'pxa-grow' }, 'Origem', siteInput), el('button', { type: 'submit' }, 'Adicionar'))
  siteForm.addEventListener('submit', (ev) => {
    ev.preventDefault()
    const origin = normalizeOrigin(siteInput.value)
    if (!origin) {
      siteError.textContent = SITE_ERROR
      return
    }
    siteError.textContent = ''
    siteInput.value = ''
    void save((p) => (p.sites.includes(origin) ? p : { ...p, sites: [...p.sites, origin] }))
  })
  const sites = section(
    'Sites liberados',
    el('p', { className: 'pxa-muted' }, 'Origens que o Claude pode ver. Lista vazia libera todas.'),
    siteList,
    siteEmpty,
    siteForm,
    siteError,
  )

  // ── Captura ────────────────────────────────────────────────────────────────
  const capture = (key: 'shot' | 'css' | 'errors') => (on: boolean) => void save((p) => ({ ...p, capture: { ...p.capture, [key]: on } }))
  const shot = checkbox('Print', capture('shot'))
  const css = checkbox('CSS', capture('css'))
  const errors = checkbox('Erros do console', capture('errors'))
  const windowSelect = el('select', {}, ...ERROR_WINDOWS.map((ms) => el('option', { value: String(ms) }, WINDOW_LABELS[ms])))
  windowSelect.addEventListener('change', () => {
    const ms = Number(windowSelect.value) as ErrorWindowMs
    void save((p) => ({ ...p, capture: { ...p.capture, errorWindowMs: ms } }))
  })
  const captureSec = section(
    'Captura',
    el('div', { className: 'pxa-checks' }, shot.label, css.label, errors.label),
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, 'Janela de erros', windowSelect)),
  )

  // ── Perfil ─────────────────────────────────────────────────────────────────
  const themeSelect = el('select', {}, ...THEMES.map((t) => el('option', { value: t.id }, t.label)))
  themeSelect.addEventListener('change', () => {
    const id = themeSelect.value as ThemeId
    applyTheme(themeTarget, id) // CONF-04: na hora, antes de gravar
    void save((p) => ({ ...p, theme: id }))
  })
  const sound = checkbox('Som', (on) => void save((p) => ({ ...p, sound: on })))
  const profileSec = section(
    'Perfil',
    el('div', { className: 'pxa-row' }, el('label', { className: 'pxa-field' }, 'Tema', themeSelect), sound.label),
  )

  const header = deps.header === false ? [] : [el('header', {}, pixelIcon(MASCOT.idle, 2, MASCOT_PALETTE), el('h1', {}, 'Configurações do PxA'))]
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
    for (const r of sendModeInputs) r.input.checked = r.mode === p.sendMode
    shot.input.checked = p.capture.shot
    css.input.checked = p.capture.css
    errors.input.checked = p.capture.errors
    windowSelect.value = String(p.capture.errorWindowMs)
    themeSelect.value = p.theme
    sound.input.checked = p.sound
    siteList.replaceChildren(
      ...p.sites.map((origin) => {
        const remove = el('button', { type: 'button', title: 'Remover' }, '✕')
        remove.setAttribute('aria-label', `Remover ${origin}`)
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
      ? 'Atualize o pxa-mcp e a extensão para a mesma versão.'
      : unpaired && s.hint === 'novo-codigo'
        ? 'O pareamento anterior não vale mais. Peça um código novo ao Claude.'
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
