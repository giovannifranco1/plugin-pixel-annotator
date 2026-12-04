import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { setLocale } from '@/lib/i18n'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createAskHighlight, MAX_MESSAGE_CHARS, type AskHighlight } from '@/entrypoints/annotator.content/ui/ask-highlight'
import { createController as create, type ControllerDeps } from '@/entrypoints/annotator.content/controller'
import { createStore, type AnnotationStore } from '@/lib/store'
import { HIGHLIGHT_TIMEOUT_MS } from '@/lib/bridge-protocol'
import type { MessageListener } from '@/entrypoints/annotator.content/bridge-link'
import { draft } from './fixtures/annotations'

let ui: UiHost
let store: AnnotationStore
const opened: AskHighlight[] = []
const controllers: Array<ReturnType<typeof create>> = []

beforeEach(() => {
  history.replaceState(null, '', '/dashboard')
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 })
  document.body.innerHTML = '<button id="alvo">Salvar</button><p id="outro">x</p>'
  ui = createHost()
  store = createStore()
})
// O Destaque escuta Esc e pagehide em window: fechar no teardown para não vazar entre testes.
afterEach(() => {
  for (const a of opened.splice(0)) a.dismiss()
  for (const c of controllers.splice(0)) if (c.isActive()) c.toggle()
  ui.host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup() {
  const a = createAskHighlight(ui, store)
  opened.push(a)
  return a
}
const target = () => document.getElementById('alvo')!
/** Retângulo do alvo e do balão (o happy-dom não tem layout). */
function layout(rect: DOMRect, balloon = new DOMRect(0, 0, 240, 100)) {
  target().scrollIntoView = vi.fn()
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === target()) return rect
    if (this.classList.contains('pxa-ask')) return balloon
    return new DOMRect()
  })
}
const balloon = () => ui.root.querySelector<HTMLElement>('.pxa-ask')
const frame = () => ui.root.querySelector<HTMLElement>('.pxa-ask-hl .pxa-box')
const button = (text: string) => [...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-ask button')].find((b) => b.textContent === text)!
const click = (node: Element) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
const key = (k: string) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  window.dispatchEvent(ev)
  return ev
}
const box = (node: HTMLElement) => [node.style.left, node.style.top, node.style.width, node.style.height]

describe('ask-highlight', () => {
  test('DEST-01 mostra moldura e balão com a mensagem e os dois botões', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().ask({ selector: '#alvo', message: 'é este o botão?' })
    expect(target().scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest' })
    expect(frame()!.style.display).toBe('block')
    expect(box(frame()!)).toEqual(['97px', '197px', '306px', '46px'])
    expect(balloon()!.querySelector('.pxa-ask-msg')!.textContent).toBe('é este o botão?')
    expect([...balloon()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['É esse', 'Não é'])
    expect(button('É esse').classList.contains('pxa-primary')).toBe(true)
    // Abaixo do elemento: base da moldura + folga.
    expect([balloon()!.style.left, balloon()!.style.top]).toEqual(['100px', '251px'])
  })

  test('DEST-01 foco no É esse (teclado) ao aparecer', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().ask({ selector: '#alvo', message: 'x' })
    expect(ui.root.activeElement).toBe(button('É esse'))
  })

  test('DEST-01 sem espaço abaixo, o balão vai acima do elemento', () => {
    layout(new DOMRect(100, 650, 300, 40))
    void setup().ask({ selector: '#alvo', message: 'x' })
    // 650 - 3 (moldura) - 8 (folga) - 100 (altura do balão)
    expect(balloon()!.style.top).toBe('539px')
  })

  test('DEST-01 mensagem longa cortada em 280 caracteres com …', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().ask({ selector: '#alvo', message: 'a'.repeat(500) })
    const text = balloon()!.querySelector('.pxa-ask-msg')!.textContent!
    expect(MAX_MESSAGE_CHARS).toBe(280)
    expect(text).toHaveLength(280)
    expect(text.endsWith('…')).toBe(true)
  })

  test('DEST-01 por anotação: usa o elemento da anotação (seletor dela) e o memoriza', async () => {
    layout(new DOMRect(10, 20, 30, 40))
    const a = store.add(draft({ pathname: '/dashboard', selector: '#alvo' }))
    const answer = setup().ask({ id: a.id, message: 'aqui?' })
    expect(store.refOf(a.id)?.deref()).toBe(target())
    expect(frame()!.style.display).toBe('block')
    click(button('É esse'))
    expect(await answer).toBe('sim')
  })

  test('DEST-02 clicar É esse resolve sim e remove; Não é resolve não', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const a = setup()
    const yes = a.ask({ selector: '#alvo', message: 'x' })
    click(button('É esse'))
    expect(await yes).toBe('sim')
    expect(balloon()).toBeNull()
    expect(frame()!.style.display).toBe('none')
    const no = a.ask({ selector: '#alvo', message: 'y' })
    click(button('Não é'))
    expect(await no).toBe('não')
    expect(balloon()).toBeNull()
  })

  test('DEST-02 clique nos botões funciona com o modo ativo (interceptor não engole a UI do PxA)', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    let listener: MessageListener | undefined
    const deps: ControllerDeps = { ui, store, capture: vi.fn(), unloadGuard: false, bridge: { send: async () => {}, listen: (l) => { listener = l; return () => {} } } }
    const c = create(deps)
    controllers.push(c)
    c.toggle()
    const sendResponse = vi.fn()
    expect(listener!({ type: 'pxa:bridge-req', op: 'highlight', args: { selector: '#alvo', message: 'x' } }, {}, sendResponse)).toBe(true)
    click(button('É esse'))
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true, data: 'sim' }))
    expect(ui.root.querySelector('.pxa-editor')).toBeNull()
  })

  test('DEST-03 2 minutos sem resposta → sem resposta', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().ask({ selector: '#alvo', message: 'x' })
    vi.advanceTimersByTime(HIGHLIGHT_TIMEOUT_MS - 1)
    expect(balloon()).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(await answer).toBe('sem resposta')
    expect(balloon()).toBeNull()
  })

  test('DEST-04 Esc → dispensado', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().ask({ selector: '#alvo', message: 'x' })
    expect(key('Escape').defaultPrevented).toBe(true)
    expect(await answer).toBe('dispensado')
    expect(balloon()).toBeNull()
    // Fechado, Esc volta para a página.
    expect(key('Escape').defaultPrevented).toBe(false)
  })

  test('DEST-04 pagehide → dispensado', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().ask({ selector: '#alvo', message: 'x' })
    window.dispatchEvent(new Event('pagehide'))
    expect(await answer).toBe('dispensado')
    expect(balloon()).toBeNull()
  })

  test('DEST-04 desligar o modo com Destaque aberto responde dispensado antes de desligar a ponte', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    let listener: MessageListener | undefined
    const log: string[] = []
    const deps: ControllerDeps = {
      ui, store, capture: vi.fn(), unloadGuard: false,
      bridge: {
        send: async (m) => void log.push(m.type),
        listen: (l) => { listener = l; return () => void log.push('unlisten') },
      },
    }
    const c = create(deps)
    controllers.push(c)
    c.toggle()
    const sendResponse = vi.fn()
    listener!({ type: 'pxa:bridge-req', op: 'highlight', args: { selector: '#alvo', message: 'x' } }, {}, sendResponse)
    expect(balloon()).not.toBeNull()
    c.toggle()
    expect(balloon()).toBeNull()
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ ok: true, data: 'dispensado' }))
    expect(log).toContain('pxa:bridge-gone')
  })

  test('DEST-05 seletor sem elemento lança not-found sem mostrar nada', async () => {
    const a = setup()
    expect(() => a.ask({ selector: '#nao-existe', message: 'x' })).toThrow('not-found')
    expect(() => a.ask({ selector: '##inválido', message: 'x' })).toThrow('not-found')
    expect(() => a.ask({ id: 'sem-anotacao', message: 'x' })).toThrow('not-found')
    // A própria UI do PxA não é alvo.
    expect(() => a.ask({ selector: 'pxa-root', message: 'x' })).toThrow('not-found')
    expect(balloon()).toBeNull()
    expect(frame()?.style.display ?? 'none').toBe('none')
  })

  test('DEST-05 argumentos inválidos lançam bad-args', async () => {
    const a = setup()
    expect(() => a.ask({ selector: '#alvo' })).toThrow('bad-args')
    expect(() => a.ask({ message: 'x' })).toThrow('bad-args')
    expect(() => a.ask(null)).toThrow('bad-args')
  })

  test('DEST-05 não achar o novo alvo não derruba o Destaque aberto', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const a = setup()
    void a.ask({ selector: '#alvo', message: 'x' })
    expect(() => a.ask({ selector: '#nao-existe', message: 'y' })).toThrow('not-found')
    expect(balloon()!.querySelector('.pxa-ask-msg')!.textContent).toBe('x')
  })

  test('DEST-06 novo ask resolve o anterior como substituído', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const a = setup()
    const first = a.ask({ selector: '#alvo', message: 'primeiro' })
    const second = a.ask({ selector: '#outro', message: 'segundo' })
    expect(await first).toBe('substituído')
    expect(ui.root.querySelectorAll('.pxa-ask')).toHaveLength(1)
    expect(balloon()!.querySelector('.pxa-ask-msg')!.textContent).toBe('segundo')
    click(button('Não é'))
    expect(await second).toBe('não')
  })

  test('DEST-07 elemento que se move reposiciona moldura e balão no tick', () => {
    let rect = new DOMRect(100, 200, 300, 40)
    target().scrollIntoView = vi.fn()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === target()) return rect
      if (this.classList.contains('pxa-ask')) return new DOMRect(0, 0, 240, 100)
      return new DOMRect()
    })
    const a = setup()
    void a.ask({ selector: '#alvo', message: 'x' })
    rect = new DOMRect(50, 100, 300, 40)
    const write = a.measure() // leitura
    expect(box(frame()!)).toEqual(['97px', '197px', '306px', '46px']) // nada escrito ainda
    write()
    expect(box(frame()!)).toEqual(['47px', '97px', '306px', '46px'])
    expect([balloon()!.style.left, balloon()!.style.top]).toEqual(['50px', '151px'])
  })

  test('DEST-08 nós ficam no shadow root com data-pxa-ignore; mensagem com HTML aparece como texto', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().ask({ selector: '#alvo', message: '<img src=x onerror="alert(1)"><b>oi</b>' })
    expect(document.querySelector('.pxa-ask, .pxa-ask-hl')).toBeNull()
    expect(balloon()!.getRootNode()).toBe(ui.root)
    expect(frame()!.getRootNode()).toBe(ui.root)
    expect(ui.host.hasAttribute('data-pxa-ignore')).toBe(true)
    const msg = balloon()!.querySelector('.pxa-ask-msg')!
    expect(msg.querySelector('img, b')).toBeNull()
    expect(msg.textContent).toBe('<img src=x onerror="alert(1)"><b>oi</b>')
    // O print esconde o host inteiro (captureWithoutUi → setHidden): o Destaque vai junto.
    ui.setHidden(true)
    expect(ui.host.style.visibility).toBe('hidden')
  })
})

describe('IDIO-04 Destaque em inglês', () => {
  afterEach(() => setLocale('pt'))
  test('IDIO-04 balão, botões e aria-label em inglês', () => {
    setLocale('en')
    layout(new DOMRect(100, 200, 300, 40))
    void setup().ask({ selector: '#alvo', message: 'is this the button?' })
    expect(balloon()!.querySelector('.pxa-ask-head')!.textContent).toBe('Claude asks')
    expect([...balloon()!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(["That's it", 'Not this one'])
    expect(balloon()!.getAttribute('aria-label')).toBe('Claude highlight')
  })
})
