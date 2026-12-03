// Protocolo da ponte MCP. Compartilhado com o servidor Node: sem `browser`, DOM ou globais do WXT.
import type { Annotation, RoundOutcome } from './types'

export const BRIDGE_VERSION = 1
export const DEFAULT_PORT = 7357
/** Faixa da Porta em Configurações e de `PXA_PORT`. */
export const MIN_PORT = 1024
export const MAX_PORT = 65535
/** O servidor só escuta no loopback. */
export const BRIDGE_HOST = '127.0.0.1'
export const KEEPALIVE_MS = 20_000
export const HIGHLIGHT_TIMEOUT_MS = 120_000
/** Espera do Seletor de variantes em `preview`/`variants` (PREV-02, VARI-06). */
export const VARIANTS_TIMEOUT_MS = 600_000
/** Erro de `preview`/`variants` quando o alvo (anotação ou seletor) não casa com nenhum elemento da aba. */
export const NOT_FOUND_ELEMENT = 'not-found-element'
export const CLOSE_REPLACED = 4001
export const CLOSE_DENIED = 4003

/**
 * Anotação sem Blobs (o print só viaja no `get`) e sem as Rodadas: o servidor não as lê; o `get` as
 * leva no markdown montado na aba (HIST-05). `variantCount` vai com a quantidade efetiva
 * (campo legado ?? Variantes padrão do Perfil, VARV-01) para o list_annotations (QTDE-03).
 */
export type BridgeAnnotation = Omit<Annotation, 'shot' | 'drawing' | 'variantRounds'> & { hasShot: boolean; hasDrawing: boolean }

export type BridgeBrowser = 'chrome' | 'firefox'
export type DeniedReason = 'token' | 'origin' | 'version'
/** Resposta do dev ao Destaque (DEST-02/03). */
export type HighlightAnswer = 'sim' | 'não' | 'sem resposta' | 'dispensado' | 'substituído'

/** Resposta do dev à Prévia (PREV-02); `ajustar` leva o texto do Ajustar…. */
export type PreviewAnswer = 'manter' | 'desfazer' | { ajustar: string } | 'sem resposta' | 'dispensado' | 'substituído'
/** Desfecho da Rodada (VARI-03..06): o servidor tira rótulo e CSS da escolhida dos próprios args. */
export type VariantsAnswer = RoundOutcome

// Conexão sem token
export type Probe = { t: 'probe' }
export type ProbeOk = { t: 'probe-ok'; version: number }
export type Pair = { t: 'pair'; code: string }
export type Paired = { t: 'paired'; token: string }
export type PairError = { t: 'pair-error'; reason: string }
export type Unauth = Probe | Pair

// Conexão autenticada
export type Hello = { t: 'hello'; token: string; version: number; browser: BridgeBrowser }
export type Welcome = { t: 'welcome' }
export type Denied = { t: 'denied'; reason: DeniedReason }

// Extensão → servidor
export type TabState = { t: 'tab-state'; tabId: number; origin: string; url: string; title: string; usedAt: number; annotations: BridgeAnnotation[] }
export type TabGone = { t: 'tab-gone'; tabId: number }
export type Sync = { t: 'sync'; tabs: Omit<TabState, 't'>[] }
/** Mandar pro Claude no modo Canal (ENVI-04): o servidor vira isso em `notifications/claude/channel`. Sem resposta. */
export type Send = { t: 'send'; origin: string; ids: string[] }
/** Teto de ids por `send`: o roteador recusa acima disso (`bad-args`) e a aba manda em lotes (ENVI-04). */
export const MAX_SEND_IDS = 100

// Pedido/resposta correlacionados por `id`
export type ReqOp = 'get' | 'highlight' | 'resolve' | 'reopen' | 'preview' | 'variants' | 'status'

/** Estado informado pelo Claude em `set_status` (SCAN-04): `args` do `status` = `{ id, state, message? }`. */
export const CLAUDE_STATES = ['aguardando', 'parado', 'trabalhando'] as const
export type ClaudeState = (typeof CLAUDE_STATES)[number]
export const isClaudeState = (v: unknown): v is ClaudeState => (CLAUDE_STATES as readonly unknown[]).includes(v)
export type Req = { t: 'req'; id: string; op: ReqOp; tabId: number; args: unknown }
export type Res = { t: 'res'; id: string; ok: true; data: unknown } | { t: 'res'; id: string; ok: false; error: string }

export type Ping = { t: 'ping' }
export type Pong = { t: 'pong' }

export type BridgeMessage =
  | Probe | ProbeOk | Pair | Paired | PairError
  | Hello | Welcome | Denied
  | TabState | TabGone | Sync | Send
  | Req | Res
  | Ping | Pong

const TYPES: ReadonlySet<string> = new Set([
  'probe', 'probe-ok', 'pair', 'paired', 'pair-error', 'hello', 'welcome', 'denied',
  'tab-state', 'tab-gone', 'sync', 'send', 'req', 'res', 'ping', 'pong',
])

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function isValidPort(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= MIN_PORT && n <= MAX_PORT
}

export function toBridgeAnnotation(a: Annotation): BridgeAnnotation {
  const { shot, drawing, variantRounds: _rounds, ...rest } = a
  return { ...rest, hasShot: shot !== null, hasDrawing: drawing !== undefined }
}

export function isExtensionOrigin(origin: string | undefined): boolean {
  return typeof origin === 'string' && /^(chrome|moz)-extension:\/\/[a-z0-9-]+$/.test(origin)
}

/** 'http://localhost:3000/x' → 'http://localhost:3000'; só http/https. */
export function normalizeOrigin(input: string): string | null {
  try {
    const u = new URL(input.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null
  } catch {
    return null
  }
}

/** Lista vazia libera tudo. */
export function isSiteAllowed(origin: string, sites: readonly string[]): boolean {
  return sites.length === 0 || sites.includes(origin)
}

export function parseMessage(raw: string): BridgeMessage | null {
  try {
    const m: unknown = JSON.parse(raw)
    if (typeof m !== 'object' || m === null) return null
    const t = (m as { t?: unknown }).t
    return typeof t === 'string' && TYPES.has(t) ? (m as BridgeMessage) : null
  } catch {
    return null
  }
}
