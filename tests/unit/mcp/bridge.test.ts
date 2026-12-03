// @vitest-environment node
import { createServer as createHttpServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'
import { BRIDGE_VERSION, CLOSE_DENIED, CLOSE_REPLACED, type BridgeMessage, type TabState } from '../../../lib/bridge-protocol'
import { createBridge, DISCONNECTED } from '../../../packages/pxa-mcp/src/bridge'
import { createPairing, type StoredToken, type TokenStore } from '../../../packages/pxa-mcp/src/pairing'
import { createRegistry } from '../../../packages/pxa-mcp/src/registry'

const ORIGIN = 'chrome-extension://abcdefghijklmnop'

type Bridge = ReturnType<typeof createBridge>
const bridges: Bridge[] = []
const clients: WebSocket[] = []
const servers: Server[] = []

afterEach(async () => {
  for (const c of clients.splice(0)) c.terminate()
  await Promise.all(bridges.splice(0).map((b) => b.stop()))
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))))
})

function memoryStore(): TokenStore {
  let saved: StoredToken[] = []
  return {
    async load() {
      return saved
    },
    async save(t) {
      saved = t
    },
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createNetServer()
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      s.close(() => resolve(port))
    })
  })
}

async function setup(opts: { port?: number; retryMs?: number } = {}) {
  const port = opts.port ?? (await freePort())
  const pairing = createPairing(memoryStore())
  const registry = createRegistry()
  const onSend = vi.fn()
  const bridge = createBridge({ port, pairing, registry, retryMs: opts.retryMs ?? 50, log: () => {}, onSend })
  bridges.push(bridge)
  await bridge.start()
  return { port, pairing, registry, bridge, onSend }
}

interface Client {
  ws: WebSocket
  messages: BridgeMessage[]
  next(): Promise<BridgeMessage>
  closed: Promise<{ code: number; reason: string }>
  send(m: unknown): void
}

function connect(port: number, origin = ORIGIN): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { origin })
    clients.push(ws)
    const messages: BridgeMessage[] = []
    const waiters: ((m: BridgeMessage) => void)[] = []
    ws.on('message', (data) => {
      const m = JSON.parse(String(data)) as BridgeMessage
      const w = waiters.shift()
      if (w) w(m)
      else messages.push(m)
    })
    const closed = new Promise<{ code: number; reason: string }>((r) =>
      ws.on('close', (code, reason) => r({ code, reason: String(reason) })),
    )
    ws.once('open', () =>
      resolve({
        ws,
        messages,
        closed,
        next: () => {
          const m = messages.shift()
          return m ? Promise.resolve(m) : new Promise((r) => waiters.push(r))
        },
        send: (m) => ws.send(JSON.stringify(m)),
      }),
    )
    ws.once('error', reject)
  })
}

async function pairAndHello(port: number, pairing: ReturnType<typeof createPairing>) {
  const { code } = pairing.newCode()
  const p = await connect(port)
  p.send({ t: 'pair', code })
  const paired = await p.next()
  await p.closed
  if (paired.t !== 'paired') throw new Error(`esperava paired, veio ${paired.t}`)
  const c = await connect(port)
  c.send({ t: 'hello', token: paired.token, version: BRIDGE_VERSION, browser: 'chrome' })
  const welcome = await c.next()
  return { c, token: paired.token, welcome }
}

function tab(tabId: number, origin = 'http://localhost:3000'): Omit<TabState, 't'> {
  return {
    tabId,
    origin,
    url: `${origin}/`,
    title: 'Página',
    usedAt: tabId,
    annotations: [
      {
        id: `a${tabId}`,
        number: 1,
        note: 'nota',
        hasShot: false,
        hasDrawing: false,
      } as unknown as TabState['annotations'][number],
    ],
  }
}

describe('bridge', () => {
  it('CONE-01 GET /pxa responde que é um PxA; outras rotas 404', async () => {
    const { port, bridge } = await setup()
    expect(bridge.status()).toEqual({ state: 'listening' })
    const res = await fetch(`http://127.0.0.1:${port}/pxa`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pxa: true, version: 1 })
    expect((await fetch(`http://127.0.0.1:${port}/outra`)).status).toBe(404)
  })

  it('CONE-05 upgrade com Origin https://site recebe 403', async () => {
    const { port } = await setup()
    const status = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`, { origin: 'https://site.com' })
      clients.push(ws)
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0))
      ws.on('error', () => resolve(-1))
    })
    expect(status).toBe(403)
  })

  it('CONE-09 probe sem token responde probe-ok e fecha', async () => {
    const { port } = await setup()
    const c = await connect(port)
    c.send({ t: 'probe' })
    expect(await c.next()).toEqual({ t: 'probe-ok', version: BRIDGE_VERSION })
    await c.closed
  })

  it('CONE-04 pair com código válido devolve token e fecha; hello com o token recebe welcome', async () => {
    const { port, pairing, bridge } = await setup()
    const { welcome, token } = await pairAndHello(port, pairing)
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(welcome).toEqual({ t: 'welcome' })
    expect(bridge.connected()).toBe(true)

    const bad = await connect(port)
    bad.send({ t: 'pair', code: 'PXA-ZZZZ' })
    expect(await bad.next()).toMatchObject({ t: 'pair-error' })
    await bad.closed
  })

  it('CONE-05 conexão sem token que manda tab-state é fechada', async () => {
    const { port, registry } = await setup()
    const c = await connect(port)
    c.send({ t: 'tab-state', ...tab(1) })
    const { code } = await c.closed
    expect(code).toBe(1008)
    expect(registry.list()).toEqual([])
  })

  it('CONE-05 hello com token errado recebe denied e close 4003', async () => {
    const { port, pairing, bridge } = await setup()
    await pairAndHello(port, pairing)

    const wrong = await connect(port)
    wrong.send({ t: 'hello', token: 'f'.repeat(64), version: BRIDGE_VERSION, browser: 'chrome' })
    expect(await wrong.next()).toEqual({ t: 'denied', reason: 'token' })
    expect((await wrong.closed).code).toBe(CLOSE_DENIED)
    expect(bridge.connected()).toBe(true)
  })

  it('CONE-05 hello com Origin diferente da do pareamento recebe denied origin; versão diferente recebe denied version', async () => {
    const { port, pairing } = await setup()
    const { token } = await pairAndHello(port, pairing)

    const other = await connect(port, 'moz-extension://outra-extensao')
    other.send({ t: 'hello', token, version: BRIDGE_VERSION, browser: 'firefox' })
    expect(await other.next()).toEqual({ t: 'denied', reason: 'origin' })
    expect((await other.closed).code).toBe(CLOSE_DENIED)

    const old = await connect(port)
    old.send({ t: 'hello', token, version: BRIDGE_VERSION + 1, browser: 'chrome' })
    expect(await old.next()).toEqual({ t: 'denied', reason: 'version' })
    expect((await old.closed).code).toBe(CLOSE_DENIED)
  })

  it('CONE-12 segundo hello válido fecha o primeiro com 4001', async () => {
    const { port, pairing, bridge } = await setup()
    const { c: first, token } = await pairAndHello(port, pairing)
    const second = await connect(port)
    second.send({ t: 'hello', token, version: BRIDGE_VERSION, browser: 'chrome' })
    expect(await second.next()).toEqual({ t: 'welcome' })
    expect((await first.closed).code).toBe(CLOSE_REPLACED)
    expect(bridge.connected()).toBe(true)

    second.send({ t: 'ping' })
    expect(await second.next()).toEqual({ t: 'pong' })
  })

  it('LER-03 tab-state chega ao registry; LER-04 tab-gone remove; LER-06 sync substitui', async () => {
    const { port, pairing, registry } = await setup()
    const { c } = await pairAndHello(port, pairing)

    c.send({ t: 'tab-state', ...tab(1) })
    await vi.waitFor(() => expect(registry.list().map((i) => i.annotation.id)).toEqual(['a1']))

    c.send({ t: 'tab-gone', tabId: 1 })
    await vi.waitFor(() => expect(registry.list()).toEqual([]))

    c.send({ t: 'tab-state', ...tab(2) })
    c.send({ t: 'sync', tabs: [tab(3), tab(4, 'http://localhost:4000')] })
    await vi.waitFor(() => expect(registry.list().map((i) => i.annotation.id).sort()).toEqual(['a3', 'a4']))

    c.ws.close()
    await vi.waitFor(() => expect(registry.list()).toEqual([]))
  })

  it('request resolve com res ok, rejeita com res erro, rejeita no timeout e na queda da conexão', async () => {
    const { port, pairing, bridge } = await setup()
    await expect(bridge.request('get', 1, {}, 1000)).rejects.toThrow('sem-conexao')

    const { c } = await pairAndHello(port, pairing)

    const ok = bridge.request<{ x: number }>('get', 7, { id: 'a' }, 1000)
    const req = await c.next()
    expect(req).toMatchObject({ t: 'req', op: 'get', tabId: 7, args: { id: 'a' } })
    if (req.t !== 'req') throw new Error('esperava req')
    c.send({ t: 'res', id: req.id, ok: true, data: { x: 1 } })
    await expect(ok).resolves.toEqual({ x: 1 })

    const fail = bridge.request('resolve', 7, {}, 1000)
    const req2 = await c.next()
    if (req2.t !== 'req') throw new Error('esperava req')
    c.send({ t: 'res', id: req2.id, ok: false, error: 'aba sumiu' })
    await expect(fail).rejects.toThrow('aba sumiu')

    await expect(bridge.request('get', 7, {}, 30)).rejects.toThrow('timeout')
    await c.next() // descarta o req do timeout

    const dropped = bridge.request('highlight', 7, {}, 5000)
    await c.next()
    c.ws.close()
    await expect(dropped).rejects.toThrow(DISCONNECTED)
    await vi.waitFor(() => expect(bridge.connected()).toBe(false))
  })

  it('CONE-02 porta ocupada por outro PxA → busy byPxa=true; por outro programa → byPxa=false; assume quando a porta libera', async () => {
    // Outro PxA na porta
    const first = await setup()
    const second = await setup({ port: first.port, retryMs: 30 })
    expect(second.bridge.status()).toEqual({ state: 'busy', byPxa: true })
    await first.bridge.stop()
    await vi.waitFor(() => expect(second.bridge.status()).toEqual({ state: 'listening' }), { timeout: 2000 })
    const res = await fetch(`http://127.0.0.1:${first.port}/pxa`)
    expect(await res.json()).toEqual({ pxa: true, version: 1 })

    // Outro programa na porta
    const port = await freePort()
    const foreign = createHttpServer((_req, res) => res.writeHead(404).end())
    servers.push(foreign)
    await new Promise<void>((r) => foreign.listen(port, '127.0.0.1', () => r()))
    const third = await setup({ port, retryMs: 30 })
    expect(third.bridge.status()).toEqual({ state: 'busy', byPxa: false })
    servers.splice(servers.indexOf(foreign), 1)
    foreign.closeAllConnections()
    await new Promise<void>((r) => foreign.close(() => r()))
    await vi.waitFor(() => expect(third.bridge.status()).toEqual({ state: 'listening' }), { timeout: 2000 })
  })

  it('ENVI-05 send da extensão autenticada chega ao onSend, depois do estado mandado antes', async () => {
    const { port, pairing, registry, onSend } = await setup()
    const { c } = await pairAndHello(port, pairing)
    c.send({ t: 'tab-state', ...tab(1) })
    c.send({ t: 'send', origin: 'http://localhost:3000', ids: ['a1'] })
    await vi.waitFor(() => expect(onSend).toHaveBeenCalledWith('http://localhost:3000', ['a1']))
    expect(registry.list().map((i) => i.annotation.id)).toEqual(['a1']) // o estado chegou antes
  })

  it('ENVI-05 send numa conexão sem token é fechado e não vira notificação', async () => {
    const { port, onSend } = await setup()
    const c = await connect(port)
    c.send({ t: 'send', origin: 'http://localhost:3000', ids: ['a1'] })
    expect((await c.closed).code).toBe(1008)
    expect(onSend).not.toHaveBeenCalled()
  })
})

describe('trocar de porta (PORTA-01)', () => {
  it('PORTA-01 moveTo porta livre: passa a ouvir na nova e solta a antiga', async () => {
    const { port: old, bridge } = await setup()
    const next = await freePort()
    await expect(bridge.moveTo(next)).resolves.toEqual({ ok: true })
    expect(bridge.port()).toBe(next)
    expect(bridge.status()).toEqual({ state: 'listening' })
    expect((await fetch(`http://127.0.0.1:${next}/pxa`)).status).toBe(200)
    await expect(fetch(`http://127.0.0.1:${old}/pxa`)).rejects.toThrow()
  })

  it('PORTA-01 moveTo porta ocupada: recusa e continua na antiga', async () => {
    const { port: old, bridge } = await setup()
    const busy = createHttpServer()
    servers.push(busy)
    const next = await freePort()
    await new Promise<void>((r) => busy.listen(next, '127.0.0.1', r))
    await expect(bridge.moveTo(next)).resolves.toEqual({ ok: false, reason: 'busy' })
    expect(bridge.port()).toBe(old)
    expect(bridge.status()).toEqual({ state: 'listening' })
    expect((await fetch(`http://127.0.0.1:${old}/pxa`)).status).toBe(200)
  })

  it('PORTA-01 moveTo a mesma porta não derruba a conexão', async () => {
    const { port, pairing, bridge } = await setup()
    await pairAndHello(port, pairing)
    await vi.waitFor(() => expect(bridge.connected()).toBe(true))
    await expect(bridge.moveTo(port)).resolves.toEqual({ ok: true })
    expect(bridge.connected()).toBe(true)
  })
})

