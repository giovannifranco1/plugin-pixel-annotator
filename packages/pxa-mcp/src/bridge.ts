import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import type { Duplex } from 'node:stream'
import { WebSocketServer, type RawData, type WebSocket } from 'ws'
import {
  BRIDGE_HOST,
  BRIDGE_VERSION,
  CLOSE_DENIED,
  CLOSE_REPLACED,
  isExtensionOrigin,
  parseMessage,
  type BridgeMessage,
  type DeniedReason,
  type Req,
} from '../../../lib/bridge-protocol'
import type { Pairing } from './pairing'
import type { Registry } from './registry'

export type MoveResult = { ok: true } | { ok: false; reason: 'busy' }

export type BridgeStatus = { state: 'listening' } | { state: 'busy'; byPxa: boolean } | { state: 'starting' }

export interface BridgeOptions {
  port: number
  pairing: Pairing
  registry: Registry
  retryMs?: number
  log: (m: string) => void
  /** `send` da extensão autenticada (ENVI-05): vira `notifications/claude/channel`. */
  onSend?: (origin: unknown, ids: unknown) => void
}

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: NodeJS.Timeout
}

const MAX_PAYLOAD = 32 * 1024 * 1024
const CLOSE_POLICY = 1008
/** Error message of pending requests when the extension disconnects (like 'timeout' / 'sem-conexao'). */
export const DISCONNECTED = 'disconnected'

/** Tries to bind the port for an instant (same host as the bridge). */
function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createNetServer()
    probe.once('error', () => resolve(false))
    probe.listen(port, BRIDGE_HOST, () => probe.close(() => resolve(true)))
  })
}

/** Asks whoever holds the port whether it is a PxA server (GET /pxa, 1 s). */
async function isPxaOnPort(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://${BRIDGE_HOST}:${port}/pxa`, { signal: AbortSignal.timeout(1000) })
    const body = (await res.json()) as { pxa?: unknown }
    return body?.pxa === true
  } catch {
    return false
  }
}

/** Local HTTP + WebSocket bridge between the MCP server and the extension (one authenticated connection). */
export function createBridge(opts: BridgeOptions) {
  const { pairing, registry, log } = opts
  let port = opts.port
  const retryMs = opts.retryMs ?? 5000

  let status: BridgeStatus = { state: 'starting' }
  let everConnected = false
  let active: WebSocket | null = null
  let retryTimer: NodeJS.Timeout | null = null
  let stopped = false
  const pending = new Map<string, Pending>()

  const http = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/pxa') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ pxa: true, version: BRIDGE_VERSION }))
    } else {
      res.writeHead(404).end()
    }
  })
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD })

  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const origin = req.headers.origin
    if (!isExtensionOrigin(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, origin as string))
  })

  function send(ws: WebSocket, m: BridgeMessage): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m))
  }

  function rejectAll(): void {
    for (const [id, p] of pending) {
      clearTimeout(p.timer)
      pending.delete(id)
      p.reject(new Error(DISCONNECTED))
    }
  }

  function onConnection(ws: WebSocket, origin: string): void {
    let phase: 'unauth' | 'auth' | 'done' = 'unauth'
    // Messages are handled in order, so a `sync` right after `hello` waits for the token check.
    let chain = Promise.resolve()

    ws.on('message', (data: RawData) => {
      chain = chain.then(() => handle(String(data))).catch((e: unknown) => log(`erro na mensagem: ${String(e)}`))
    })
    ws.on('error', (e) => log(`erro na conexão: ${e.message}`))
    ws.on('close', () => {
      phase = 'done'
      if (active === ws) {
        active = null
        registry.clear()
        rejectAll()
        log('extensão desconectou')
      }
    })

    async function handle(raw: string): Promise<void> {
      if (phase === 'done') return
      const m = parseMessage(raw)
      if (phase === 'auth') return onAuthenticated(m)

      if (m?.t === 'probe') {
        send(ws, { t: 'probe-ok', version: BRIDGE_VERSION })
        phase = 'done'
        ws.close()
      } else if (m?.t === 'pair') {
        const r = await pairing.redeem(String(m.code ?? ''), origin)
        send(ws, r.ok ? { t: 'paired', token: r.token } : { t: 'pair-error', reason: r.reason })
        phase = 'done'
        ws.close()
      } else if (m?.t === 'hello') {
        await onHello(m.token, m.version)
      } else {
        phase = 'done'
        ws.close(CLOSE_POLICY, 'não autenticada')
      }
    }

    async function onHello(token: unknown, version: unknown): Promise<void> {
      if (version !== BRIDGE_VERSION) return deny('version')
      const v = await pairing.verify(String(token ?? ''), origin)
      if (v !== 'ok') return deny(v)
      if (ws.readyState !== ws.OPEN || stopped) return
      const previous = active
      active = ws
      phase = 'auth'
      if (previous && previous !== ws) {
        rejectAll()
        previous.close(CLOSE_REPLACED, 'substituída')
      }
      send(ws, { t: 'welcome' })
      everConnected = true
      log('extensão conectada')
    }

    function deny(reason: DeniedReason): void {
      send(ws, { t: 'denied', reason })
      phase = 'done'
      ws.close(CLOSE_DENIED, 'negado')
    }

    function onAuthenticated(m: BridgeMessage | null): void {
      if (!m) return
      switch (m.t) {
        case 'tab-state': {
          const { t: _t, ...tab } = m
          registry.setTab(tab)
          break
        }
        case 'tab-gone':
          registry.removeTab(m.tabId)
          break
        case 'sync':
          registry.replaceAll(m.tabs)
          break
        case 'send':
          opts.onSend?.(m.origin, m.ids)
          break
        case 'ping':
          send(ws, { t: 'pong' })
          break
        case 'res': {
          const p = pending.get(m.id)
          if (!p) break
          pending.delete(m.id)
          clearTimeout(p.timer)
          if (m.ok) p.resolve(m.data)
          else p.reject(new Error(m.error))
          break
        }
        default:
          break
      }
    }
  }

  function listen(): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const onError = (e: NodeJS.ErrnoException) => {
        http.off('listening', onListening)
        if (e.code === 'EADDRINUSE') resolve(false)
        else reject(e)
      }
      const onListening = () => {
        http.off('error', onError)
        resolve(true)
      }
      http.once('error', onError)
      http.once('listening', onListening)
      http.listen(port, BRIDGE_HOST)
    })
  }

  async function attempt(): Promise<void> {
    if (stopped) return
    if (await listen()) {
      if (stopped) {
        await new Promise<void>((r) => http.close(() => r()))
        return
      }
      status = { state: 'listening' }
      log(`ouvindo em ws://${BRIDGE_HOST}:${port}`)
      return
    }
    const byPxa = await isPxaOnPort(port)
    if (stopped) return
    if (status.state !== 'busy' || status.byPxa !== byPxa) {
      log(byPxa ? `porta ${port} ocupada por outro Servidor PxA` : `porta ${port} ocupada por outro programa`)
    }
    status = { state: 'busy', byPxa }
    retryTimer = setTimeout(() => {
      retryTimer = null
      attempt().catch((e: unknown) => log(`erro ao ocupar a porta: ${String(e)}`))
    }, retryMs)
  }

  /** Solta a porta: derruba a extensão (ela reconecta na Porta das Configurações) e esquece as abas. */
  async function closeListener(): Promise<void> {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
    active = null
    registry.clear()
    rejectAll()
    for (const ws of wss.clients) ws.terminate()
    if (http.listening) {
      http.closeAllConnections()
      await new Promise<void>((r) => http.close(() => r()))
    }
  }

  return {
    port(): number {
      return port
    },

    /**
     * PORTA-01: passa a ouvir em `next` sem reiniciar o processo. Ocupada (por quem for) = recusa e fica na atual.
     * O `wss` (noServer) continua o mesmo; só o `http` fecha e volta a ouvir.
     */
    async moveTo(next: number): Promise<MoveResult> {
      if (next === port && status.state === 'listening') return { ok: true }
      if (!(await portIsFree(next))) return { ok: false, reason: 'busy' }
      const previous = port
      await closeListener()
      port = next
      if (await listen()) {
        status = { state: 'listening' }
        log(`ouvindo em ws://${BRIDGE_HOST}:${port}`)
        return { ok: true }
      }
      // Alguém ocupou entre a checagem e o listen: volta para a anterior.
      port = previous
      await attempt()
      return { ok: false, reason: 'busy' }
    },

    start(): Promise<void> {
      stopped = false
      return attempt()
    },

    async stop(): Promise<void> {
      stopped = true
      await closeListener()
      await new Promise<void>((r) => wss.close(() => r()))
      status = { state: 'starting' }
    },

    status(): BridgeStatus {
      return status
    },

    connected(): boolean {
      return active !== null
    },

    /** VIVO-01: a extensão já se autenticou nesta sessão (caiu = o navegador encerrou o background; ela volta). */
    everConnected(): boolean {
      return everConnected
    },

    request<T>(op: Req['op'], tabId: number, args: unknown, timeoutMs: number): Promise<T> {
      const ws = active
      if (!ws) return Promise.reject(new Error('sem-conexao'))
      const id = randomUUID()
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error('timeout'))
        }, timeoutMs)
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
        send(ws, { t: 'req', id, op, tabId, args })
      })
    },
  }
}

export type Bridge = ReturnType<typeof createBridge>
