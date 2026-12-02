import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createBridgeLink, type BridgeLink, type BridgeLinkDeps, type MessageListener } from '@/entrypoints/annotator.content/bridge-link'
import { createStore } from '@/lib/store'
import { KEEPALIVE_MS, NOT_FOUND_ELEMENT } from '@/lib/bridge-protocol'
import { LABEL_MAX, MESSAGE_MAX, WHY_MAX } from '@/lib/css-guard'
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

  test('LER-04 pagehide manda bridge-gone', () => {
    setup()
    sent = []
    window.dispatchEvent(new Event('pagehide'))
    expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-gone'])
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
    setup({ onHighlight: () => Promise.reject(new Error('not-implemented')) })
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
    expect(onVariants).toHaveBeenCalledWith(document.getElementById('alvo'), { id: a.id, variants: [v('red'), v('blue')] })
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
})
