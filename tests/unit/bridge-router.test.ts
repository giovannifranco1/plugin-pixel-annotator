import { describe, expect, test, vi } from 'vitest'
import { createBridgeRouter, type RouterClient } from '@/lib/bridge-router'
import type { BridgeStatus } from '@/lib/bridge-client'
import { MAX_SEND_IDS, type BridgeMessage, type Req } from '@/lib/bridge-protocol'
import { defaultProfile, type Profile } from '@/lib/profile'
import type { BridgeTabInfo, PxaMessage } from '@/lib/messages'
import { portPair } from './fixtures/ports'

const ORIGIN = 'http://localhost:3000'

function info(over: Partial<BridgeTabInfo> = {}): BridgeTabInfo {
  return { origin: ORIGIN, url: `${ORIGIN}/app`, title: 'App', usedAt: 1, annotations: [], ...over }
}

function fakeClient(initial: BridgeStatus = { state: 'connected' }) {
  let status = initial
  const listeners = new Set<(s: BridgeStatus) => void>()
  const client = {
    sent: [] as BridgeMessage[],
    send: vi.fn((m: BridgeMessage) => { client.sent.push(m) }),
    status: () => status,
    onStatus: (fn: (s: BridgeStatus) => void) => { listeners.add(fn); return () => listeners.delete(fn) },
    wake: vi.fn(),
    reconnect: vi.fn(),
    pair: vi.fn(async () => ({ ok: true as const })),
    probe: vi.fn(async () => ({ ok: true as const, ms: 3 })),
    disconnect: vi.fn(async () => {}),
    setStatus(s: BridgeStatus) { status = s; for (const fn of listeners) fn(s) },
  }
  return client satisfies RouterClient & Record<string, unknown>
}

function setup(over: { profile?: Partial<Profile>; status?: BridgeStatus; reply?: (tabId: number, msg: PxaMessage) => unknown } = {}) {
  let profile: Profile = { ...defaultProfile(), ...over.profile }
  const client = fakeClient(over.status)
  const tabSend = vi.fn(async (tabId: number, msg: PxaMessage) => over.reply?.(tabId, msg) ?? { ok: true, data: { tabId } })
  const openOptions = vi.fn(async () => {})
  const broadcast = vi.fn()
  const router = createBridgeRouter({ client, profile: () => profile, tabs: { send: tabSend }, openOptions, broadcast })
  const fromTab = (tabId: number, msg: PxaMessage) => router.onMessage(msg, { tab: { id: tabId } })
  const fromPage = (msg: PxaMessage) => router.onMessage(msg, {})
  const setProfile = (p: Partial<Profile>) => {
    const prev = profile
    profile = { ...profile, ...p }
    router.profileChanged(prev, profile)
  }
  return { router, client, tabSend, openOptions, broadcast, fromTab, fromPage, setProfile }
}

const req = (over: Partial<Req> = {}): Req => ({ t: 'req', id: 'r1', op: 'get', tabId: 1, args: { id: 'a1' }, ...over })

describe('bridge-router', () => {
  test('LER-03 bridge-state de aba liberada vira tab-state', async () => {
    const { client, fromTab } = setup()
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(client.sent).toEqual([{ t: 'tab-state', tabId: 1, ...info() }])
  })

  test('SITE-01 aba de site fora da lista não é enviada e pedido para ela responde site-blocked', async () => {
    const { client, fromTab, router, tabSend } = setup({ profile: { sites: ['http://outro:8080'] } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(client.sent.some((m) => m.t === 'tab-state')).toBe(false)
    expect(client.sent).toContainEqual({ t: 'tab-gone', tabId: 1 })
    const res = await router.onRequest(req())
    expect(res).toEqual({ t: 'res', id: 'r1', ok: false, error: 'site-blocked' })
    expect(tabSend).not.toHaveBeenCalled()
    router.onConnected()
    expect(client.sent.at(-1)).toEqual({ t: 'sync', tabs: [] })
  })

  test('SITE-01 mudança em sites reenvia o sync com as abas agora liberadas', async () => {
    const { client, fromTab, setProfile } = setup({ profile: { sites: ['http://outro:8080'] } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    setProfile({ sites: [ORIGIN] })
    expect(client.sent.at(-1)).toEqual({ t: 'sync', tabs: [{ tabId: 1, ...info() }] })
  })

  test('CONE-07 mudança em bridgePort reconecta; outra mudança não', () => {
    const { client, setProfile } = setup()
    setProfile({ sound: false })
    expect(client.reconnect).not.toHaveBeenCalled()
    expect(client.sent).toEqual([])
    setProfile({ bridgePort: 7400 })
    expect(client.reconnect).toHaveBeenCalledTimes(1)
  })

  test('LER-04 tabs.onRemoved e bridge-gone viram tab-gone', async () => {
    const { client, fromTab, router } = setup()
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    await fromTab(2, { type: 'pxa:bridge-state', state: info() })
    await fromTab(1, { type: 'pxa:bridge-gone' })
    router.tabRemoved(2)
    expect(client.sent.slice(2)).toEqual([{ t: 'tab-gone', tabId: 1 }, { t: 'tab-gone', tabId: 2 }])
    expect((await router.onRequest(req({ tabId: 1 }))).ok).toBe(false)
    router.onConnected()
    expect(client.sent.at(-1)).toEqual({ t: 'sync', tabs: [] })
  })

  test('LER-06 ao conectar manda sync com as abas ligadas', async () => {
    const { client, fromTab, router } = setup({ status: { state: 'connecting' } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    await fromTab(2, { type: 'pxa:bridge-state', state: info({ title: 'Outra', usedAt: 5 }) })
    client.sent.length = 0
    router.onConnected()
    expect(client.sent).toEqual([{ t: 'sync', tabs: [{ tabId: 1, ...info() }, { tabId: 2, ...info({ title: 'Outra', usedAt: 5 }) }] }])
  })

  test('CONF-03 highlight/resolve desligados respondem disabled sem tocar na aba', async () => {
    const { fromTab, router, tabSend } = setup({ profile: { claude: { ...defaultProfile().claude, highlight: false, resolve: false } } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await router.onRequest(req({ op: 'highlight' }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'disabled:highlight' })
    expect(await router.onRequest(req({ op: 'resolve' }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'disabled:resolve' })
    expect(tabSend).not.toHaveBeenCalled()
  })

  test('SEGC-03 preview/variants com Pré-visualizar CSS desligado respondem disabled:preview sem tocar na aba', async () => {
    const { fromTab, router, tabSend } = setup({ profile: { claude: { ...defaultProfile().claude, preview: false } } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await router.onRequest(req({ op: 'preview', args: { css: 'x', message: 'm', id: 'a1' } }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'disabled:preview' })
    expect(await router.onRequest(req({ op: 'variants', args: { id: 'a1', variants: [] } }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'disabled:preview' })
    expect(tabSend).not.toHaveBeenCalled()
  })

  test('SEGC-03 preview/variants ligados vão para a aba; site fora da lista continua site-blocked', async () => {
    const { fromTab, router, tabSend } = setup({ reply: () => ({ ok: true, data: { kind: 'nenhuma' } }) })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    const args = { id: 'a1', variants: [{ label: 'A', why: 'w', css: '.a{}' }] }
    expect(await router.onRequest(req({ op: 'variants', args }))).toEqual({ t: 'res', id: 'r1', ok: true, data: { kind: 'nenhuma' } })
    expect(tabSend).toHaveBeenCalledWith(1, { type: 'pxa:bridge-req', op: 'variants', args })
    const blocked = setup({ profile: { sites: ['http://outro:8080'] } })
    await blocked.fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await blocked.router.onRequest(req({ op: 'preview', args: {} }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'site-blocked' })
  })

  test('SCAN-04 status vai para a aba mesmo com todas as ações "Claude pode…" desligadas; site fora da lista é site-blocked', async () => {
    const off = { highlight: false, resolve: false, preview: false }
    const { fromTab, router, tabSend } = setup({ profile: { claude: { ...defaultProfile().claude, ...off } }, reply: () => ({ ok: true, data: 'ok' }) })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    const args = { id: 'a1', state: 'aguardando', message: 'Qual cor?' }
    expect(await router.onRequest(req({ op: 'status', args }))).toEqual({ t: 'res', id: 'r1', ok: true, data: 'ok' })
    expect(tabSend).toHaveBeenCalledWith(1, { type: 'pxa:bridge-req', op: 'status', args })
    const blocked = setup({ profile: { sites: ['http://outro:8080'] } })
    await blocked.fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await blocked.router.onRequest(req({ op: 'status', args }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'site-blocked' })
    expect(blocked.tabSend).not.toHaveBeenCalled()
  })

  test('CONF-03 com as ações ligadas o pedido vai para a aba e a resposta volta com o id', async () => {
    const { fromTab, router, tabSend } = setup({
      reply: (_tabId, msg) => (msg.type === 'pxa:bridge-req' && msg.op === 'resolve' ? { ok: false, error: 'not-found' } : { ok: true, data: 'md' }),
    })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await router.onRequest(req({ op: 'get' }))).toEqual({ t: 'res', id: 'r1', ok: true, data: 'md' })
    expect(tabSend).toHaveBeenCalledWith(1, { type: 'pxa:bridge-req', op: 'get', args: { id: 'a1' } })
    expect(await router.onRequest(req({ id: 'r2', op: 'resolve', args: { id: 'x', summary: 's' } }))).toEqual({ t: 'res', id: 'r2', ok: false, error: 'not-found' })
  })

  test('DEST-05 pedido para aba não ligada responde not-linked', async () => {
    const { router, tabSend } = setup()
    expect(await router.onRequest(req({ tabId: 99 }))).toEqual({ t: 'res', id: 'r1', ok: false, error: 'not-linked' })
    expect(tabSend).not.toHaveBeenCalled()
  })

  test('DEST-05 aba que sumiu sem avisar: o envio falha, responde not-linked e manda tab-gone', async () => {
    const { client, fromTab, router, tabSend } = setup()
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    tabSend.mockRejectedValueOnce(new Error('Receiving end does not exist'))
    expect(await router.onRequest(req())).toEqual({ t: 'res', id: 'r1', ok: false, error: 'not-linked' })
    expect(client.sent.at(-1)).toEqual({ t: 'tab-gone', tabId: 1 })
  })

  test('CONF-01 pxa:open-options abre a página de opções', async () => {
    const { fromTab, openOptions } = setup()
    await fromTab(1, { type: 'pxa:open-options' })
    expect(openOptions).toHaveBeenCalledTimes(1)
  })

  test('LER-06 background reiniciado: ping de aba desconhecida responde resend e o estado reenviado entra no sync', async () => {
    const { client, fromTab, router } = setup()
    expect(await fromTab(1, { type: 'pxa:bridge-ping' })).toEqual({ resend: true })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await fromTab(1, { type: 'pxa:bridge-ping' })).toEqual({ resend: false })
    router.onConnected()
    expect(client.sent.at(-1)).toEqual({ t: 'sync', tabs: [{ tabId: 1, ...info() }] })
  })

  test('LER-07 bridge-reopen de uma aba manda reopen às outras abas da origem mesmo com claude.resolve desligado', async () => {
    const { fromTab, tabSend } = setup({ profile: { claude: { ...defaultProfile().claude, resolve: false } } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    await fromTab(2, { type: 'pxa:bridge-state', state: info() })
    await fromTab(3, { type: 'pxa:bridge-state', state: info({ origin: 'http://outro:8080', url: 'http://outro:8080/' }) })
    await fromTab(1, { type: 'pxa:bridge-reopen', id: 'a1' })
    expect(tabSend).toHaveBeenCalledTimes(1)
    expect(tabSend).toHaveBeenCalledWith(2, { type: 'pxa:bridge-req', op: 'reopen', args: { id: 'a1' } })
  })

  test('CONE-12 ping de aba chama wake e não reconecta em replaced; bridge-reconnect chama reconnect', async () => {
    const { client, fromTab, fromPage, router } = setup({ status: { state: 'disconnected', reason: 'replaced' } })
    await fromTab(1, { type: 'pxa:bridge-ping' })
    expect(client.wake).toHaveBeenCalled()
    expect(client.reconnect).not.toHaveBeenCalled()
    await fromPage({ type: 'pxa:bridge-reconnect' })
    expect(client.reconnect).toHaveBeenCalledTimes(1)
    router.actionClicked()
    expect(client.reconnect).toHaveBeenCalledTimes(2)
  })

  test('VIVO-01 wake (alarme, troca de aba ou janela) só acorda o client; em replaced não reconecta', () => {
    const { client, router } = setup({ status: { state: 'disconnected', reason: 'replaced' } })
    router.wake()
    expect(client.wake).toHaveBeenCalledTimes(1)
    expect(client.reconnect).not.toHaveBeenCalled()
  })

  test('CONE-11 clique no ícone fora de replaced só acorda; mensagem de aba fora da ponte também acorda', () => {
    const { client, router } = setup({ status: { state: 'disconnected', retryInMs: 8000, reason: 'server-gone' } })
    router.actionClicked()
    expect(client.reconnect).not.toHaveBeenCalled()
    expect(client.wake).toHaveBeenCalledTimes(1)
    expect(router.onMessage({ type: 'pxa:capture' }, { tab: { id: 1 } })).toBeUndefined()
    expect(client.wake).toHaveBeenCalledTimes(2)
  })

  test('CONE-07 página de Configurações: status, pair, probe, disconnect e broadcast de mudança', async () => {
    const { client, fromPage, broadcast } = setup({ status: { state: 'unpaired' } })
    expect(await fromPage({ type: 'pxa:bridge-status' })).toEqual({ state: 'unpaired' })
    expect(await fromPage({ type: 'pxa:bridge-pair', code: 'PXA-4F9K' })).toEqual({ ok: true })
    expect(client.pair).toHaveBeenCalledWith('PXA-4F9K')
    expect(await fromPage({ type: 'pxa:bridge-probe' })).toEqual({ ok: true, ms: 3 })
    await fromPage({ type: 'pxa:bridge-disconnect' })
    expect(client.disconnect).toHaveBeenCalledTimes(1)
    client.setStatus({ state: 'connected' })
    expect(broadcast).toHaveBeenCalledWith({ type: 'pxa:bridge-status-changed', status: { state: 'connected' } })
    expect(fromPage({ type: 'pxa:toggle' })).toBeUndefined()
  })

  test('JANE-04 mudança de status vai também para todas as abas ligadas (liberadas ou não), sem token', async () => {
    const { client, fromTab, tabSend, broadcast } = setup({ profile: { sites: ['http://outro:8080'] }, status: { state: 'unpaired' } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    await fromTab(2, { type: 'pxa:bridge-state', state: info({ origin: 'http://outro:8080', url: 'http://outro:8080/' }) })
    client.setStatus({ state: 'connecting' })
    const msg = { type: 'pxa:bridge-status-changed', status: { state: 'connecting' } }
    expect(broadcast).toHaveBeenCalledWith(msg)
    expect(tabSend).toHaveBeenCalledWith(1, msg)
    expect(tabSend).toHaveBeenCalledWith(2, msg)
    // Aba desligada não recebe mais.
    await fromTab(2, { type: 'pxa:bridge-gone' })
    tabSend.mockClear()
    client.setStatus({ state: 'connected' })
    expect(tabSend.mock.calls.map(([id]) => id)).toEqual([1])
    // Aba que sumiu sem avisar: o envio falha e é ignorado.
    tabSend.mockRejectedValueOnce(new Error('Receiving end does not exist'))
    client.setStatus({ state: 'disconnected', reason: 'replaced' })
    await Promise.resolve()
  })

  test('JANE-04 nenhuma mensagem para a aba carrega o token, nem as respostas do pair/status pedidos pela aba', async () => {
    const { client, fromTab, tabSend, router } = setup({ status: { state: 'unpaired' } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    const replies = await Promise.all([
      fromTab(1, { type: 'pxa:bridge-status' }),
      fromTab(1, { type: 'pxa:bridge-pair', code: 'PXA-4F9K' }),
      fromTab(1, { type: 'pxa:bridge-probe' }),
      fromTab(1, { type: 'pxa:bridge-disconnect' }),
      fromTab(1, { type: 'pxa:bridge-reconnect' }),
    ])
    expect(client.pair).toHaveBeenCalledWith('PXA-4F9K')
    expect(client.disconnect).toHaveBeenCalledTimes(1)
    expect(client.reconnect).toHaveBeenCalledTimes(1)
    for (const s of [{ state: 'connecting' }, { state: 'connected' }, { state: 'unpaired', hint: 'novo-codigo' }] as BridgeStatus[]) client.setStatus(s)
    await router.onRequest(req())
    expect(JSON.stringify([replies, tabSend.mock.calls])).not.toMatch(/token/i)
  })

  test('ENVI-04 bridge-send de aba ligada e liberada vira send com a origem da aba e os ids', async () => {
    const { client, fromTab } = setup()
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    const res = await fromTab(1, { type: 'pxa:bridge-send', ids: ['a1', 'a2'] })
    expect(res).toEqual({ ok: true })
    expect(client.sent.at(-1)).toEqual({ t: 'send', origin: ORIGIN, ids: ['a1', 'a2'] })
  })

  test('ENVI-04 bridge-send sem Ponte conectada responde not-connected e não manda nada', async () => {
    const { client, fromTab } = setup({ status: { state: 'disconnected', retryInMs: 1000, reason: 'server-gone' } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await fromTab(1, { type: 'pxa:bridge-send', ids: ['a1'] })).toEqual({ ok: false, error: 'not-connected' })
    expect(client.sent.some((m) => m.t === 'send')).toBe(false)
  })

  test('ENVI-06 bridge-send de origem fora dos Sites liberados responde site-blocked e não manda nada', async () => {
    const { client, fromTab } = setup({ profile: { sites: ['http://outro:8080'] } })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await fromTab(1, { type: 'pxa:bridge-send', ids: ['a1'] })).toEqual({ ok: false, error: 'site-blocked' })
    expect(client.sent.some((m) => m.t === 'send')).toBe(false)
  })

  test('ENVI-04 bridge-send de aba não ligada (ou ids vazios) responde not-linked / bad-args', async () => {
    const { client, fromTab } = setup()
    expect(await fromTab(9, { type: 'pxa:bridge-send', ids: ['a1'] })).toEqual({ ok: false, error: 'not-linked' })
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(await fromTab(1, { type: 'pxa:bridge-send', ids: [] })).toEqual({ ok: false, error: 'bad-args' })
    expect(client.sent.some((m) => m.t === 'send')).toBe(false)
  })

  test('ENVI-04 bridge-send acima do teto do servidor (MAX_SEND_IDS) responde bad-args em vez de sumir no servidor', async () => {
    const { client, fromTab } = setup()
    await fromTab(1, { type: 'pxa:bridge-state', state: info() })
    expect(MAX_SEND_IDS).toBe(100)
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `a${i}`)
    expect(await fromTab(1, { type: 'pxa:bridge-send', ids: ids(101) })).toEqual({ ok: false, error: 'bad-args' })
    expect(client.sent.some((m) => m.t === 'send')).toBe(false)
    expect(await fromTab(1, { type: 'pxa:bridge-send', ids: ids(100) })).toEqual({ ok: true })
  })

  describe('porta persistente por aba (PORT-01)', () => {
    /** Aba ligada com porta: a outra ponta responde aos pedidos com `answer`. */
    /** `answer` devolvendo `null`: a aba não responde. */
    async function linkedWithPort(answer: (op: string, args: unknown) => unknown = () => ({ ok: true, data: 'da-porta' })) {
      const env = setup()
      await env.fromTab(1, { type: 'pxa:bridge-state', state: info() })
      const [bg, tab] = portPair()
      tab.onMessage.addListener((m: any) => {
        const res = m.t === 'req' ? answer(m.op, m.args) : null
        if (res !== null) tab.postMessage({ t: 'res', id: m.id, res })
      })
      env.router.portConnected(bg, 1)
      return { ...env, bg, tab }
    }

    test('pedido do Claude vai pela porta da aba com id e a resposta volta pelo mesmo id; tabs.send não é usado', async () => {
      const { router, tabSend, tab } = await linkedWithPort()
      expect(await router.onRequest(req())).toEqual({ t: 'res', id: 'r1', ok: true, data: 'da-porta' })
      expect(tabSend).not.toHaveBeenCalledWith(1, expect.objectContaining({ type: 'pxa:bridge-req' }))
      expect(tab.posted).toEqual([{ t: 'res', id: expect.any(String), res: { ok: true, data: 'da-porta' } }])
    })

    test('pedidos simultâneos não se misturam', async () => {
      const { router } = await linkedWithPort((op, args) => ({ ok: true, data: (args as { id: string }).id }))
      const [a, b] = await Promise.all([router.onRequest(req({ id: 'x', args: { id: 'A' } })), router.onRequest(req({ id: 'y', args: { id: 'B' } }))])
      expect([a, b]).toEqual([{ t: 'res', id: 'x', ok: true, data: 'A' }, { t: 'res', id: 'y', ok: true, data: 'B' }])
    })

    test('a porta cai (aba fechou, navegou ou desligou): pedido pendente responde not-linked e a aba sai do registro', async () => {
      const { router, client, tab } = await linkedWithPort(() => null)
      const pending = router.onRequest(req())
      tab.disconnect()
      expect(await pending).toEqual({ t: 'res', id: 'r1', ok: false, error: 'not-linked' })
      expect(client.sent.at(-1)).toEqual({ t: 'tab-gone', tabId: 1 })
      expect(await router.onRequest(req({ id: 'r2' }))).toEqual({ t: 'res', id: 'r2', ok: false, error: 'not-linked' })
    })

    test('porta nova da mesma aba substitui a velha (service worker ou script reconectou)', async () => {
      const { router, bg } = await linkedWithPort()
      const [bg2, tab2] = portPair()
      tab2.onMessage.addListener((m: any) => { if (m.t === 'req') tab2.postMessage({ t: 'res', id: m.id, res: { ok: true, data: 'nova' } }) })
      router.portConnected(bg2, 1)
      bg.disconnect() // a velha caindo depois não derruba a nova
      expect(await router.onRequest(req())).toEqual({ t: 'res', id: 'r1', ok: true, data: 'nova' })
    })

    test('Reabrir em outra aba da origem vai pela porta dela', async () => {
      const { fromTab, router, tabSend } = setup()
      await fromTab(1, { type: 'pxa:bridge-state', state: info() })
      await fromTab(2, { type: 'pxa:bridge-state', state: info() })
      const [bg, tab] = portPair()
      const got: unknown[] = []
      tab.onMessage.addListener((m) => got.push(m))
      router.portConnected(bg, 2)
      await fromTab(1, { type: 'pxa:bridge-reopen', id: 'a1' })
      expect(got).toEqual([{ t: 'req', id: expect.any(String), op: 'reopen', args: { id: 'a1' } }])
      expect(tabSend).not.toHaveBeenCalledWith(2, expect.objectContaining({ type: 'pxa:bridge-req' }))
    })

    test('sem porta, resposta vazia da aba (ninguém da ponte escutando) vira not-linked e tira a aba do registro, não no-response', async () => {
      const { client, fromTab, router, tabSend } = setup()
      await fromTab(1, { type: 'pxa:bridge-state', state: info() })
      tabSend.mockResolvedValueOnce(undefined as unknown as object)
      expect(await router.onRequest(req())).toEqual({ t: 'res', id: 'r1', ok: false, error: 'not-linked' })
      expect(client.sent.at(-1)).toEqual({ t: 'tab-gone', tabId: 1 })
    })
  })
})
