import type { AnnotationStore } from '@/lib/store'
import type { BridgePingResponse, BridgeReqResponse, BridgeSendResponse, BridgeStatus, PxaMessage } from '@/lib/messages'
import { isClaudeState, isRecord, KEEPALIVE_MS, toBridgeAnnotation, type ClaudeState, type PreviewAnswer, type VariantsAnswer } from '@/lib/bridge-protocol'
import { checkPreviewCss, LABEL_MAX, MESSAGE_MAX, WHY_MAX } from '@/lib/css-guard'
import { findTarget, type TargetRef } from '@/lib/resolve'
import { isVariant, MAX_VARIANTS, type Annotation, type Variant, type VariantCount } from '@/lib/types'
import { displayShot } from '@/lib/export-names'
import { ownBytes } from '@/lib/import'
import { section, type PrintMode } from '@/lib/markdown'

/** LER-03 pede ≤ 1s; 150ms junta rajadas (vários `add` do Raio-X) num envio só. */
export const STATE_DEBOUNCE_MS = 150
/** Teto do print em base64 no `get` (design, "Tratamento de erros"). */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
/** Reduções pela metade antes de desistir da imagem. */
const MAX_SHRINKS = 6

export type MessageListener = (
  msg: PxaMessage,
  sender: unknown,
  sendResponse: (response: unknown) => void,
) => true | undefined

export interface BridgeLinkDeps {
  store: AnnotationStore
  /** `runtime.sendMessage` ao background. */
  send: (msg: PxaMessage) => Promise<unknown>
  /** Registra o listener de `runtime.onMessage`; devolve a remoção. */
  listen: (listener: MessageListener) => () => void
  /** Destaque (T13): devolve a resposta do dev. Args inválidos ou alvo ausente lançam na hora (sem abrir nada). */
  onHighlight: (args: unknown) => Promise<string>
  /** Prévia (PREV-01): args já validados e o elemento já achado. */
  onPreview: (target: Element, args: PreviewRequest) => Promise<PreviewAnswer>
  /** Variantes (VARI-01): args já validados e o elemento da anotação já achado. */
  onVariants: (target: Element, args: VariantsRequest) => Promise<VariantsAnswer>
  /** Status da Ponte: pedido ao ligar e a cada `pxa:bridge-status-changed` (VARV-01, CONX-01). */
  onStatus?: (status: BridgeStatus) => void
  /**
   * Estado do Claude numa anotação, deduzido de um pedido aceito pela aba (SCAN-01/02/04): `get` →
   * `trabalhando`; `resolve` (depois de dar certo) e `highlight`/`preview`/`variants` (quando a UI abre,
   * sem esperar o dev) → `parado`; `status` → o estado informado. Um pedido que falha não avisa.
   */
  onSignal?: (id: string, status: ClaudeStatus) => void
  /** Quantidade efetiva de variantes da anotação (VARV-01), vista no estado e no markdown do `get`. Sem o dep, a da anotação ou 1. */
  requested?: (id: string) => VariantCount
  now?: () => number
  /** Reduz o print pela metade (canvas); injetado porque o happy-dom não tem canvas. */
  shrink?: (png: Blob) => Promise<Blob>
  maxImageBytes?: number
}

/** `preview` validado: um alvo só (`annotationId` vence `selector`). */
export interface PreviewRequest {
  css: string
  message: string
  annotationId?: string
  selector?: string
}
/** `status` validado (SCAN-04): a mensagem só vale com `aguardando`. */
export interface ClaudeStatus {
  state: ClaudeState
  message?: string
}

/** `variants` validado: 1 a 4 variantes, só `label`/`why`/`css`. */
export interface VariantsRequest {
  id: string
  variants: Variant[]
}

export interface BridgeLink {
  /** Reabrir feito pelo dev no Painel: as outras abas da origem reabrem também (LER-07). */
  notifyReopen(id: string): void
  /** Reenvia o estado (as Variantes padrão mudaram, VARV-01). */
  refresh(): void
  /** Mandar pro Claude no modo Canal (ENVI-04): o estado pendente vai antes, para o servidor conhecer as anotações. */
  sendToClaude(ids: string[]): Promise<BridgeSendResponse>
  /** Desligar o modo: avisa o background (LER-04) e remove timers e listeners. */
  destroy(): void
}

type GetData = { markdown: string; image?: { data: string; mimeType: 'image/png' } }

const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4

/** Base64 em blocos: `String.fromCharCode(...bytes)` estoura a pilha com prints grandes. */
function toBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000
  let bin = ''
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(bin)
}

/** Metade da largura e da altura, em PNG. OffscreenCanvas quando houver; senão canvas do documento. */
export async function shrinkByHalf(png: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(png)
  const w = Math.max(1, Math.floor(bitmap.width / 2))
  const h = Math.max(1, Math.floor(bitmap.height / 2))
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(w, h)
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
      return await canvas.convertToBlob({ type: 'image/png' })
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob falhou'))), 'image/png'),
    )
  } finally {
    bitmap.close()
  }
}

const idOf = (args: unknown): string | null => (isRecord(args) && typeof args.id === 'string' ? args.id : null)

// Erros de `preview`/`variants` são lançados com o código como mensagem: o listener vira `{ ok: false, error }`.

/** SEGC-01: a aba valida de novo (outro cliente pode falar com a Ponte). Erro `bad-css:<motivo>`. */
function assertCss(css: string) {
  const check = checkPreviewCss(css)
  if (!check.ok) throw new Error(`bad-css:${check.reason}`)
}

function parsePreview(args: unknown): PreviewRequest {
  if (!isRecord(args) || typeof args.css !== 'string' || typeof args.message !== 'string') throw new Error('bad-args')
  if (!args.message || args.message.length > MESSAGE_MAX) throw new Error('bad-args')
  const base = { css: args.css, message: args.message }
  if (typeof args.id === 'string' && args.id) return { ...base, annotationId: args.id }
  if (typeof args.selector === 'string' && args.selector) return { ...base, selector: args.selector }
  throw new Error('bad-args')
}

function parseStatus(args: unknown): { id: string; status: ClaudeStatus } {
  const id = idOf(args)
  if (id === null || !isRecord(args) || !isClaudeState(args.state)) throw new Error('bad-args')
  const { message } = args
  if (message !== undefined && (typeof message !== 'string' || message.length > MESSAGE_MAX)) throw new Error('bad-args')
  return { id, status: args.state === 'aguardando' && message ? { state: args.state, message } : { state: args.state } }
}

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

function parseVariants(args: unknown): VariantsRequest {
  const id = idOf(args)
  const list = isRecord(args) ? args.variants : undefined
  if (id === null || !Array.isArray(list) || list.length < 1 || list.length > MAX_VARIANTS) throw new Error('bad-args')
  const variants = list.map((v): Variant => {
    if (!isVariant(v) || !text(v.label, LABEL_MAX) || !text(v.why, WHY_MAX)) throw new Error('bad-args')
    return { label: v.label, why: v.why, css: v.css }
  })
  return { id, variants }
}

/**
 * Ligação do annotator com o background na Ponte MCP (LER-02..07, RESO-01/03). Existe só com o modo
 * ativo: criar = Aba ligada; `destroy` = desligada. Manda o estado (sem prints) e atende os pedidos.
 * Os listeners de `pointerdown`/`focus` vão na captura em `window` e têm de ser criados **antes** do
 * `installInterceptor`, que para esses eventos na captura (lição de STATE.md).
 */
export function createBridgeLink(deps: BridgeLinkDeps): BridgeLink {
  const { store } = deps
  const now = deps.now ?? Date.now
  const shrink = deps.shrink ?? shrinkByHalf
  const maxImage = deps.maxImageBytes ?? MAX_IMAGE_BYTES
  let usedAt = now()
  let debounce: ReturnType<typeof setTimeout> | undefined
  let ping: ReturnType<typeof setTimeout> | undefined
  let alive = true
  /** Quantidade que o Claude vê (VARV-01): a regra é de quem injeta `requested`. */
  const requested = (a: Annotation): Annotation => ({ ...a, variantCount: deps.requested?.(a.id) ?? a.variantCount ?? 1 })

  // Background dormindo/reiniciando: a mensagem pode falhar; o ping seguinte acerta o estado (LER-06).
  const send = (msg: PxaMessage): Promise<unknown> => {
    try {
      return Promise.resolve(deps.send(msg)).catch(() => undefined)
    } catch {
      return Promise.resolve(undefined)
    }
  }

  function sendState() {
    clearTimeout(debounce)
    debounce = undefined
    if (!alive) return
    void send({
      type: 'pxa:bridge-state',
      state: {
        origin: location.origin,
        url: location.href,
        title: document.title,
        usedAt,
        annotations: store.list().map((a) => toBridgeAnnotation(requested(a))),
      },
    })
  }

  function scheduleState() {
    clearTimeout(debounce)
    debounce = setTimeout(sendState, STATE_DEBOUNCE_MS)
  }

  // Firefox: o event page dorme sem mensagens das abas; o ping o mantém acordado (spike, CONE-11).
  function schedulePing() {
    ping = setTimeout(() => {
      void send({ type: 'pxa:bridge-ping' }).then((r) => {
        if (alive && (r as BridgePingResponse | undefined)?.resend) sendState()
      })
      if (alive) schedulePing()
    }, KEEPALIVE_MS)
  }

  const touch = () => {
    usedAt = now()
    scheduleState()
  }
  const onPageHide = () => void send({ type: 'pxa:bridge-gone' })
  const onPageShow = (e: PageTransitionEvent) => {
    if (e.persisted) sendState() // volta do bfcache com o modo ativo
  }

  async function imageOf(blob: Blob): Promise<GetData['image'] | 'too-big'> {
    let png = blob
    for (let i = 0; base64Length(png.size) > maxImage; i++) {
      if (i >= MAX_SHRINKS) return 'too-big'
      try {
        png = await shrink(png)
      } catch {
        return 'too-big'
      }
    }
    // Firefox: o Blob pode ser da página (import); copiar para bytes da extensão (Xray, ver `ownBytes`).
    return { data: toBase64(ownBytes(new Uint8Array(await png.arrayBuffer()))), mimeType: 'image/png' }
  }

  async function get(args: unknown): Promise<BridgeReqResponse> {
    const id = idOf(args)
    const a = id === null ? undefined : store.get(id)
    if (!a) return { ok: false, error: 'not-found' }
    const shot = displayShot(a)
    let print: PrintMode = 'attached'
    let image: GetData['image']
    if (shot) {
      const result = await imageOf(shot)
      if (result === 'too-big') print = 'too-big'
      else image = result
    }
    const data: GetData = { markdown: section(requested(a), { print }) }
    if (image) data.image = image
    return { ok: true, data }
  }

  /** Elemento do alvo (o mesmo `findTarget` do Destaque); a falha vira o código da ponte. */
  function targetOf(t: TargetRef): Element {
    const found = findTarget(store, t)
    if (found instanceof Element) return found
    throw new Error(found)
  }

  /** A UI já abriu (o dep não lançou): avisa e espera a resposta do dev. */
  async function opened<T>(answer: Promise<T>, accepted: () => void): Promise<BridgeReqResponse> {
    accepted()
    return { ok: true, data: await answer }
  }

  function preview(args: unknown, accepted: () => void): Promise<BridgeReqResponse> {
    const req = parsePreview(args)
    assertCss(req.css)
    const target = targetOf(req.annotationId !== undefined ? { id: req.annotationId } : { selector: req.selector! })
    return opened(deps.onPreview(target, req), accepted)
  }

  function variants(args: unknown, accepted: () => void): Promise<BridgeReqResponse> {
    const req = parseVariants(args)
    for (const v of req.variants) assertCss(v.css)
    const target = targetOf({ id: req.id })
    return opened(deps.onVariants(target, req), accepted)
  }

  async function handle(op: string, args: unknown): Promise<BridgeReqResponse> {
    const accepted = () => {
      const id = idOf(args)
      if (id !== null && store.get(id)) deps.onSignal?.(id, { state: op === 'get' ? 'trabalhando' : 'parado' })
    }
    switch (op) {
      case 'get': {
        const res = await get(args)
        if (res.ok) accepted()
        return res
      }
      case 'resolve': {
        const id = idOf(args)
        const summary = isRecord(args) ? args.summary : undefined
        if (id === null || typeof summary !== 'string') return { ok: false, error: 'bad-args' }
        const result = store.resolve(id, summary)
        if (result === 'missing') return { ok: false, error: 'not-found' }
        accepted()
        return { ok: true, data: result }
      }
      case 'reopen': {
        // Vem do background (Reabrir em outra aba): não reenviar `bridge-reopen`, senão vira eco.
        const id = idOf(args)
        if (id === null || !store.get(id)) return { ok: false, error: 'not-found' }
        return { ok: true, data: store.reopen(id) }
      }
      case 'status': {
        const { id, status } = parseStatus(args)
        if (!store.get(id)) return { ok: false, error: 'not-found' }
        deps.onSignal?.(id, status)
        return { ok: true, data: 'ok' }
      }
      case 'highlight':
        return opened(deps.onHighlight(args), accepted)
      case 'preview':
        return preview(args, accepted)
      case 'variants':
        return variants(args, accepted)
      default:
        return { ok: false, error: 'bad-op' }
    }
  }

  /** Um `status-changed` já chegou: a resposta do pedido inicial de status ficou velha. */
  let statusPushed = false

  // Chrome sem polyfill: resposta assíncrona por `sendResponse` + `return true`.
  const onMessage: MessageListener = (msg, _sender, sendResponse) => {
    if (msg?.type === 'pxa:bridge-status-changed') {
      statusPushed = true
      if (alive) deps.onStatus?.(msg.status)
      return undefined
    }
    if (msg?.type !== 'pxa:bridge-req') return undefined
    handle(msg.op, msg.args)
      .catch((e: unknown): BridgeReqResponse => ({ ok: false, error: e instanceof Error ? e.message : String(e) }))
      .then(sendResponse)
    return true
  }

  const opts = { capture: true, passive: true }
  window.addEventListener('pointerdown', touch, opts)
  window.addEventListener('focus', touch, opts)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  const unlisten = deps.listen(onMessage)
  const unsubscribe = store.subscribe(scheduleState)
  sendState()
  schedulePing()
  void send({ type: 'pxa:bridge-status' }).then((s) => {
    if (alive && s && !statusPushed) deps.onStatus?.(s as BridgeStatus)
  })

  return {
    notifyReopen(id) {
      void send({ type: 'pxa:bridge-reopen', id })
    },
    refresh: scheduleState,
    async sendToClaude(ids) {
      sendState() // o servidor tem de conhecer as anotações antes do `send`
      const res = (await send({ type: 'pxa:bridge-send', ids })) as BridgeSendResponse | undefined
      return res ?? { ok: false, error: 'not-connected' }
    },
    destroy() {
      if (!alive) return
      alive = false
      clearTimeout(debounce)
      clearTimeout(ping)
      unsubscribe()
      unlisten()
      window.removeEventListener('pointerdown', touch, opts)
      window.removeEventListener('focus', touch, opts)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      void send({ type: 'pxa:bridge-gone' })
    },
  }
}
