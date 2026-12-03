import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createBridgeLink, PORT_RETRY_MS, STATE_DEBOUNCE_MS, type BridgeLink, type BridgeLinkDeps, type MessageListener } from '@/entrypoints/annotator.content/bridge-link'
import { portPair, type FakePort } from './fixtures/ports'
import { createStore } from '@/lib/store'
import { KEEPALIVE_MS, NOT_FOUND_ELEMENT } from '@/lib/bridge-protocol'
import { LABEL_MAX, MESSAGE_MAX, WHY_MAX } from '@/lib/css-guard'
import type { VariantsAnswer } from '@/lib/bridge-protocol'
import type { BridgeReqResponse, PxaMessage } from '@/lib/messages'
import { draft } from './fixtures/annotations'

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

let links: BridgeLink[] = []
let sent: PxaMessage[]
let listener: MessageListener | null

beforeEach(() => {
  vi.useFakeTimers()
  sent = []
  listener = null
})
afterEach(() => {
  // Cada link põe listeners em window: destruir no teardown para não vazar entre testes.
  for (const l of links.splice(0)) l.destroy()
  vi.useRealTimers()
})

function setup(over: Partial<BridgeLinkDeps> = {}) {
  const store = over.store ?? createStore()
  const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
    sent.push(msg)
    return undefined
  })
  const link = createBridgeLink({
    store,
    send,
    listen: (l) => {
      listener = l
      return () => { if (listener === l) listener = null }
    },
    onHighlight: async () => 'sim',
    onPreview: async () => 'manter',
    onVariants: async () => ({ kind: 'nenhuma' }),
    now: () => 1000,
    ...over,
  })
  links.push(link)
  return { store, link, send }
}

const ofType = <T extends PxaMessage['type']>(type: T) => sent.filter((m) => m.type === type) as Extract<PxaMessage, { type: T }>[]

/** happy-dom não tem PageTransitionEvent: Event com `persisted`. */
const pageshow = (persisted: boolean) => Object.assign(new Event('pageshow'), { persisted })

/** Simula `tabs.sendMessage` do background e devolve a resposta dada por `sendResponse`. */
function request(op: string, args: unknown): Promise<BridgeReqResponse> {
  return new Promise((resolve) => {
    const kept = listener!({ type: 'pxa:bridge-req', op, args } as PxaMessage, {}, (r) => resolve(r as BridgeReqResponse))
    expect(kept).toBe(true) // canal aberto: Chrome sem polyfill
  })
}

describe('bridge-link', () => {
  test('LER-03 ativar manda bridge-state com origem, URL, título, usedAt e anotações sem Blob', () => {
    const store = createStore()
    store.add(draft())
    document.title = 'Página'
    setup({ store })
    const [msg] = ofType('pxa:bridge-state')
    expect(msg!.state).toMatchObject({ origin: location.origin, url: location.href, title: 'Página', usedAt: 1000 })
    expect(msg!.state.annotations).toHaveLength(1)
    expect(msg!.state.annotations[0]).toMatchObject({ number: 1, hasShot: true })
    expect(msg!.state.annotations[0]).not.toHaveProperty('shot')
  })

  test('LER-03 mudança no store manda bridge-state em até 150ms (debounce)', () => {
    const { store } = setup()
    sent = []
    store.add(draft())
    store.add(draft())
    vi.advanceTimersByTime(149)
    expect(ofType('pxa:bridge-state')).toHaveLength(0)
    vi.advanceTimersByTime(1)
    const states = ofType('pxa:bridge-state')
    expect(states).toHaveLength(1)
    expect(states[0]!.state.annotations).toHaveLength(2)
  })

  test('LER-03 pointerdown e focus na página atualizam usedAt', () => {
    let t = 1000
    setup({ now: () => t })
    sent = []
    t = 5000
    window.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersByTime(150)
    expect(ofType('pxa:bridge-state').at(-1)!.state.usedAt).toBe(5000)
    t = 9000
    document.body.dispatchEvent(new FocusEvent('focus'))
    vi.advanceTimersByTime(150)
    expect(ofType('pxa:bridge-state').at(-1)!.state.usedAt).toBe(9000)
  })

  test('LER-04 desligar o modo manda bridge-gone', () => {
    const { link, store } = setup()
    sent = []
    store.add(draft())
    link.destroy()
    vi.advanceTimersByTime(KEEPALIVE_MS * 2)
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-gone'])
    expect(listener).toBeNull()
    // Listeners removidos: gestos depois de desligar não mandam nada.
    window.dispatchEvent(new Event('pointerdown'))
    vi.advanceTimersByTime(150)
    expect(sent).toHaveLength(1)
  })

  test('LER-04/VOLT-01 pagehide manda bridge-gone com unloading (religar ao carregar); indo para o bfcache, sem', () => {
    setup()
    sent = []
    const hide = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted })) // happy-dom ignora o init
    hide(false)
    expect(sent).toEqual([{ type: 'pxa:bridge-gone', unloading: true }])
    sent = []
    hide(true)
    expect(sent).toEqual([{ type: 'pxa:bridge-gone' }])
  })

  test('LER-06 ping com resend reenvia o estado; pageshow persisted reenvia o estado', async () => {
    const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-ping' ? { resend: true } : undefined
    })
    setup({ send })
    sent = []
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS)
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-ping', 'pxa:bridge-state'])

    sent = []
    window.dispatchEvent(pageshow(false))
    expect(ofType('pxa:bridge-state')).toHaveLength(0)
    window.dispatchEvent(pageshow(true))
    expect(ofType('pxa:bridge-state')).toHaveLength(1)
  })

  test('LER-06 ping sem resend não reenvia; ping continua a cada 20s', async () => {
    const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-ping' ? { resend: false } : undefined
    })
    setup({ send })
    sent = []
    await vi.advanceTimersByTimeAsync(KEEPALIVE_MS * 2)
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-ping', 'pxa:bridge-ping'])
  })

  test('LER-02 get devolve markdown e imagem base64; sem print, sem imagem', async () => {
    const store = createStore()
    const withShot = store.add(draft({ shot: new Blob([PNG], { type: 'image/png' }) }))
    const noShot = store.add(draft({ shot: null }))
    setup({ store })

    const r = await request('get', { id: withShot.id })
    expect(r.ok).toBe(true)
    const data = (r as { data: { markdown: string; image?: { data: string; mimeType: string } } }).data
    expect(data.markdown).toContain('## #1')
    expect(data.image).toEqual({ data: btoa(String.fromCharCode(...PNG)), mimeType: 'image/png' })

    const r2 = await request('get', { id: noShot.id })
    expect((r2 as { data: { image?: unknown } }).data.image).toBeUndefined()

    expect(await request('get', { id: 'nao-existe' })).toEqual({ ok: false, error: 'not-found' })
  })

  test('LER-02 get manda o composto do Desenho como imagem', async () => {
    const store = createStore()
    const composite = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
    const a = store.add(draft({ drawing: { composite, strokes: [], block: 4 } }))
    setup({ store })
    const r = (await request('get', { id: a.id })) as { data: { image: { data: string } } }
    expect(r.data.image.data).toBe(btoa(String.fromCharCode(1, 2, 3)))
  })

  test('LER-02 get reduz o print grande até caber e desiste sem imagem se não couber', async () => {
    const store = createStore()
    const a = store.add(draft({ shot: new Blob([new Uint8Array(300)], { type: 'image/png' }) }))
    const shrink = vi.fn(async (b: Blob) => new Blob([new Uint8Array(Math.floor(b.size / 2))], { type: 'image/png' }))
    setup({ store, shrink, maxImageBytes: 120 })
    const r = (await request('get', { id: a.id })) as { data: { image: { data: string } } }
    // 300 B → 400 de base64 (grande); 150 → 200 (grande); 75 → 100 (cabe).
    expect(shrink).toHaveBeenCalledTimes(2)
    expect(atob(r.data.image.data)).toHaveLength(75)

    links.splice(0).forEach((l) => l.destroy())
    const fail = vi.fn(async () => { throw new Error('sem canvas') })
    setup({ store, shrink: fail, maxImageBytes: 120 })
    const r2 = (await request('get', { id: a.id })) as { ok: boolean; data: { markdown: string; image?: unknown } }
    expect(r2.ok).toBe(true)
    expect(r2.data.image).toBeUndefined()
    expect(r2.data.markdown).toContain('- **Print:** não enviado (grande demais)')
  })

  test('LER-02 markdown do get diz Print: imagem anexada e não tem o cabeçalho do feedback.md', async () => {
    const store = createStore()
    const a = store.add(draft())
    setup({ store })
    const r = (await request('get', { id: a.id })) as { data: { markdown: string } }
    expect(r.data.markdown).toContain('- **Print:** imagem anexada')
    expect(r.data.markdown).not.toContain('shots/')
    expect(r.data.markdown).not.toContain('Feedback PxA')
    expect(r.data.markdown).not.toContain('Resolva todos')
  })

  test('RESO-01 resolve via pedido marca a anotação; id inexistente → not-found', async () => {
    const store = createStore()
    const a = store.add(draft())
    setup({ store })
    expect(await request('resolve', { id: a.id, summary: 'gap corrigido' })).toEqual({ ok: true, data: 'resolved' })
    expect(store.get(a.id)!.resolution?.summary).toBe('gap corrigido')
    expect(await request('resolve', { id: a.id, summary: 'outro' })).toEqual({ ok: true, data: 'updated' })
    expect(await request('resolve', { id: 'nao-existe', summary: 'x' })).toEqual({ ok: false, error: 'not-found' })
    expect(await request('resolve', { id: a.id })).toEqual({ ok: false, error: 'bad-args' })
  })

  test('RESO-03 reopen via pedido não reenvia bridge-reopen', async () => {
    const store = createStore()
    const a = store.add(draft())
    store.resolve(a.id, 'feito')
    setup({ store })
    expect(await request('reopen', { id: a.id })).toEqual({ ok: true, data: true })
    expect(store.get(a.id)!.resolution).toBeUndefined()
    expect(ofType('pxa:bridge-reopen')).toHaveLength(0)
    expect(await request('reopen', { id: 'nao-existe' })).toEqual({ ok: false, error: 'not-found' })
  })

  test('LER-07 notifyReopen manda bridge-reopen', () => {
    const { link } = setup()
    link.notifyReopen('id-7')
    expect(ofType('pxa:bridge-reopen')).toEqual([{ type: 'pxa:bridge-reopen', id: 'id-7' }])
  })

  test('DEST highlight delega a onHighlight e devolve a resposta; erro vira ok:false', async () => {
    const onHighlight = vi.fn(async () => 'não')
    setup({ onHighlight })
    expect(await request('highlight', { message: 'é esse?' })).toEqual({ ok: true, data: 'não' })
    expect(onHighlight).toHaveBeenCalledWith({ message: 'é esse?' })

    links.splice(0).forEach((l) => l.destroy())
    setup({ onHighlight: () => { throw new Error('not-implemented') } })
    expect(await request('highlight', {})).toEqual({ ok: false, error: 'not-implemented' })
  })

  test('PREV-01 preview por id acha o elemento da anotação e delega a onPreview com o alvo', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onPreview = vi.fn(async () => 'manter' as const)
    setup({ store, onPreview })
    const res = await request('preview', { css: '#alvo { color: red }', message: 'mais forte', id: a.id })
    expect(res).toEqual({ ok: true, data: 'manter' })
    expect(onPreview).toHaveBeenCalledWith(document.getElementById('alvo'), { css: '#alvo { color: red }', message: 'mais forte', annotationId: a.id })
  })

  test('PREV-01 preview por seletor; sem elemento → not-found-element; seletor inválido → bad-selector; UI do PxA não conta', async () => {
    document.body.innerHTML = '<p class="x">a</p><div data-pxa-ignore><i class="y"></i></div>'
    const onPreview = vi.fn(async () => 'desfazer' as const)
    setup({ onPreview })
    expect(await request('preview', { css: 'p { color: red }', message: 'm', selector: 'p.x' })).toEqual({ ok: true, data: 'desfazer' })
    expect(onPreview).toHaveBeenCalledWith(document.querySelector('p.x'), { css: 'p { color: red }', message: 'm', selector: 'p.x' })
    onPreview.mockClear()
    expect(await request('preview', { css: 'p{}', message: 'm', selector: '.nada' })).toEqual({ ok: false, error: NOT_FOUND_ELEMENT })
    expect(await request('preview', { css: 'p{}', message: 'm', selector: 'p[' })).toEqual({ ok: false, error: 'bad-selector' })
    expect(await request('preview', { css: 'p{}', message: 'm', selector: 'i.y' })).toEqual({ ok: false, error: NOT_FOUND_ELEMENT })
    expect(onPreview).not.toHaveBeenCalled()
  })

  test('PREV-01 preview com id inexistente → not-found; elemento da anotação ausente → not-found-element', async () => {
    document.body.innerHTML = ''
    const store = createStore()
    const a = store.add(draft({ selector: '#sumiu', pathname: location.pathname }))
    const onPreview = vi.fn(async () => 'manter' as const)
    setup({ store, onPreview })
    expect(await request('preview', { css: 'p{}', message: 'm', id: 'nao-existe' })).toEqual({ ok: false, error: 'not-found' })
    expect(await request('preview', { css: 'p{}', message: 'm', id: a.id })).toEqual({ ok: false, error: NOT_FOUND_ELEMENT })
    expect(onPreview).not.toHaveBeenCalled()
  })

  test('PREV-01 preview com args malformados → bad-args (sem alvo, sem css, mensagem longa demais)', async () => {
    document.body.innerHTML = '<p>a</p>'
    const onPreview = vi.fn(async () => 'manter' as const)
    setup({ onPreview })
    for (const args of [
      null,
      { css: 'p{}', message: 'm' },
      { message: 'm', selector: 'p' },
      { css: 'p{}', selector: 'p' },
      { css: 'p{}', message: 'x'.repeat(MESSAGE_MAX + 1), selector: 'p' },
    ]) expect(await request('preview', args)).toEqual({ ok: false, error: 'bad-args' })
    expect(onPreview).not.toHaveBeenCalled()
  })

  test('SEGC-01 preview e variants recusam CSS com @import ou url() externo; nada é aplicado', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onPreview = vi.fn(async () => 'manter' as const)
    const onVariants = vi.fn(async () => ({ kind: 'nenhuma' as const }))
    setup({ store, onPreview, onVariants })
    expect(await request('preview', { css: '@import "x.css";', message: 'm', selector: '#alvo' })).toEqual({ ok: false, error: 'bad-css:import' })
    const variants = [
      { label: 'A', why: 'a', css: 'p { color: red }' },
      { label: 'B', why: 'b', css: 'p { background: url(https://x.y/i.png) }' },
    ]
    expect(await request('variants', { id: a.id, variants })).toEqual({ ok: false, error: 'bad-css:url' })
    expect(onPreview).not.toHaveBeenCalled()
    expect(onVariants).not.toHaveBeenCalled()
  })

  test('VARI-06 variants valida as variantes e delega a onVariants com o elemento e só label/why/css', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const answer = { kind: 'escolhida' as const, index: 1, label: 'B', css: 'p{}' }
    const onVariants = vi.fn(async () => answer)
    setup({ store, onVariants })
    const v = (label: string, extra = {}) => ({ label, why: `porque ${label}`, css: `#alvo { color: ${label} }`, ...extra })
    expect(await request('variants', { id: a.id, variants: [v('red', { html: '<b>' }), v('blue')] })).toEqual({ ok: true, data: answer })
    expect(onVariants).toHaveBeenCalledWith(document.getElementById('alvo'), { id: a.id, variants: [v('red'), v('blue')] }, expect.any(Function))
  })

  test('RECO-01 variants: recommended válido chega ao Seletor; fora da lista ou não inteiro → bad-args', async () => {
    document.body.innerHTML = '<p id="alvo"></p>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onVariants = vi.fn(async () => ({ kind: 'nenhuma' as const }))
    setup({ store, onVariants })
    const two = [{ label: 'A', why: 'a', css: 'p{}' }, { label: 'B', why: 'b', css: 'p{}' }]
    for (const recommended of [2, -1, 0.5, '1', null]) {
      expect(await request('variants', { id: a.id, variants: two, recommended })).toEqual({ ok: false, error: 'bad-args' })
    }
    expect(onVariants).not.toHaveBeenCalled()
    await request('variants', { id: a.id, variants: two, recommended: 1 })
    expect(onVariants).toHaveBeenLastCalledWith(expect.anything(), { id: a.id, variants: two, recommended: 1 }, expect.any(Function))
    await request('variants', { id: a.id, variants: two })
    expect(onVariants).toHaveBeenLastCalledWith(expect.anything(), { id: a.id, variants: two }, expect.any(Function))
  })

  test('VARI-06 variants: id desconhecido → not-found; elemento ausente → not-found-element; formato ruim → bad-args', async () => {
    document.body.innerHTML = ''
    const store = createStore()
    const a = store.add(draft({ selector: '#sumiu', pathname: location.pathname }))
    const onVariants = vi.fn(async () => ({ kind: 'nenhuma' as const }))
    setup({ store, onVariants })
    const ok = [{ label: 'A', why: 'a', css: 'p{}' }]
    expect(await request('variants', { id: 'nao-existe', variants: ok })).toEqual({ ok: false, error: 'not-found' })
    expect(await request('variants', { id: a.id, variants: ok })).toEqual({ ok: false, error: NOT_FOUND_ELEMENT })
    for (const variants of [
      [],
      Array.from({ length: 5 }, () => ok[0]),
      'x',
      [{ label: 'A', why: 'a' }],
      [{ label: 'x'.repeat(LABEL_MAX + 1), why: 'a', css: 'p{}' }],
      [{ label: 'A', why: 'x'.repeat(WHY_MAX + 1), css: 'p{}' }],
    ]) expect(await request('variants', { id: a.id, variants })).toEqual({ ok: false, error: 'bad-args' })
    expect(await request('variants', { variants: ok })).toEqual({ ok: false, error: 'bad-args' })
    expect(onVariants).not.toHaveBeenCalled()
  })

  test('ignora mensagens que não são bridge-req (outro listener responde)', () => {
    setup()
    expect(listener!({ type: 'pxa:toggle' }, {}, () => {})).toBeUndefined()
  })

  test('VARV-01/CONX-01 ao ligar pede o status da Ponte e repassa; status-changed do background também', async () => {
    const onStatus = vi.fn()
    const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-status' ? { state: 'connected' } : undefined
    })
    setup({ send, onStatus })
    expect(ofType('pxa:bridge-status')).toHaveLength(1)
    await vi.waitFor(() => expect(onStatus).toHaveBeenCalledWith({ state: 'connected' }))
    const kept = listener!({ type: 'pxa:bridge-status-changed', status: { state: 'unpaired' } }, {}, () => {})
    expect(kept).toBeUndefined() // só escuta: não segura o canal
    expect(onStatus).toHaveBeenLastCalledWith({ state: 'unpaired' })
  })

  test('ENVI-04 sendToClaude manda o estado pendente antes e bridge-send com os ids; devolve a resposta do background', async () => {
    const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-send' ? { ok: true } : undefined
    })
    const { store, link } = setup({ send })
    const a = store.add(draft())
    sent = []
    expect(await link.sendToClaude([a.id])).toEqual({ ok: true })
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-state', 'pxa:bridge-send']) // o servidor já conhece a anotação
    expect(sent[1]).toEqual({ type: 'pxa:bridge-send', ids: [a.id] })
  })

  test('ENVI-04 sendToClaude sem resposta do background (dormindo, erro) vale not-connected', async () => {
    const { link } = setup({ send: vi.fn(async () => { throw new Error('sem background') }) })
    expect(await link.sendToClaude(['x'])).toEqual({ ok: false, error: 'not-connected' })
  })

  test('SCAN-01/SCAN-02 onSignal: get vira trabalhando; resolve e highlight viram parado; preview por seletor não avisa', async () => {
    const onSignal = vi.fn()
    const { store } = setup({ onSignal })
    const a = store.add(draft())
    await request('get', { id: a.id })
    await request('get', { id: 'nao-existe' })
    await request('highlight', { id: a.id, message: 'é esse?' })
    await request('preview', { css: '.x{color:red}', message: 'm', selector: '.x' })
    await request('resolve', { id: a.id, summary: 'feito' })
    expect(onSignal.mock.calls).toEqual([[a.id, { state: 'trabalhando' }], [a.id, { state: 'parado' }, 'ui'], [a.id, { state: 'parado' }]])
  })

  test('SCAN-02 pedido do Claude que falha não manda sinal (o scanner segue)', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const gone = store.add(draft({ selector: '#sumiu', pathname: location.pathname }))
    const onSignal = vi.fn()
    setup({ store, onSignal, onHighlight: () => { throw new Error('not-found') } })
    await request('resolve', { id: a.id }) // sem summary: bad-args
    await request('highlight', { id: a.id, message: 'é esse?' })
    await request('preview', { css: '@import url(https://x.test/a.css);', message: 'm', id: a.id })
    await request('variants', { id: gone.id, variants: [{ label: 'A', why: 'x', css: 'p{}' }] })
    expect(onSignal).not.toHaveBeenCalled()
  })

  test('SCAN-02 preview/variants mandam o sinal quando o Seletor abre, sem esperar a resposta do dev', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onSignal = vi.fn()
    setup({ store, onSignal, onPreview: () => new Promise(() => {}), onVariants: (_t, _r, opened) => { opened(); return new Promise(() => {}) } })
    void request('preview', { css: 'p{}', message: 'm', id: a.id })
    void request('variants', { id: a.id, variants: [{ label: 'A', why: 'x', css: 'p{}' }] })
    await vi.waitFor(() => expect(onSignal.mock.calls).toEqual([[a.id, { state: 'parado' }, 'ui'], [a.id, { state: 'parado' }, 'ui']]))
  })

  test('FILA-01 rodada na fila não manda parado até o Seletor abrir de fato', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onSignal = vi.fn()
    const noop = () => {}
    let open = noop
    setup({ store, onSignal, onVariants: (_t, _r, opened) => { open = opened; return new Promise(() => {}) } })
    void request('variants', { id: a.id, variants: [{ label: 'A', why: 'x', css: 'p{}' }] })
    await vi.waitFor(() => expect(open).not.toBe(noop)) // o pedido chegou ao Seletor
    expect(onSignal).not.toHaveBeenCalled()
    open()
    expect(onSignal.mock.calls).toEqual([[a.id, { state: 'parado' }, 'ui']])
  })

  test('REGE-02 Regerar no Seletor devolve a vez ao Claude: o scanner volta a varrer; escolher não', async () => {
    document.body.innerHTML = '<button id="alvo">Salvar</button>'
    const store = createStore()
    const a = store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    const onSignal = vi.fn()
    const answers: VariantsAnswer[] = [{ kind: 'regerar' }, { kind: 'escolhida', index: 0 }]
    setup({ store, onSignal, onVariants: async (_t, _r, opened) => { opened(); return answers.shift()! } })
    const args = { id: a.id, variants: [{ label: 'A', why: 'x', css: 'p{}' }] }
    for (let i = 0; i < 2; i++) await request('variants', args)
    expect(onSignal.mock.calls.map((c) => c[1].state)).toEqual(['parado', 'trabalhando', 'parado'])
  })

  test('VARV-01 estado da ponte e markdown do get levam a quantidade efetiva: a da anotação (legado) ou a das Configurações', async () => {
    const store = createStore()
    const a = store.add(draft())
    const legacy = store.add(draft({ variantCount: 2 }))
    setup({ store, requested: (id) => store.get(id)?.variantCount ?? 4 })
    const [msg] = ofType('pxa:bridge-state')
    expect(msg!.state.annotations.map((x) => x.variantCount)).toEqual([4, 2])
    expect(store.get(a.id)).not.toHaveProperty('variantCount')
    const got = await request('get', { id: a.id })
    expect(got.ok && (got.data as { markdown: string }).markdown).toContain('Variantes pedidas:** 4')
  })

  test('VARV-01 refresh reenvia o estado (Variantes padrão mudou)', async () => {
    vi.useFakeTimers()
    let n: 1 | 3 = 1
    const store = createStore()
    store.add(draft())
    const { link } = setup({ store, requested: () => n })
    n = 3
    link.refresh()
    vi.advanceTimersByTime(STATE_DEBOUNCE_MS)
    expect(ofType('pxa:bridge-state').at(-1)!.state.annotations[0]!.variantCount).toBe(3)
  })

  test('SCAN-04 status valida os args, responde ok e avisa o controller com o estado e a mensagem', async () => {
    const onSignal = vi.fn()
    const { store } = setup({ onSignal })
    const a = store.add(draft())
    expect(await request('status', { id: a.id, state: 'aguardando', message: 'Qual cor?' })).toEqual({ ok: true, data: 'ok' })
    expect(await request('status', { id: a.id, state: 'aguardando' })).toEqual({ ok: true, data: 'ok' })
    expect(await request('status', { id: a.id, state: 'parado', message: 'ignorada' })).toEqual({ ok: true, data: 'ok' })
    expect(await request('status', { id: a.id, state: 'trabalhando' })).toEqual({ ok: true, data: 'ok' })
    expect(onSignal.mock.calls).toEqual([
      [a.id, { state: 'aguardando', message: 'Qual cor?' }],
      [a.id, { state: 'aguardando' }],
      [a.id, { state: 'parado' }],
      [a.id, { state: 'trabalhando' }],
    ])
  })

  test('SCAN-04 status com id desconhecido é not-found; estado, mensagem longa ou de outro tipo são bad-args (sem sinal)', async () => {
    const onSignal = vi.fn()
    const { store } = setup({ onSignal })
    const a = store.add(draft())
    expect(await request('status', { id: 'nao-existe', state: 'parado' })).toEqual({ ok: false, error: 'not-found' })
    expect(await request('status', { id: a.id, state: 'pensando' })).toEqual({ ok: false, error: 'bad-args' })
    expect(await request('status', { id: a.id, state: 'aguardando', message: 'x'.repeat(MESSAGE_MAX + 1) })).toEqual({ ok: false, error: 'bad-args' })
    expect(await request('status', { id: a.id, state: 'aguardando', message: 42 })).toEqual({ ok: false, error: 'bad-args' })
    expect(await request('status', { state: 'parado' })).toEqual({ ok: false, error: 'bad-args' })
    expect(onSignal).not.toHaveBeenCalled()
  })

  test('CONX-01 status-changed que chega antes da resposta do pedido inicial vence (resposta velha é ignorada)', async () => {
    const onStatus = vi.fn()
    let answer!: (s: unknown) => void
    const send = vi.fn((msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-status' ? new Promise((r) => { answer = r }) : Promise.resolve(undefined)
    })
    setup({ send, onStatus })
    listener!({ type: 'pxa:bridge-status-changed', status: { state: 'connected' } }, {}, () => {})
    answer({ state: 'connecting' })
    await Promise.resolve()
    await Promise.resolve()
    expect(onStatus.mock.calls).toEqual([[{ state: 'connected' }]])
  })

  test('ENVI-04 sendToClaude sempre manda o estado antes, mesmo sem mudança pendente', async () => {
    const send = vi.fn(async (msg: PxaMessage): Promise<unknown> => {
      sent.push(msg)
      return msg.type === 'pxa:bridge-send' ? { ok: true } : undefined
    })
    const { link } = setup({ send })
    sent = []
    await link.sendToClaude(['x'])
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-state', 'pxa:bridge-send'])
  })
})

describe('bridge-link: porta persistente (PORT-02)', () => {
  /** `connect` que entrega a ponta da aba e guarda a do background; cada conexão é um par novo. */
  function withPort(over: Partial<BridgeLinkDeps> = {}) {
    const bgEnds: FakePort[] = []
    const connect = vi.fn(() => {
      const [tab, bg] = portPair()
      bgEnds.push(bg)
      return tab
    })
    const env = setup({ connect, ...over })
    const ask = (bg: FakePort, op: string, args: unknown) =>
      new Promise<unknown>((resolve) => {
        bg.onMessage.addListener((m: any) => { if (m.t === 'res' && m.id === op) resolve(m.res) })
        bg.postMessage({ t: 'req', id: op, op, args })
      })
    return { ...env, connect, bgEnds, ask }
  }

  test('liga a porta ao criar e responde pela porta com o mesmo id', async () => {
    const store = createStore()
    const a = store.add(draft())
    const { connect, bgEnds, ask } = withPort({ store })
    expect(connect).toHaveBeenCalledTimes(1)
    await expect(ask(bgEnds[0]!, 'bogus', {})).resolves.toEqual({ ok: false, error: 'bad-op' })
    await expect(ask(bgEnds[0]!, 'resolve', { id: a.id, summary: 'feito' })).resolves.toMatchObject({ ok: true })
  })

  test('a porta caiu (service worker reiniciou): reconecta depois de PORT_RETRY_MS e reenvia o estado', () => {
    const { connect, bgEnds } = withPort()
    sent = []
    bgEnds[0]!.disconnect()
    vi.advanceTimersByTime(PORT_RETRY_MS - 1)
    expect(connect).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(connect).toHaveBeenCalledTimes(2)
    expect(ofType('pxa:bridge-state')).toHaveLength(1)
  })

  test('a porta caiu com a extensão recarregada (runtime sumiu): não tenta reconectar', () => {
    const { connect, bgEnds } = withPort({ alive: () => false })
    bgEnds[0]!.disconnect()
    vi.advanceTimersByTime(PORT_RETRY_MS * 5)
    expect(connect).toHaveBeenCalledTimes(1)
  })

  test('connect lançando (contexto invalidado) não derruba a ponte; tenta de novo depois', () => {
    let fail = true
    const connect = vi.fn(() => {
      if (fail) throw new Error('Extension context invalidated.')
      return portPair()[0]
    })
    setup({ connect })
    expect(connect).toHaveBeenCalledTimes(1)
    fail = false
    vi.advanceTimersByTime(PORT_RETRY_MS)
    expect(connect).toHaveBeenCalledTimes(2)
  })

  test('destroy fecha a porta e não reconecta', () => {
    const { link, connect, bgEnds } = withPort()
    const ended = vi.fn()
    bgEnds[0]!.onDisconnect.addListener(ended)
    link.destroy()
    expect(ended).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(PORT_RETRY_MS * 3)
    expect(connect).toHaveBeenCalledTimes(1)
  })
})

