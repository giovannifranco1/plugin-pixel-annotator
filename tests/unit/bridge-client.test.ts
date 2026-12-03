import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createBridgeClient, toneOf, WAKE_MIN_GAP_MS, type BridgeStatus, type WebSocketLike } from '@/lib/bridge-client'
import { BRIDGE_VERSION, CLOSE_DENIED, CLOSE_REPLACED, KEEPALIVE_MS, type BridgeMessage, type Req, type Res } from '@/lib/bridge-protocol'

class FakeSocket implements WebSocketLike {
  readyState = 0
  sent: BridgeMessage[] = []
  closedWith: number | undefined
  onopen: WebSocketLike['onopen'] = null
  onmessage: WebSocketLike['onmessage'] = null
  onclose: WebSocketLike['onclose'] = null
  onerror: WebSocketLike['onerror'] = null
  constructor(readonly url: string) {}
  send(data: string) { this.sent.push(JSON.parse(data) as BridgeMessage) }
  close(code?: number) { this.readyState = 3; this.closedWith = code ?? 1000 }
  open() { this.readyState = 1; this.onopen?.({} as Event) }
  receive(m: BridgeMessage) { this.onmessage?.({ data: JSON.stringify(m) } as MessageEvent) }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code } as CloseEvent) }
  get detached() { return !this.onopen && !this.onmessage && !this.onclose && !this.onerror }
}

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

function setup(opts: { token?: string | null; onRequest?: (r: Req) => Promise<Res> } = {}) {
  const sockets: FakeSocket[] = []
  let token: string | null = opts.token === undefined ? 'tok' : opts.token
  const statuses: BridgeStatus[] = []
  const onConnected = vi.fn()
  const setToken = vi.fn(async (t: string | null) => { token = t })
  const getToken = vi.fn(async () => token)
  const client = createBridgeClient({
    socket: (url) => { const s = new FakeSocket(url); sockets.push(s); return s },
    getToken,
    setToken,
    port: () => 7357,
    browser: 'chrome',
    onRequest: opts.onRequest ?? (async (r) => ({ t: 'res', id: r.id, ok: true, data: null })),
    onConnected,
  })
  client.onStatus((s) => statuses.push(s))
  const at = (i: number): FakeSocket => { const s = sockets[i]; if (!s) throw new Error(`sem socket ${i}`); return s }
  const last = () => at(sockets.length - 1)
  /** Abre o último socket e responde welcome ao hello. */
  const welcome = async () => { last().open(); last().receive({ t: 'welcome' }); await flush() }
  return { client, sockets, at, last, statuses, onConnected, setToken, getToken, welcome }
}

describe('bridge-client', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }) })
  afterEach(() => { vi.useRealTimers() })

  test('start sem token fica unpaired e não abre socket', async () => {
    const h = setup({ token: null })
    await h.client.start()
    expect(h.client.status()).toEqual({ state: 'unpaired' })
    expect(h.sockets).toHaveLength(0)
  })

  test('start com token manda hello e fica connected no welcome', async () => {
    const h = setup()
    await h.client.start()
    expect(h.client.status()).toEqual({ state: 'connecting' })
    expect(h.last().url).toBe('ws://127.0.0.1:7357')
    h.last().open()
    expect(h.last().sent).toEqual([{ t: 'hello', token: 'tok', version: BRIDGE_VERSION, browser: 'chrome' }])
    h.last().receive({ t: 'welcome' })
    await flush()
    expect(h.client.status()).toEqual({ state: 'connected' })
    expect(h.onConnected).toHaveBeenCalledTimes(1)
    h.client.stop()
  })

  test('CONE-04 pair abre conexão sem token, guarda o token recebido e reconecta com hello', async () => {
    const h = setup({ token: null })
    await h.client.start()
    const p = h.client.pair('PXA-4F9K')
    await flush()
    const pairSock = h.at(0)
    pairSock.open()
    expect(pairSock.sent).toEqual([{ t: 'pair', code: 'PXA-4F9K' }])
    pairSock.receive({ t: 'paired', token: 'novo' })
    expect(await p).toEqual({ ok: true })
    expect(h.setToken).toHaveBeenCalledWith('novo')
    expect(pairSock.closedWith).toBeDefined()
    expect(pairSock.detached).toBe(true)
    expect(h.sockets).toHaveLength(2)
    h.last().open()
    expect(h.last().sent).toEqual([{ t: 'hello', token: 'novo', version: BRIDGE_VERSION, browser: 'chrome' }])
    h.last().receive({ t: 'welcome' })
    await flush()
    expect(h.client.status()).toEqual({ state: 'connected' })
    h.client.stop()
  })

  test('CONE-04 pair com conexão rodando troca pela autenticada com o token novo', async () => {
    const h = setup({ token: 'velho' })
    await h.client.start()
    await h.welcome()
    const old = h.last()
    const p = h.client.pair('PXA-AAAA')
    await flush()
    h.last().open()
    h.last().receive({ t: 'paired', token: 'novo' })
    expect(await p).toEqual({ ok: true })
    expect(old.detached).toBe(true)
    h.last().open()
    expect(h.last().sent[0]).toMatchObject({ t: 'hello', token: 'novo' })
    h.client.stop()
  })

  test('CONE-06 pair-error mantém unpaired com o motivo', async () => {
    const h = setup({ token: null })
    await h.client.start()
    const p = h.client.pair('PXA-ERRO')
    await flush()
    h.last().open()
    h.last().receive({ t: 'pair-error', reason: 'expired' })
    expect(await p).toEqual({ ok: false, reason: 'expired' })
    expect(h.client.status()).toEqual({ state: 'unpaired' })
    expect(h.setToken).not.toHaveBeenCalled()
    expect(h.sockets).toHaveLength(1)
  })

  test('CONE-06 pair sem servidor devolve no-server', async () => {
    const h = setup({ token: null })
    await h.client.start()
    const p = h.client.pair('PXA-AAAA')
    await flush()
    h.last().drop()
    expect(await p).toEqual({ ok: false, reason: 'no-server' })
  })

  test('CONE-07 queda reconecta com backoff 1s, 2s, 4s e depois a cada 5s (servidor local volta rápido) sem pedir pareamento', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    h.last().drop()
    const delays = [1000, 2000, 4000, 5000, 5000, 5000]
    for (const ms of delays) {
      expect(h.client.status()).toEqual({ state: 'disconnected', retryInMs: ms, reason: 'server-gone' })
      const n = h.sockets.length
      await vi.advanceTimersByTimeAsync(ms - 1)
      expect(h.sockets).toHaveLength(n)
      await vi.advanceTimersByTimeAsync(1)
      await flush()
      expect(h.sockets).toHaveLength(n + 1)
      expect(h.client.status()).toEqual({ state: 'connecting' })
      h.last().drop()
    }
    // sucesso zera o backoff
    await vi.advanceTimersByTimeAsync(5000)
    await flush()
    await h.welcome()
    h.last().drop()
    expect(h.client.status()).toEqual({ state: 'disconnected', retryInMs: 1000, reason: 'server-gone' })
    expect(h.setToken).not.toHaveBeenCalled()
    h.client.stop()
  })

  test('CONE-08 disconnect fecha e apaga o token', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    const s = h.last()
    await h.client.disconnect()
    expect(s.closedWith).toBeDefined()
    expect(s.detached).toBe(true)
    expect(h.setToken).toHaveBeenCalledWith(null)
    expect(h.client.status()).toEqual({ state: 'unpaired' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(h.sockets).toHaveLength(1)
  })

  test('CONE-09 probe mede o tempo; sem servidor → ok false', async () => {
    const h = setup({ token: null })
    const p = h.client.probe()
    await flush()
    const s = h.last()
    s.open()
    expect(s.sent).toEqual([{ t: 'probe' }])
    await vi.advanceTimersByTimeAsync(42)
    s.receive({ t: 'probe-ok', version: BRIDGE_VERSION })
    expect(await p).toEqual({ ok: true, ms: 42 })
    expect(s.detached).toBe(true)

    const p2 = h.client.probe()
    await flush()
    h.last().drop()
    expect(await p2).toEqual({ ok: false })

    const p3 = h.client.probe()
    await flush()
    const silent = h.last()
    await vi.advanceTimersByTimeAsync(3000)
    expect(await p3).toEqual({ ok: false })
    expect(silent.closedWith).toBeDefined()
  })

  test('CONE-11 ping a cada 20s; wake() reconecta na hora', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    const s = h.last()
    const pings = () => s.sent.filter((m) => m.t === 'ping').length
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS - 1)
    expect(pings()).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(pings()).toBe(1)
    s.receive({ t: 'pong' })
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS)
    expect(pings()).toBe(2)

    s.drop()
    expect(h.client.status()).toMatchObject({ state: 'disconnected', retryInMs: 1000 })
    const n = h.sockets.length
    h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(n + 1)
    expect(h.client.status()).toEqual({ state: 'connecting' })
    // o timer do backoff foi cancelado: não abre outro socket
    await vi.advanceTimersByTimeAsync(1000)
    expect(h.sockets).toHaveLength(n + 1)
    h.client.stop()
  })

  test('CONE-11 wake() em rajada não fura o backoff: no máximo uma tentativa por WAKE_MIN_GAP_MS', async () => {
    const h = setup()
    await h.client.start()
    h.last().drop() // servidor fora do ar
    expect(h.client.status()).toMatchObject({ state: 'disconnected', retryInMs: 1000 })
    // última tentativa agora há pouco: wake não reconecta
    for (let i = 0; i < 10; i++) h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(WAKE_MIN_GAP_MS - 1)
    h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(1)
    // passado o intervalo (aqui junto com o timer de 1s), uma tentativa só
    await vi.advanceTimersByTimeAsync(1)
    await flush()
    expect(h.sockets).toHaveLength(2)
    h.last().drop()
    expect(h.client.status()).toMatchObject({ state: 'disconnected', retryInMs: 2000 })
    for (let i = 0; i < 10; i++) h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(2)
    // 1s depois da última tentativa, wake reconecta antes do backoff de 2s; o backoff continua crescendo
    await vi.advanceTimersByTimeAsync(WAKE_MIN_GAP_MS)
    h.client.wake()
    h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(3)
    h.last().drop()
    expect(h.client.status()).toMatchObject({ state: 'disconnected', retryInMs: 4000 })
    h.client.stop()
  })

  test('token lido do storage uma vez; pair, disconnect e denied fazem ler de novo', async () => {
    const h = setup()
    await h.client.start()
    h.last().drop()
    await vi.advanceTimersByTimeAsync(1000)
    await flush()
    h.last().drop()
    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(h.sockets).toHaveLength(3)
    expect(h.getToken).toHaveBeenCalledTimes(1)

    await h.client.disconnect()
    h.client.reconnect()
    await flush()
    expect(h.getToken).toHaveBeenCalledTimes(2)
    expect(h.client.status()).toEqual({ state: 'unpaired' })

    const p = h.client.pair('PXA-AAAA')
    await flush()
    h.last().open()
    h.last().receive({ t: 'paired', token: 'novo' })
    expect(await p).toEqual({ ok: true })
    expect(h.getToken).toHaveBeenCalledTimes(3)
    h.last().open()
    expect(h.last().sent[0]).toMatchObject({ t: 'hello', token: 'novo' })

    h.last().receive({ t: 'denied', reason: 'token' })
    await flush()
    h.client.reconnect()
    await flush()
    expect(h.getToken).toHaveBeenCalledTimes(4)
    expect(h.client.status()).toEqual({ state: 'unpaired' })
    h.client.stop()
  })

  test('CONE-12 close 4001 fica disconnected/replaced e não reconecta sozinho', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    h.last().drop(CLOSE_REPLACED)
    expect(h.client.status()).toEqual({ state: 'disconnected', reason: 'replaced' })
    await vi.advanceTimersByTimeAsync(120_000)
    expect(h.sockets).toHaveLength(1)
    expect(h.last().sent.filter((m) => m.t === 'ping')).toHaveLength(0)
  })

  test('CONE-12 wake() (ping de aba) não reconecta em replaced; reconnect() reconecta', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    h.last().drop(CLOSE_REPLACED)
    h.client.wake()
    await flush()
    expect(h.sockets).toHaveLength(1)
    expect(h.client.status()).toEqual({ state: 'disconnected', reason: 'replaced' })
    h.client.reconnect()
    await flush()
    expect(h.sockets).toHaveLength(2)
    await h.welcome()
    expect(h.client.status()).toEqual({ state: 'connected' })
    h.client.stop()
  })

  test('denied origin vira unpaired com dica; denied version fica parado sem retry', async () => {
    for (const reason of ['origin', 'token'] as const) {
      const h = setup()
      await h.client.start()
      h.last().open()
      h.last().receive({ t: 'denied', reason })
      h.last().drop(CLOSE_DENIED)
      await flush()
      expect(h.setToken).toHaveBeenCalledWith(null)
      expect(h.client.status()).toEqual({ state: 'unpaired', hint: 'novo-codigo' })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(h.sockets).toHaveLength(1)
    }

    const h = setup()
    await h.client.start()
    h.last().open()
    h.last().receive({ t: 'denied', reason: 'version' })
    h.last().drop(CLOSE_DENIED)
    await flush()
    expect(h.client.status()).toEqual({ state: 'disconnected', reason: 'version' })
    expect(h.setToken).not.toHaveBeenCalled()
    h.client.wake()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(h.sockets).toHaveLength(1)
  })

  test('req é despachado para onRequest e a resposta volta com o mesmo id', async () => {
    const onRequest = vi.fn(async (r: Req): Promise<Res> => {
      if (r.op === 'resolve') throw new Error('falhou')
      return { t: 'res', id: r.id, ok: true, data: { tab: r.tabId } }
    })
    const h = setup({ onRequest })
    await h.client.start()
    await h.welcome()
    const req: Req = { t: 'req', id: 'r1', op: 'get', tabId: 7, args: { id: 'a' } }
    h.last().receive(req)
    await flush()
    expect(onRequest).toHaveBeenCalledWith(req)
    expect(h.last().sent).toContainEqual({ t: 'res', id: 'r1', ok: true, data: { tab: 7 } })
    h.last().receive({ t: 'req', id: 'r2', op: 'resolve', tabId: 7, args: {} })
    await flush()
    expect(h.last().sent).toContainEqual({ t: 'res', id: 'r2', ok: false, error: 'falhou' })
    h.client.stop()
  })

  test('send descarta se não conectado; onStatus avisa e pode ser removido', async () => {
    const h = setup()
    await h.client.start()
    h.client.send({ t: 'tab-gone', tabId: 1 })
    h.last().open()
    expect(h.last().sent.map((m) => m.t)).toEqual(['hello'])
    h.last().receive({ t: 'welcome' })
    await flush()
    h.client.send({ t: 'tab-gone', tabId: 1 })
    expect(h.last().sent).toContainEqual({ t: 'tab-gone', tabId: 1 })
    expect(h.statuses.map((s) => s.state)).toEqual(['connecting', 'connected'])
    const fn = vi.fn()
    const off = h.client.onStatus(fn)
    off()
    h.last().drop()
    expect(fn).not.toHaveBeenCalled()
    h.client.stop()
  })

  test('stop limpa timers e fecha sockets (inclusive probe pendente)', async () => {
    const h = setup()
    await h.client.start()
    await h.welcome()
    const p = h.client.probe()
    await flush()
    h.client.stop()
    expect(await p).toEqual({ ok: false })
    for (const s of h.sockets) expect(s.detached).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('WebSocket real satisfaz WebSocketLike', () => {
    const make: (url: string) => WebSocketLike = (url) => new WebSocket(url)
    expect(typeof make).toBe('function')
  })
})

describe('toneOf', () => {
  test('CONX-01 uma cor por estado, a mesma nas Configurações e no Painel', () => {
    const cases: Array<[BridgeStatus, string]> = [
      [{ state: 'connected' }, 'ok'],
      [{ state: 'connecting' }, 'wait'],
      [{ state: 'disconnected', retryInMs: 1000, reason: 'server-gone' }, 'wait'],
      [{ state: 'unpaired' }, 'idle'],
      [{ state: 'disconnected', reason: 'replaced' }, 'alert'],
      [{ state: 'disconnected', reason: 'version' }, 'alert'],
    ]
    for (const [s, tone] of cases) expect(toneOf(s)).toBe(tone)
  })
})
