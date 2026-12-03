// Cliente da ponte MCP (lado da extensão). Puro: WebSocket, storage do token e timers injetados.
import {
  BRIDGE_HOST, BRIDGE_VERSION, CLOSE_REPLACED, KEEPALIVE_MS, parseMessage,
  type BridgeBrowser, type BridgeMessage, type Req, type Res,
} from './bridge-protocol'

export type BridgeStatus =
  | { state: 'unpaired'; hint?: 'novo-codigo' }
  | { state: 'connecting' }
  | { state: 'connected' }
  | { state: 'disconnected'; retryInMs: number; reason?: 'server-gone' }
  /** Estados finais: sem retry automático. `replaced` só sai com `reconnect()`. */
  | { state: 'disconnected'; reason: 'replaced' | 'version' }

/** Cor do estado da Ponte nas Configurações (o ponto do mascote no Painel tem regra própria, MODO-07). */
export type BridgeTone = 'ok' | 'wait' | 'idle' | 'alert'

export function toneOf(s: BridgeStatus): BridgeTone {
  if (s.state === 'connected') return 'ok'
  if (s.state === 'unpaired') return 'idle'
  if (s.state === 'connecting' || 'retryInMs' in s) return 'wait'
  return 'alert' // `replaced` ou `version`: sem retry automático
}

/** O mínimo do `WebSocket` que o cliente usa; `new WebSocket(url)` satisfaz. */
export interface WebSocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((ev: Event) => void) | null
  onmessage: ((ev: MessageEvent) => void) | null
  onclose: ((ev: CloseEvent) => void) | null
  onerror: ((ev: Event) => void) | null
}

type TimerId = ReturnType<typeof setTimeout>

export interface BridgeClientDeps {
  socket: (url: string) => WebSocketLike
  getToken: () => Promise<string | null>
  setToken: (t: string | null) => Promise<void>
  port: () => number
  browser: BridgeBrowser
  onRequest: (req: Req) => Promise<Res>
  /** Chamado a cada `welcome` (o background manda o `sync`). */
  onConnected: () => void
  setTimer?: (fn: () => void, ms: number) => TimerId
  clearTimer?: (id: TimerId) => void
  now?: () => number
}

export type PairResult = { ok: true } | { ok: false; reason: string }
export type ProbeResult = { ok: true; ms: number } | { ok: false }

export interface BridgeClient {
  start(): Promise<void>
  stop(): void
  pair(code: string): Promise<PairResult>
  probe(): Promise<ProbeResult>
  /** CONE-08: fecha e apaga o token. */
  disconnect(): Promise<void>
  /** Descarta se não conectado. */
  send(msg: BridgeMessage): void
  status(): BridgeStatus
  onStatus(fn: (s: BridgeStatus) => void): () => void
  /**
   * CONE-11: tenta já se estiver esperando o backoff e a última tentativa tiver ≥ `WAKE_MIN_GAP_MS`
   * (rajadas de mensagens das abas não furam o backoff); não sai de `replaced` nem de `version`.
   */
  wake(): void
  /** Ação explícita do dev: sai de qualquer estado de espera, inclusive `replaced`. */
  reconnect(): void
}

/** Servidor local (127.0.0.1): tentar de novo é barato e o dev espera voltar logo após um `/mcp` ou sessão nova. */
export const BACKOFF_CAP_MS = 5000
export const BACKOFF_MS: readonly number[] = [1000, 2000, 4000, BACKOFF_CAP_MS]
export const PROBE_TIMEOUT_MS = 3000
export const PAIR_TIMEOUT_MS = 10_000
/** Intervalo mínimo entre a última tentativa de conexão e uma tentativa disparada por `wake()`. */
export const WAKE_MIN_GAP_MS = 1000
const OPEN = 1

export function createBridgeClient(deps: BridgeClientDeps): BridgeClient {
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearTimer = deps.clearTimer ?? ((id: TimerId) => clearTimeout(id))
  const now = deps.now ?? (() => Date.now())
  const url = () => `ws://${BRIDGE_HOST}:${deps.port()}`

  let current: BridgeStatus = { state: 'unpaired' }
  const listeners = new Set<(s: BridgeStatus) => void>()
  let ws: WebSocketLike | null = null
  let retryTimer: TimerId | null = null
  let pingTimer: TimerId | null = null
  let attempt = 0
  let lastAttemptAt = -Infinity
  /** Token lido do storage; `undefined` = ainda não lido (ou invalidado por pair/disconnect/denied). */
  let token: string | null | undefined
  /** Invalida conexões em andamento (getToken assíncrono, eventos de sockets velhos). */
  let generation = 0
  /** Sockets de pair/probe em andamento: `stop()` encerra todos. */
  const oneShots = new Set<() => void>()

  function setStatus(s: BridgeStatus) {
    current = s
    for (const fn of [...listeners]) fn(s)
  }

  function detach(s: WebSocketLike) {
    s.onopen = s.onmessage = s.onclose = s.onerror = null
    try { s.close() } catch { /* já fechado */ }
  }

  function clearTimers() {
    if (retryTimer !== null) { clearTimer(retryTimer); retryTimer = null }
    if (pingTimer !== null) { clearTimer(pingTimer); pingTimer = null }
  }

  /** Larga a conexão autenticada (se houver) sem mudar o status. */
  function teardown() {
    generation++
    clearTimers()
    if (ws) { detach(ws); ws = null }
  }

  function schedulePing(sock: WebSocketLike) {
    pingTimer = setTimer(() => {
      pingTimer = null
      if (ws !== sock) return
      try { sock.send(JSON.stringify({ t: 'ping' } satisfies BridgeMessage)) } catch { /* o close cuida */ }
      schedulePing(sock)
    }, KEEPALIVE_MS)
  }

  function scheduleRetry() {
    const ms = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? BACKOFF_CAP_MS
    attempt++
    setStatus({ state: 'disconnected', retryInMs: ms, reason: 'server-gone' })
    retryTimer = setTimer(() => { retryTimer = null; void connect() }, ms)
  }

  function reply(sock: WebSocketLike, res: Res) {
    if (ws !== sock || sock.readyState !== OPEN) return
    try { sock.send(JSON.stringify(res)) } catch { /* o close cuida */ }
  }

  function dispatch(sock: WebSocketLike, req: Req) {
    let p: Promise<Res>
    try { p = deps.onRequest(req) } catch (err) { p = Promise.reject(err) }
    p.then(
      (res) => reply(sock, res),
      (err: unknown) => reply(sock, { t: 'res', id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) }),
    )
  }

  async function onDenied(reason: string) {
    teardown()
    if (reason === 'version') {
      setStatus({ state: 'disconnected', reason: 'version' })
      return
    }
    const gen = generation
    token = undefined
    await deps.setToken(null)
    if (gen === generation) setStatus({ state: 'unpaired', hint: 'novo-codigo' })
  }

  async function connect(): Promise<void> {
    teardown()
    const gen = generation
    if (token === undefined) {
      const read = await deps.getToken()
      if (gen !== generation) return
      token = read
    }
    if (!token) { setStatus({ state: 'unpaired' }); return }
    const hello: BridgeMessage = { t: 'hello', token, version: BRIDGE_VERSION, browser: deps.browser }
    lastAttemptAt = now()
    setStatus({ state: 'connecting' })
    const sock = deps.socket(url())
    ws = sock
    sock.onopen = () => {
      sock.send(JSON.stringify(hello))
    }
    sock.onmessage = (ev) => {
      const msg = typeof ev.data === 'string' ? parseMessage(ev.data) : null
      if (!msg) return
      switch (msg.t) {
        case 'welcome':
          attempt = 0
          setStatus({ state: 'connected' })
          schedulePing(sock)
          deps.onConnected()
          break
        case 'denied':
          void onDenied(msg.reason)
          break
        case 'req':
          dispatch(sock, msg)
          break
      }
    }
    sock.onclose = (ev) => {
      if (ws !== sock) return
      teardown()
      if (ev.code === CLOSE_REPLACED) setStatus({ state: 'disconnected', reason: 'replaced' })
      else scheduleRetry()
    }
    sock.onerror = () => { /* o close vem em seguida */ }
  }

  /** Socket curto sem token: manda `msg`, devolve a primeira resposta (ou null) e fecha. */
  function oneShot(msg: BridgeMessage, timeoutMs: number): Promise<BridgeMessage | null> {
    return new Promise((resolve) => {
      let sock: WebSocketLike
      let timer: TimerId | null = null
      const finish = (res: BridgeMessage | null) => {
        if (!oneShots.delete(finish0)) return
        if (timer !== null) clearTimer(timer)
        detach(sock)
        resolve(res)
      }
      const finish0 = () => finish(null)
      oneShots.add(finish0)
      try {
        sock = deps.socket(url())
      } catch {
        oneShots.delete(finish0)
        resolve(null)
        return
      }
      timer = setTimer(() => { timer = null; finish(null) }, timeoutMs)
      sock.onopen = () => { try { sock.send(JSON.stringify(msg)) } catch { finish(null) } }
      sock.onmessage = (ev) => finish(typeof ev.data === 'string' ? parseMessage(ev.data) : null)
      sock.onclose = () => finish(null)
      sock.onerror = () => { /* o close vem em seguida */ }
    })
  }

  return {
    async start() {
      await connect()
    },

    stop() {
      teardown()
      for (const end of [...oneShots]) end()
    },

    async pair(code) {
      const res = await oneShot({ t: 'pair', code }, PAIR_TIMEOUT_MS)
      if (res?.t === 'pair-error') return { ok: false, reason: res.reason }
      if (res?.t !== 'paired') return { ok: false, reason: 'no-server' }
      await deps.setToken(res.token)
      token = undefined
      attempt = 0
      await connect()
      return { ok: true }
    },

    async probe() {
      const start = now()
      const res = await oneShot({ t: 'probe' }, PROBE_TIMEOUT_MS)
      return res?.t === 'probe-ok' ? { ok: true, ms: now() - start } : { ok: false }
    },

    async disconnect() {
      teardown()
      token = undefined
      await deps.setToken(null)
      setStatus({ state: 'unpaired' })
    },

    send(msg) {
      if (current.state !== 'connected' || !ws || ws.readyState !== OPEN) return
      try { ws.send(JSON.stringify(msg)) } catch { /* o close cuida */ }
    },

    status: () => current,

    onStatus(fn) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },

    wake() {
      if (current.state === 'disconnected' && 'retryInMs' in current && now() - lastAttemptAt >= WAKE_MIN_GAP_MS) void connect()
    },

    reconnect() {
      attempt = 0
      void connect()
    },
  }
}
