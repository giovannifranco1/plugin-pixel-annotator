import { createStore, type AnnotationDraft, type AnnotationStore } from '@/lib/store'
import { locate, resolveAnnotation } from '@/lib/resolve'
import { categoryOf } from '@/lib/viewport'
import { BRIDGE_PORT, type BridgeSendResponse, type BridgeStatus, type PortLike, type PxaMessage } from '@/lib/messages'
import { hostOf, plural } from '@/lib/format'
import { readImportFile } from '@/lib/import'
import type { PageError } from '@/lib/types'
import { probeErrors } from './probe-client'
import { openDrawEditor } from './ui/draw-editor'
import { openPresentation } from './ui/presentation'
import { captureContext } from './capture'
import { createDefaultStyle } from './default-style'
import { copyMarkdown, exportZip } from './exporter'
import { installInterceptor } from './interceptor'
import { startTick } from './tick'
import { installUnloadGuard } from './unload-guard'
import { createRaioX, type RaioXDeps } from './raio-x'
import { createHost, type UiHost } from './ui/host'
import { createMarkers } from './ui/markers'
import { openNoteEditor } from './ui/note-editor'
import { createOverlay } from './ui/overlay'
import { createPanel } from './ui/panel'
import { createSending } from './ui/sending'
import { createFun } from './ui/fun'
import { createChangelog, type ChangelogDeps } from './ui/changelog'
import { createSettings } from './ui/settings'
import { defaultProfile, type Profile } from '@/lib/profile'
import { createProfileStorage, type ProfileStorage } from '@/lib/profile-storage'
import { showToast } from './ui/toast'
import { createBridgeLink, type BridgeLink, type BridgeLinkDeps } from './bridge-link'
import { createAskHighlight } from './ui/ask-highlight'
import { createPreviewSheet } from './preview-sheet'
import { createVariantPicker } from './ui/variant-picker'
import { isSent, pendingFollowUp, wantsVariants, wentToClaude, type VariantCount } from '@/lib/types'
import { createScanner } from './ui/scanner'
import { copyPrompt } from '@/lib/send-prompt'
import { MAX_SEND_IDS } from '@/lib/bridge-protocol'
import { defineMessages } from '@/lib/i18n'

const m = defineMessages(
  {
    followUpPlaceholder: (n: number) => `#${n}: what still isn't right?`,
    annotateFailed: 'Could not annotate',
    openingAnnotation: 'Opening the annotation page…',
    elementNotFound: 'element not found on this screen',
    nothingNew: 'Nothing new: these annotations are already here.',
    foreignOrigin: (host: string) => ` · annotations from ${host}`,
    imported: (n: number) => plural(n, 'annotation imported', 'annotations imported'),
    promptCopied: 'Request copied — paste it into Claude Code',
    promptCopyFailed: "Couldn't copy the request.",
    copyPrompt: 'Copy request',
    sent: "Sent to Claude. If nothing happens, open the session with the PxA channel or copy the request.",
    siteBlocked: 'This site is not in Allowed sites: nothing was sent to Claude.',
    bridgeDisconnected: 'The Bridge is not connected.',
  },
  {
    followUpPlaceholder: (n) => `#${n}: o que ainda não ficou bom?`,
    annotateFailed: 'Falha ao anotar',
    openingAnnotation: 'Abrindo a página da anotação…',
    elementNotFound: 'elemento não encontrado nesta tela',
    nothingNew: 'Nada novo: essas anotações já estão aqui.',
    foreignOrigin: (host) => ` · anotações de ${host}`,
    imported: (n) => plural(n, 'anotação importada', 'anotações importadas'),
    promptCopied: 'Pedido copiado — cole no Claude Code',
    promptCopyFailed: 'Não consegui copiar o pedido.',
    copyPrompt: 'Copiar pedido',
    sent: 'Enviado ao Claude. Se nada acontecer, abra a sessão com o canal do PxA ou copie o pedido.',
    siteBlocked: 'Este site não está nos Sites liberados: nada foi mandado ao Claude.',
    bridgeDisconnected: 'A Ponte não está conectada.',
  },
)

export type ControllerState = 'inactive' | 'active' | 'editing' | 'capturing' | 'presenting'

export interface ControllerDeps {
  ui?: UiHost
  store?: AnnotationStore
  capture?: (el: Element, note: string, settings: { shot: boolean; css: boolean }) => Promise<AnnotationDraft>
  raioX?: RaioXDeps
  /** Perfil (storage.local) compartilhado por Diversão, Changelog e Configurações. */
  profile?: ProfileStorage
  /** Changelog (NOVI): versão e texto. */
  changelog?: ChangelogDeps
  /** Aviso nativo de saída com algo não exportado. Desligado quando as anotações são salvas no site (PERS-01). */
  unloadGuard?: boolean
  /** Erros de console/rede do momento (ERRO-03); padrão: pedido ao probe. */
  errors?: (windowMs: number) => Promise<PageError[]>
  /** Ponte MCP (LER): mensagens ao background; padrão `browser.runtime`. */
  bridge?: Partial<Omit<BridgeLinkDeps, 'store'>>
}

const bridgeDefaults: Omit<BridgeLinkDeps, 'store' | 'onHighlight' | 'onPreview' | 'onVariants'> = {
  send: (msg) => browser.runtime.sendMessage(msg),
  connect: () => browser.runtime.connect({ name: BRIDGE_PORT }) as unknown as PortLike,
  alive: () => Boolean(browser.runtime?.id),
  listen(listener) {
    browser.runtime.onMessage.addListener(listener)
    return () => browser.runtime.onMessage.removeListener(listener)
  },
}

const FOCUS_HIGHLIGHT_MS = 1500
/** Chave (sessionStorage) com o id da anotação a refocar depois de navegar até a rota dela. */
const PENDING_FOCUS_KEY = 'pxa:pending-focus'
/** Após navegar, o elemento pode só existir depois da hidratação: tenta reencontrá-lo por até tanto tempo. */
const PENDING_FOCUS_TIMEOUT_MS = 8000
const PENDING_FOCUS_RETRY_MS = 150
/** Painel aberto cobriria a página no mobile: recolhe sozinho nessa categoria de tela. */
const isMobile = () => categoryOf(innerWidth) === 'mobile'

/**
 * Máquina de estados do Modo Anotação (ANOT-01..08). Anotações vivem no store (salvo no site pelo
 * index.ts, PERS-01); desativar o modo só esconde a UI (ANOT-02).
 * Os `if (state === X) state = 'active'` são compare-and-set: um callback tardio (captura ou
 * editor fechado pelo toggle) não reativa o modo depois de desligado.
 */
export function createController(deps: ControllerDeps = {}) {
  const ui = deps.ui ?? createHost()
  // IDIO-03: store e Perfil sobrevivem ao controller (a troca de idioma remonta com os mesmos). Toda assinatura
  // feita através deles fica anotada e sai no `destroy()`, sem cada módulo precisar devolver o desligador.
  const disposers: Array<() => void> = []
  const track = <T extends object, K extends keyof T>(target: T, method: K): T =>
    new Proxy(target, {
      get: (t, key) =>
        key === method
          ? (...args: unknown[]) => {
              const unsubscribe = (Reflect.get(t, key) as (...a: unknown[]) => () => void).apply(t, args)
              // Quem desliga antes (o `deactivate`) também sai da lista: ligar/desligar não acumula.
              const off = () => {
                disposers.splice(disposers.indexOf(off) >>> 0, 1)
                unsubscribe()
              }
              disposers.push(off)
              return off
            }
          : Reflect.get(t, key),
    })
  const store = track(deps.store ?? createStore(), 'subscribe')
  const defaultStyle = createDefaultStyle(ui)
  const capture = deps.capture ?? ((el: Element, note: string, settings) => captureContext(el, note, { ui, defaultStyle, settings }))
  const overlay = createOverlay(ui)
  /** ENVI-06: mandadas que ainda não voltaram do Claude (três pontos pulando no lugar da seta). */
  const sending = createSending(store)
  const markers = createMarkers(ui, store, { onResend: (id) => resendWithFollowUp(id) })
  const askHighlight = createAskHighlight(ui, store)
  /** Scanner "Claude trabalhando" (SCAN-01..04); "gerando N variantes" com a quantidade efetiva (VARV-01). */
  const scanner = createScanner(ui, store, { requested: (id) => requestedOf(id) })
  /** Uma Prévia por aba (PREV-05) e o Seletor de variantes que a aplica (PREV-01, VARI-01). */
  const previewSheet = createPreviewSheet()
  const picker = createVariantPicker(ui, previewSheet)
  // PREV-06: a Prévia mantida sai quando a mudança entra no código (o Claude resolveu a anotação dela, ou qualquer uma
  // se a Prévia é só de seletor) ou quando a anotação dela some. Sem botão Remover prévia (pedido do dev).
  let resolvedIds = new Set(store.list().flatMap((a) => (a.resolution ? [a.id] : [])))
  store.subscribe(() => {
    const now = store.list().flatMap((a) => (a.resolution ? [a.id] : []))
    const fresh = now.filter((id) => !resolvedIds.has(id))
    resolvedIds = new Set(now)
    const kept = previewSheet.kept()
    if (!kept) return
    const id = kept.annotationId
    if (id === undefined ? fresh.length > 0 : fresh.includes(id) || !store.get(id)) previewSheet.clear()
  })
  const requestErrors = deps.errors ?? probeErrors
  /** Captura do Perfil (CAPT-01/02): lida na ativação e atualizada por onChange, sem ler o storage a cada clique. */
  let captureCfg: Profile['capture'] = defaultProfile().capture
  /** Variantes padrão do Perfil (QTDE-02, VARV-01): quantas o Claude propõe quando a anotação pede (GERA-01). */
  let defaultVariants: VariantCount = defaultProfile().claude.variants
  /** Modo Claude MCP (MODO-01): o editor de nota mostra o brilho de Gerar variantes (GERA-03). */
  let claudeMode = false
  /** GERA-01: com "Gerar variantes" ligado na anotação, a quantidade do Perfil; desligado, 1 (o Claude corrige direto). */
  const requestedOf = (id: string): VariantCount => {
    const a = store.get(id)
    return a && wantsVariants(a) ? defaultVariants : 1
  }
  /** GERA-01/03: liga ou desliga Gerar variantes na anotação (ligado = a quantidade do Perfil). */
  const setVariants = (id: string, on: boolean) => {
    const a = store.get(id)
    if (a && on !== wantsVariants(a)) store.update(id, { variantCount: on ? defaultVariants : undefined })
  }
  /** Onde o editor abre: no elemento, ou no canto de cima quando ele não está na tela. */
  const editorAnchor = (id: string) => resolveAnnotation(store, id)?.getBoundingClientRect() ?? new DOMRect(Math.max(8, innerWidth - 680), 80, 0, 0)
  const followUpPlaceholder = (n: number) => m('followUpPlaceholder')(n)
  const applyProfile = (p: Profile) => {
    captureCfg = p.capture
    if (defaultVariants !== p.claude.variants) {
      defaultVariants = p.claude.variants
      bridgeLink?.refresh() // o servidor lista a quantidade efetiva
    }
    const claude = p.workMode === 'claude' // MODO-01: Copiar esconde os controles do Claude
    claudeMode = claude
    markers.setClaudeMode(claude) // AJUS-01
    panel.setClaudeMode(claude) // MODO-02/03
    scanner.setHidden(!claude) // MODO-04
  }
  /** Status da Ponte visto pela aba (CONX-01): pedido ao ligar e atualizado pelo background. */
  const onStatus = (s: BridgeStatus) => panel.setBridge(s)
  /** Erros do momento, ou `undefined` (editor sem a seção) quando desligados no Perfil. */
  const recentErrors = (): Promise<PageError[]> | undefined =>
    captureCfg.errors ? requestErrors(captureCfg.errorWindowMs).catch(() => []) : undefined

  let state: ControllerState = 'inactive'
  let teardown: Array<() => void> = []
  let editor: { close(): void } | null = null // editor de nota, de Desenho ou a Apresentação
  let focusTimer: ReturnType<typeof setTimeout> | undefined
  let pendingFocusTimer: ReturnType<typeof setTimeout> | undefined
  /** Aba ligada na Ponte MCP: só existe com o modo ativo (LER-04). */
  let bridgeLink: BridgeLink | null = null

  /** Abre o editor de nota; `onSaved` decide o que fazer com a nota (e os erros que sobraram) confirmada. */
  function openEditor(
    anchor: DOMRect,
    initial: string | undefined,
    errors: PageError[] | Promise<PageError[]> | undefined,
    onSaved: (note: string, errors: PageError[] | undefined, variants: boolean | undefined) => void,
    variantsOn = false,
    placeholder?: string,
  ) {
    editor?.close()
    state = 'editing'
    editor = openNoteEditor(ui, {
      anchor,
      initial,
      errors,
      placeholder,
      ...(claudeMode && { variants: { on: variantsOn } }), // GERA-03: só no modo Claude MCP
      onCancel() {
        editor = null
        if (state === 'editing') state = 'active'
      },
      onSave(note, kept, variants) {
        editor = null
        onSaved(note, kept, variants)
      },
    })
  }

  function onPick(el: Element) {
    if (state !== 'active') return
    if (panel.closeMenu()) return // clique fora do menu aberto só fecha o menu
    if (raioX.pick()) return
    overlay.highlight(el)
    // Pedido no clique (não no Enter): o editor mostra os erros para o dev remover (ERRO-04).
    openEditor(el.getBoundingClientRect(), undefined, recentErrors(), (note, errors, variants) => void save(el, note, errors, variants))
  }

  /** Uma nota pré-preenchida (editável) para vários elementos: um print por elemento ao salvar (Raio-X). */
  function annotateElements(targets: Element[], note: string) {
    const first = targets[0]
    if (state !== 'active' || !first) return
    first.scrollIntoView({ block: 'center', inline: 'nearest' })
    overlay.highlight(first)
    // Os erros do momento valem para o lote todo, como numa anotação comum (ERRO-03/ERRO-04).
    openEditor(first.getBoundingClientRect(), note, recentErrors(), async (final, errors, variants) => {
      for (const t of targets) {
        if (state === 'inactive') break
        if (t.isConnected) await save(t, final, errors, variants)
      }
    })
  }

  async function save(el: Element, note: string, errors: PageError[] | undefined, variants?: boolean) {
    state = 'capturing'
    overlay.hide()
    try {
      store.add({ ...(await capture(el, note, captureCfg)), ...(errors && { errors }), ...(variants && { variantCount: defaultVariants }) }, el) // GERA-03
    } catch {
      showToast(ui, m('annotateFailed'))
    } finally {
      if (state === 'capturing') state = 'active'
    }
  }

  /** Rola até o elemento e o destaca por um instante (foco de uma anotação, PAIN-02). */
  function focusElement(el: Element) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
    overlay.highlight(el)
    clearTimeout(focusTimer)
    focusTimer = setTimeout(() => {
      if (overlay.current() === el && state === 'active') overlay.hide()
    }, FOCUS_HIGHLIGHT_MS)
  }

  /** Guarda o foco pendente e pede ao background para abrir a URL e reativar o PxA ao carregar. */
  function navigateToAnnotation(id: string, url: string) {
    try { sessionStorage.setItem(PENDING_FOCUS_KEY, id) } catch { /* sem sessionStorage: segue sem refoco */ }
    showToast(ui, m('openingAnnotation'))
    void Promise.resolve(browser.runtime.sendMessage({ type: 'pxa:navigate', url } satisfies PxaMessage)).catch(() => {})
  }

  /** Depois de navegar por uma anotação de outra rota: refoca quando o elemento aparecer (pode hidratar tarde). */
  function focusPendingAfterNavigation() {
    let id: string | null = null
    try { id = sessionStorage.getItem(PENDING_FOCUS_KEY) } catch { /* sem sessionStorage */ }
    if (!id) return
    try { sessionStorage.removeItem(PENDING_FOCUS_KEY) } catch { /* idem */ }
    if (!store.get(id)) return
    const target = id
    const started = Date.now()
    const attempt = () => {
      if (state !== 'active') return
      const el = resolveAnnotation(store, target)
      if (el) return focusElement(el)
      if (Date.now() - started >= PENDING_FOCUS_TIMEOUT_MS) return void showToast(ui, m('elementNotFound'))
      pendingFocusTimer = setTimeout(attempt, PENDING_FOCUS_RETRY_MS)
    }
    attempt()
  }

  const raioX = createRaioX(ui, { annotate: annotateElements, onToolsChange: () => panel.syncTools() }, deps.raioX)
  const panel = createPanel(ui, store, {
    onFocus(id) {
      const where = locate(store, id)
      if (where instanceof Element) return focusElement(where)
      // Anotação de outra rota: vai até a URL onde foi anotada e refoca quando a página carregar.
      const a = store.get(id)
      if (where === 'other-route' && a?.url && a.url !== location.href) return navigateToAnnotation(id, a.url)
      showToast(ui, m('elementNotFound'))
    },
    onEdit(id) {
      const a = store.get(id)
      if (!a || state !== 'active') return
      if (claudeMode && isSent(a)) return // AJUS-07: já foi pro Claude, não se edita
      // AJUS-06: com ajuste, o Editar mexe no último ajuste (o texto que vai pro Claude), não na nota original.
      const redo = a.followUps?.at(-1)
      openEditor(editorAnchor(id), redo ? redo.note : a.note, redo ? undefined : a.errors ?? [], (note, errors, variants) => {
        if (redo) store.editFollowUp(id, note)
        else store.update(id, { note, errors })
        // GERA-03: no Claude MCP o brilho do editor também liga/desliga; no Copiar o variantCount fica como está.
        if (variants !== undefined) setVariants(id, variants)
        if (state === 'editing') state = 'active'
      }, wantsVariants(a), redo ? followUpPlaceholder(a.number) : undefined)
    },
    onPresent,
    onDraw,
    onImport: (file) => void importZip(file),
    onDelete: (id) => store.remove(id),
    onExportZip: () => void exportZip(ui, store).then((ok) => ok && fun.exported('zip')),
    onCopyMarkdown: (ids) => void copyMarkdown(ui, store, ids).then((ok) => ok && fun.exported('markdown')),
    onClearAll: () => store.clear(),
    onChangelog: () => changelog.toggle(),
    onReopen(id) {
      if (store.reopen(id)) bridgeLink?.notifyReopen(id) // RESO-03: o Claude fica sabendo
    },
    onOptions: () => settings.open(), // JANE-01: janela na página; a aba de opções fica de reserva (JANE-06)
    preview: previewSheet, // PREV-05: o Painel redesenha quando a Prévia mantida muda
    onSend: (ids) => void sendToClaude(ids),
    working: scanner,
    onStopWorking: (id) => scanner.stop(id),
    onResend: (id) => resendWithFollowUp(id), // AJUS-04/05
    sending, // ENVI-06
    onToggleVariants(id) {
      const a = store.get(id)
      if (a) setVariants(id, !wantsVariants(a))
    },
  }, raioX.tools)

  // Um Perfil só para Diversão, Changelog e Configurações: as gravações entram na mesma fila e não se sobrepõem.
  const profile = track(deps.profile ?? createProfileStorage(), 'onChange')
  const fun = createFun(ui, store, panel.mount, { storage: profile })
  const changelog = createChangelog(ui, { ...deps.changelog, storage: profile, onNewsChange: (news) => panel.setNews(news) })
  const { send, listen } = { ...bridgeDefaults, ...deps.bridge }
  const settings = createSettings(ui, { send, listen, storage: profile })
  if (deps.unloadGuard ?? true) disposers.push(installUnloadGuard(store))

  /** Modo Apresentação (APRE-01..06): hover/clique de anotar ignoram estados fora de `active`. */
  function onPresent() {
    if (state !== 'active' || store.list().length === 0) return
    state = 'presenting'
    overlay.hide()
    editor = openPresentation(ui, store, {
      onClose() {
        editor = null
        if (state === 'presenting') state = 'active'
      },
    })
  }

  /** Editor de Desenho sobre o print (DESE-01..05). */
  function onDraw(id: string) {
    const a = store.get(id)
    if (!a?.shot || state !== 'active') return
    const back = () => {
      editor = null
      if (state === 'editing') state = 'active'
    }
    state = 'editing'
    editor = openDrawEditor(ui, {
      shot: a.shot,
      drawing: a.drawing,
      dpr: a.viewport.dpr,
      onCancel: back,
      onSave(drawing) {
        back()
        store.update(id, { drawing })
      },
    })
  }

  /** Importar .zip de outro PxA (IMPO-02..07). */
  async function importZip(file: File) {
    const result = await readImportFile(file)
    if (!result.ok) return showToast(ui, result.error, 5000)
    const added = store.importAnnotations(result.annotations, result.origin)
    if (added === 0) return showToast(ui, m('nothingNew'))
    const foreign = result.origin !== location.origin ? m('foreignOrigin')(hostOf(result.origin)) : '' // IMPO-04
    showToast(ui, `${m('imported')(added)}${foreign}`, foreign ? 5000 : 2500)
  }

  /** Copia o pedido (ENVI-03). Chamado direto do clique: o clipboard pede gesto do dev. */
  async function copyRequest(ids: readonly string[]) {
    const numbers = ids.flatMap((id) => store.get(id)?.number ?? [])
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível')
      await navigator.clipboard.writeText(copyPrompt(location.origin, numbers))
      showToast(ui, m('promptCopied'), 3500)
    } catch {
      showToast(ui, m('promptCopyFailed'))
    }
  }

  /** Mandar pro Claude (ENVI-02..04/06, MODO-03): manda pela Ponte; o aviso oferece copiar o pedido (reserva). */
  async function sendToClaude(ids: string[]) {
    const known = ids.filter((id) => store.get(id))
    if (known.length === 0) return
    const link = bridgeLink
    if (!link) return // só há botão com o modo ativo, e o modo ativo tem a ligação
    // O roteador recusa mais de MAX_SEND_IDS por `send`: "Mandar abertas" vai em lotes (uma mensagem do canal cada).
    let res: BridgeSendResponse = { ok: true }
    sending.start(known) // ENVI-06: já no clique, para não mandar duas vezes
    for (let i = 0; i < known.length && res.ok; i += MAX_SEND_IDS) {
      const batch = known.slice(i, i + MAX_SEND_IDS)
      res = await link.sendToClaude(batch)
      if (!res.ok) for (const id of known.slice(i)) sending.stop(id) // não chegou: o botão volta
      if (res.ok) {
        store.markSent(batch) // AJUS-07: o que foi pro Claude não se edita mais
        scanner.start(...batch.filter(scans)) // SCAN-01/GERA-05: só as com variantes pedidas
      }
    }
    const copy = { label: m('copyPrompt'), run: () => void copyRequest(known) }
    if (res.ok) return showToast(ui, m('sent'), 8000, copy)
    if (res.error === 'site-blocked') return showToast(ui, m('siteBlocked'), 5000)
    showToast(ui, m('bridgeDisconnected'), 8000, copy)
  }

  /**
   * AJUS-01/02/09: balão do item (em toda anotação que já foi pro Claude) ou marcador verde da Resolvida (Claude MCP).
   * Com um ajuste ainda não mandado, o editor abre nele e salvar troca o texto. Senão abre vazio e o comentário vira um
   * ajuste por cima (reabre a Resolvida guardando o resumo do Claude). AJUS-08: nada vai sozinho pro Claude; a seta
   * volta e o dev manda por ela ou pelo Enviar pro Claude do rodapé.
   */
  function resendWithFollowUp(id: string) {
    const a = store.get(id)
    if (!a || !wentToClaude(a) || !claudeMode || state !== 'active') return
    if (panel.closeMenu()) return
    const pending = pendingFollowUp(a)?.note
    openEditor(editorAnchor(id), pending, undefined, (note, _errors, variants) => {
      if (state === 'editing') state = 'active'
      const current = store.get(id)
      if (!current || !(pending === undefined ? store.followUp(id, note) : store.editFollowUp(id, note))) return
      if (variants !== undefined) setVariants(id, variants)
      sending.stop(id) // texto novo ainda não mandado: a seta volta
      if (current.resolution) bridgeLink?.notifyReopen(id) // as outras abas e o servidor sabem que voltou a ficar aberta
    }, wantsVariants(a), followUpPlaceholder(a.number))
  }

  /** GERA-05: anotação comum só vai pro Claude (com o print), sem scanner; o scanner é das que pedem variantes. */
  const scans = (id: string): boolean => requestedOf(id) > 1

  /** Scanner segue o estado do Claude (SCAN-01/02/04/06): trabalhando varre, aguardando mostra a pergunta, parado apaga. */
  const onSignal: NonNullable<BridgeLinkDeps['onSignal']> = (id, { state, message }, from) => {
    if (state === 'parado') {
      // ENVI-08: janela aberta (variantes, Prévia, Destaque) só apaga o scanner; o Claude espera o dev e segue.
      if (from !== 'ui') sending.stop(id) // ENVI-06: o Claude largou a anotação
      return scanner.stop(id)
    }
    if (state === 'aguardando') sending.stop(id) // ENVI-06: a vez voltou ao dev (pode mandar de novo)
    if (state === 'trabalhando') sending.start([id]) // ENVI-08: o Claude pegou a anotação (mesmo sem o dev mandar)
    if (!scans(id)) return // GERA-05
    if (state === 'trabalhando') scanner.start(id)
    else scanner.wait(id, message)
  }

  /** Prévia do Claude (PREV-01/04): não grava nada na anotação; o selo Prévia segue o `onChange` da folha (PREV-05). */
  const onPreview: BridgeLinkDeps['onPreview'] = async (target, req) => {
    const answer = await picker.preview(target, req)
    // ENVI-08: o dev respondeu (OK, Cancelar ou Ajustar…): o Claude segue com a anotação, o loading fica.
    const answered = answer === 'manter' || answer === 'desfazer' || typeof answer === 'object'
    if (answered && req.annotationId !== undefined && store.get(req.annotationId)) sending.start([req.annotationId])
    return answer
  }

  /** Rodada de variantes (VARI-01, HIST-01): o desfecho, qualquer que seja, fica na anotação (e o Painel redesenha). */
  const onVariants: BridgeLinkDeps['onVariants'] = async (target, { id, variants, recommended }, opened) => {
    const requested = requestedOf(id)
    // FILA-01: com outra rodada aberta, esta espera a vez; o scanner mostra "Variantes na fila" até abrir.
    const outcome = await picker.variants(
      target,
      { variants, requested, annotationId: id, recommended, number: store.get(id)?.number },
      { onOpen: opened, onQueue: () => scanner.queue(id) },
    )
    store.addRound(id, { requested, variants, outcome })
    // ENVI-06: sem escolha (original, cancelou, sem resposta) o Claude não mexe nela: o botão volta.
    // ENVI-08: com escolha (ou regerar) o Claude vai trabalhar nela: o loading liga, mesmo se não estava.
    if (outcome.kind === 'escolhida' || outcome.kind === 'regerar') sending.start([id])
    else sending.stop(id)
    return outcome
  }

  function activate() {
    state = 'active'
    panel.show()
    panel.autoCollapse(isMobile())
    focusPendingAfterNavigation() // reativado após navegar por uma anotação: refoca o elemento
    void profile.load().then(applyProfile, () => {})
    bridgeLink = createBridgeLink({ ...bridgeDefaults, onHighlight: askHighlight.ask, onPreview, onVariants, onStatus, onSignal, requested: requestedOf, ...deps.bridge, store })
    teardown = [
      () => {
        askHighlight.dismiss() // responde `dispensado` antes de desligar a ponte
        picker.dismiss()
        previewSheet.clear() // PREV-05: a Prévia mantida sai ao desligar
        scanner.stopAll() // SCAN-02
        sending.stopAll() // ENVI-06
        bridgeLink?.destroy()
        bridgeLink = null
        onStatus({ state: 'unpaired' }) // ao religar, o status é pedido de novo
      }, // criado antes do interceptor (usedAt no pointerdown)
      profile.onChange(applyProfile),
      fun.activate(), // antes do interceptor: ele interrompe os eventos na captura em window
      installInterceptor(ui, {
        onHover: (el) => { if (state === 'active') overlay.highlight(el) },
        onPick,
      }),
      startTick(() => {
        panel.autoCollapse(isMobile())
        // Todas as leituras de layout primeiro, depois todas as escritas: no máximo um layout por frame.
        const writes = [overlay.measure(), markers.measure(), raioX.measure(), askHighlight.measure(), scanner.measure()]
        for (const write of writes) write()
        previewSheet.ensure() // a página pode ter reatribuído `adoptedStyleSheets`
      }),
      () => clearTimeout(focusTimer),
      () => clearTimeout(pendingFocusTimer),
    ]
  }

  function deactivate() {
    state = 'inactive'
    editor?.close()
    editor = null
    for (const undo of teardown.splice(0)) undo()
    raioX.reset()
    changelog.hide()
    settings.hide() // JANE-09
    overlay.hide()
    markers.hideAll()
    panel.hide()
  }

  return {
    toggle() {
      if (state === 'inactive') activate()
      else deactivate()
    },
    isActive: () => state !== 'inactive',
    state: () => state,
    store,
    /** IDIO-03: a janela de Configurações está aberta (para reabrir depois de remontar no idioma novo). */
    settingsOpen: () => settings.isOpen(),
    openSettings: () => settings.open(),
    /** VIVA-02: script órfão (extensão recarregada): desliga o modo e tira a UI da página, sem volta. */
    destroy() {
      if (state !== 'inactive') deactivate()
      ui.host.remove()
      for (const off of disposers.splice(0)) off()
    },
  }
}
