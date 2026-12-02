// Protocolo da ponte MCP. Compartilhado com o servidor Node: sem `browser`, DOM ou globais do WXT.
import type { Annotation } from './types'

export const BRIDGE_VERSION = 1
export const DEFAULT_PORT = 7357
/** Faixa da Porta em Configurações e de `PXA_PORT`. */
export const MIN_PORT = 1024
export const MAX_PORT = 65535
/** O servidor só escuta no loopback. */
export const BRIDGE_HOST = '127.0.0.1'
export const KEEPALIVE_MS = 20_000
export const HIGHLIGHT_TIMEOUT_MS = 120_000
export const CLOSE_REPLACED = 4001
export const CLOSE_DENIED = 4003

/** Anotação sem Blobs; o print só viaja no `get`. */
export type BridgeAnnotation = Omit<Annotation, 'shot' | 'drawing'> & { hasShot: boolean; hasDrawing: boolean }

export type BridgeBrowser = 'chrome' | 'firefox'
export type DeniedReason = 'token' | 'origin' | 'version'
/** Resposta do dev ao Destaque (DEST-02/03). */
export type HighlightAnswer = 'sim' | 'não' | 'sem resposta' | 'dispensado' | 'substituído'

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

// Pedido/resposta correlacionados por `id`
export type ReqOp = 'get' | 'highlight' | 'resolve' | 'reopen'
export type Req = { t: 'req'; id: string; op: ReqOp; tabId: number; args: unknown }
export type Res = { t: 'res'; id: string; ok: true; data: unknown } | { t: 'res'; id: string; ok: false; error: string }

export type Ping = { t: 'ping' }
export type Pong = { t: 'pong' }

export type BridgeMessage =
  | Probe | ProbeOk | Pair | Paired | PairError
  | Hello | Welcome | Denied
  | TabState | TabGone | Sync
  | Req | Res
  | Ping | Pong

const TYPES: ReadonlySet<string> = new Set([
  'probe', 'probe-ok', 'pair', 'paired', 'pair-error', 'hello', 'welcome', 'denied',
  'tab-state', 'tab-gone', 'sync', 'req', 'res', 'ping', 'pong',
])

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function isValidPort(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= MIN_PORT && n <= MAX_PORT
}

export function toBridgeAnnotation(a: Annotation): BridgeAnnotation {
  const { shot, drawing, ...rest } = a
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
