import type { BridgeStatus, PairResult, ProbeResult } from './bridge-client'
import type { ReqOp, TabState } from './bridge-protocol'
import { defineMessages } from './i18n'

/** Estado de uma Aba ligada como o content manda; o background completa com `sender.tab.id`. */
export type BridgeTabInfo = Omit<TabState, 't' | 'tabId'>

export type PxaMessage =
  | { type: 'pxa:toggle' }
  | { type: 'pxa:capture' }
  // Anotação de outra rota: o content pede para o background navegar a aba até `url` e reativar o
  // PxA quando a nova página carregar (o content não sobrevive à navegação).
  | { type: 'pxa:navigate'; url: string }
  // Ponte MCP — aba → background
  | { type: 'pxa:bridge-state'; state: BridgeTabInfo }
  | { type: 'pxa:bridge-gone'; unloading?: true } // VOLT-01: `unloading` = a página está saindo (reload/navegação), não o dev desligando
  /** Resposta: `BridgePingResponse`. */
  | { type: 'pxa:bridge-ping' }
  /** Reabrir feito pelo dev: o background repassa `reopen` às outras abas ligadas da origem. */
  | { type: 'pxa:bridge-reopen'; id: string }
  | { type: 'pxa:open-options' }
  /** Mandar pro Claude no modo Canal (ENVI-04). Resposta: `BridgeSendResponse`. */
  | { type: 'pxa:bridge-send'; ids: string[] }
  // Ponte MCP — background → aba. Resposta: `BridgeReqResponse`.
  | { type: 'pxa:bridge-req'; op: ReqOp; args: unknown }
  // Configurações (página de opções ou janela na aba) → background
  /** Resposta: `BridgeStatus`. */
  | { type: 'pxa:bridge-status' }
  /** Resposta: `PairResult`. */
  | { type: 'pxa:bridge-pair'; code: string }
  /** Resposta: `ProbeResult`. */
  | { type: 'pxa:bridge-probe' }
  /** Resposta: `BridgeAck`. */
  | { type: 'pxa:bridge-disconnect' }
  /** Resposta: `BridgeAck`. */
  | { type: 'pxa:bridge-reconnect' }
  // Background → página de Configurações (broadcast) e abas ligadas (janela de Configurações, JANE-04), a cada mudança de status
  | { type: 'pxa:bridge-status-changed'; status: BridgeStatus }
export type ToggleResponse = { active: boolean }
export type CaptureResponse = { dataUrl: string } | { error: string }
export type BridgePingResponse = { resend: boolean }
/** Resposta da aba a `pxa:bridge-req`; `error` é um código (`not-found`, `dispensado`…). */
export type BridgeReqResponse = { ok: true; data: unknown } | { ok: false; error: string }
export type BridgeAck = { ok: true }
/** Não há confirmação do Claude: `ok` só diz que a mensagem saiu para o servidor. */
export type BridgeSendResponse = { ok: true } | { ok: false; error: 'not-connected' | 'site-blocked' | 'not-linked' | 'bad-args' }
export type { BridgeStatus, PairResult, ProbeResult }

/**
 * Porta persistente aba ↔ background (PORT-01): a ponte da aba abre ao ligar e fecha ao desligar. Os
 * pedidos do Claude vão por ela com id; se a aba some, a porta cai e o background fica sabendo na hora.
 */
export const BRIDGE_PORT = 'pxa-bridge'
/** O mínimo de `runtime.Port` que a ponte usa. */
export interface PortLike {
  postMessage(msg: unknown): void
  disconnect(): void
  onMessage: { addListener(fn: (msg: unknown) => void): void }
  onDisconnect: { addListener(fn: () => void): void }
}
export type PortReq = { t: 'req'; id: string; op: ReqOp; args: unknown }
export type PortRes = { t: 'res'; id: string; res: BridgeReqResponse }

export const ANNOTATOR_FILE = '/content-scripts/annotator.js'
export const PROBE_FILE = '/component-probe.js'
export const DEFAULT_TITLE = 'PixelAnnotator'
const m = defineMessages({ blocked: "PxA can't annotate this page" }, { blocked: 'PxA não pode anotar esta página' })
/** Título do ícone quando a página não aceita o PxA; lido na hora, no idioma atual (IDIO-04). */
export const blockedTitle = (): string => m('blocked')

// Ponte isolated ↔ main world (probe de componente). Os dois lados importam daqui.
export const PROBE_REQUEST = 'pxa:probe-request'
export const PROBE_RESPONSE = 'pxa:probe-response'
export const PROBE_ATTR = 'data-pxa-probe'

// Registro de erros do probe (ERRO-01..03). Mesma ponte de CustomEvent com JSON em string.
export const ERRORS_REQUEST = 'pxa:errors-request'
export const ERRORS_RESPONSE = 'pxa:errors-response'
/** Janela dos erros anexados a uma Anotação, contada a partir do clique de anotar. */
export const ERROR_WINDOW_MS = 60_000
