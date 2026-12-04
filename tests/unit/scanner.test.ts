import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { setLocale } from '@/lib/i18n'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createScanner, SCAN_TIMEOUT_MS } from '@/entrypoints/annotator.content/ui/scanner'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { createStore, type AnnotationStore } from '@/lib/store'
import { draft } from './fixtures/annotations'

let ui: UiHost
let store: AnnotationStore

beforeEach(() => {
  vi.useFakeTimers()
  history.replaceState(null, '', '/')
  document.body.innerHTML = '<button id="a">A</button><button id="b">B</button>'
  ui = createHost()
  store = createStore()
})
afterEach(() => {
  ui.host.remove()
  vi.useRealTimers()
})

function annotated(sel: string, rect: DOMRect) {
  const el = document.querySelector(sel)!
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect)
  return store.add(draft({ selector: sel, pathname: '/' }), el)
}
const frames = () => [...ui.root.querySelectorAll<HTMLElement>('.pxa-scan .pxa-box')].filter((f) => f.style.display !== 'none')
const badges = () => [...ui.root.querySelectorAll<HTMLElement>('.pxa-scan-badge')].filter((b) => b.style.display !== 'none')

describe('scanner', () => {
  test('SCAN-01 start desenha a moldura sobre o elemento, a linha que varre e o selo "Claude trabalhando…" com ×', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    scanner.measure()()
    const [frame] = frames()
    expect(frame).toBeDefined()
    expect(frame!.style.left).toBe('8px') // moldura 2px para fora do elemento
    expect(frame!.style.top).toBe('18px')
    expect(frame!.style.width).toBe('104px')
    expect(frame!.style.height).toBe('44px')
    expect(badges()[0]!.textContent).toContain('Claude trabalhando…')
    expect(ui.root.querySelector('[data-pxa-ignore]') ?? ui.host.hasAttribute('data-pxa-ignore')).toBeTruthy()
  })

  test('MODO-04 setHidden esconde molduras e selos sem perder o estado; mostrar de novo desenha', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const b = annotated('#b', new DOMRect(10, 80, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    scanner.wait(b.id, 'qual?')
    scanner.setHidden(true)
    scanner.measure()()
    expect(frames()).toHaveLength(0)
    expect(badges()).toHaveLength(0)
    expect(scanner.state(a.id)).toBeDefined()
    expect(scanner.state(b.id)!.waiting).toBe(true)
    scanner.setHidden(false)
    scanner.measure()()
    expect(frames()).toHaveLength(2)
    expect(badges()).toHaveLength(2)
  })

  test('SCAN-03 várias anotações ao mesmo tempo; elemento fora da tela não desenha (o Painel mostra o estado)', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const b = annotated('#b', new DOMRect(10, 5000, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    scanner.start(b.id)
    scanner.measure()()
    expect(frames()).toHaveLength(1)
    expect(badges()).toHaveLength(1)
    expect(!!scanner.state(a.id) && !!scanner.state(b.id)).toBe(true)
  })

  test('SCAN-02 stop, × do selo e stopAll param; onChange avisa o Painel', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const b = annotated('#b', new DOMRect(10, 100, 100, 40))
    const scanner = createScanner(ui, store)
    const changed = vi.fn()
    scanner.onChange(changed)
    scanner.start(a.id)
    scanner.start(b.id)
    expect(changed).toHaveBeenCalledTimes(2)
    scanner.measure()()
    badges()[0]!.querySelector('button')!.click()
    expect(!!scanner.state(a.id)).toBe(false)
    scanner.measure()()
    expect(frames()).toHaveLength(1)
    scanner.stop(b.id)
    scanner.measure()()
    expect(frames()).toHaveLength(0)
    scanner.start(a.id)
    scanner.measure()()
    scanner.stopAll() // o tick para junto: as molduras saem sem outro measure
    expect(!!scanner.state(a.id)).toBe(false)
    expect(frames()).toHaveLength(0)
    expect(badges()).toHaveLength(0)
  })

  test('SCAN-02 para sozinho após 10 minutos sem sinal; um sinal novo reinicia o prazo', () => {
    expect(SCAN_TIMEOUT_MS).toBe(10 * 60_000)
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    vi.advanceTimersByTime(SCAN_TIMEOUT_MS - 1000)
    scanner.start(a.id) // novo sinal
    vi.advanceTimersByTime(SCAN_TIMEOUT_MS - 1000)
    expect(!!scanner.state(a.id)).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(!!scanner.state(a.id)).toBe(false)
  })

  test('SCAN-02 anotação desconhecida não liga; anotação excluída para', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start('nao-existe')
    expect(!!scanner.state('nao-existe')).toBe(false)
    scanner.start(a.id)
    store.remove(a.id)
    scanner.measure()()
    expect(!!scanner.state(a.id)).toBe(false)
    expect(frames()).toHaveLength(0)
  })

  test('SCAN-03 com prefers-reduced-motion a linha não anima (some); a moldura fica', () => {
    const reduced = STYLES.slice(STYLES.indexOf('@media (prefers-reduced-motion: reduce) { .pxa-scan .pxa-box::after'))
    expect(reduced).toMatch(/^@media \(prefers-reduced-motion: reduce\) \{ \.pxa-scan \.pxa-box::after \{ [^}]*animation: none/)
    expect(STYLES).toMatch(/\.pxa-scan \.pxa-box::after \{[^}]*animation: pxa-scan/)
  })

  test('SCAN-01 segue o elemento pela ref que os marcadores reencontram (re-render); sem ref conectada não desenha', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    document.querySelector('#a')!.remove() // re-render: o nó antigo saiu
    scanner.measure()()
    expect(frames()).toHaveLength(0)
    const novo = document.createElement('button')
    vi.spyOn(novo, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 60, 10, 10))
    document.body.append(novo)
    store.rememberRef(a.id, novo) // o que markers.measure() faz antes do scanner no tick
    scanner.measure()()
    expect(frames()[0]!.style.left).toBe('48px')
  })

  test('SCAN-01 start com vários ids avisa o Painel uma vez só', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const b = annotated('#b', new DOMRect(10, 100, 100, 40))
    const scanner = createScanner(ui, store)
    const changed = vi.fn()
    scanner.onChange(changed)
    scanner.start(a.id, b.id, 'nao-existe')
    expect(changed).toHaveBeenCalledTimes(1)
    expect(!!scanner.state(a.id) && !!scanner.state(b.id)).toBe(true)
  })

  test('SCAN-04 wait troca a varredura pelo selo "Claude perguntou: <mensagem>" em cor de espera, só texto', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.start(a.id)
    const changed = vi.fn()
    scanner.onChange(changed)
    const message = '<b>Qual</b> cor você quer no botão?'
    scanner.wait(a.id, message)
    expect(changed).toHaveBeenCalledTimes(1)
    scanner.measure()()
    expect(ui.root.querySelectorAll('.pxa-scan:not(.pxa-scan--waiting) .pxa-box[style*="block"]')).toHaveLength(0) // sem varredura
    const waitingFrames = [...ui.root.querySelectorAll<HTMLElement>('.pxa-scan--waiting .pxa-box')].filter((f) => f.style.display !== 'none')
    expect(waitingFrames).toHaveLength(1)
    const [badge] = badges()
    expect(badge!.classList.contains('pxa-scan-badge--waiting')).toBe(true)
    const label = badge!.querySelector('span')!
    expect(label.textContent).toBe(`#${a.number} Claude perguntou: ${message}`)
    expect(label.querySelector('b')).toBeNull() // texto, nunca HTML
    expect(label.title).toBe(`Claude perguntou: ${message}`) // texto inteiro no title (o selo corta)
    expect(scanner.state(a.id)).toEqual({ waiting: true, label: `Claude perguntou: ${message}` })
    expect(STYLES).toMatch(/\.pxa-scan--waiting \.pxa-box::after \{[^}]*display: none/)
    expect(STYLES).toMatch(/\.pxa-scan-badge--waiting \{[^}]*var\(--pxa-wait\)/)
    expect(STYLES).toMatch(/\.pxa-scan-badge > span \{[^}]*text-overflow: ellipsis/)
  })

  test('FILA-01 queue: moldura parada em cor de espera e selo "Variantes na fila"', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.queue(a.id)
    scanner.measure()()
    expect(scanner.state(a.id)).toEqual({ waiting: true, label: 'Variantes na fila' })
    const [badge] = badges()
    expect(badge!.textContent).toContain(`#${a.number} Variantes na fila`)
    expect(badge!.classList.contains('pxa-scan-badge--waiting')).toBe(true)
  })

  test('SCAN-04 wait sem mensagem diz "Claude aguardando você"; liga mesmo sem scanner antes; desconhecida não liga', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.wait(a.id)
    scanner.wait('nao-existe', 'x')
    expect(!!scanner.state('nao-existe')).toBe(false)
    scanner.measure()()
    expect(badges()[0]!.querySelector('span')!.textContent).toBe(`#${a.number} Claude aguardando você`)
    expect(scanner.state(a.id)).toEqual({ waiting: true, label: 'Claude aguardando você' })
  })

  test('SCAN-06 start volta do aguardando para a varredura; × e stopAll apagam; o prazo de 10 min vale igual', () => {
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const scanner = createScanner(ui, store)
    scanner.wait(a.id, 'Qual cor?')
    scanner.start(a.id)
    scanner.measure()()
    expect(badges()[0]!.classList.contains('pxa-scan-badge--waiting')).toBe(false)
    expect(badges()[0]!.querySelector('span')!.textContent).toBe(`#${a.number} Claude trabalhando…`)
    expect(scanner.state(a.id)).toEqual({ waiting: false, label: 'Claude trabalhando…' })
    expect(ui.root.querySelectorAll('.pxa-scan--waiting .pxa-box[style*="block"]')).toHaveLength(0)
    scanner.wait(a.id, 'De novo?')
    scanner.measure()()
    badges()[0]!.querySelector('button')!.click()
    expect(!!scanner.state(a.id)).toBe(false)
    scanner.wait(a.id, 'Qual?')
    vi.advanceTimersByTime(SCAN_TIMEOUT_MS - 1)
    expect(!!scanner.state(a.id)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(!!scanner.state(a.id)).toBe(false)
    scanner.wait(a.id, 'Qual?')
    scanner.stopAll()
    expect(!!scanner.state(a.id)).toBe(false)
    expect(badges()).toHaveLength(0)
  })
})

describe('IDIO-04 scanner em inglês', () => {
  afterEach(() => setLocale('pt'))
  test('IDIO-04 selos e aria-label em inglês', () => {
    setLocale('en')
    const a = annotated('#a', new DOMRect(10, 20, 100, 40))
    const b = annotated('#b', new DOMRect(10, 120, 100, 40))
    const scanner = createScanner(ui, store, { requested: (id) => (id === b.id ? 3 : 1) })
    scanner.start(a.id, b.id)
    expect(scanner.state(a.id)!.label).toBe('Claude working…')
    expect(scanner.state(b.id)!.label).toBe('Claude generating 3 variants…')
    scanner.wait(a.id)
    expect(scanner.state(a.id)!.label).toBe('Claude is waiting for you')
    scanner.wait(a.id, 'which color?')
    expect(scanner.state(a.id)!.label).toBe('Claude asked: which color?')
    scanner.queue(b.id)
    expect(scanner.state(b.id)!.label).toBe('Variants queued')
    expect(ui.root.querySelector('.pxa-scan-badge button')!.getAttribute('aria-label')).toBe(`Hide the scanner for annotation ${a.number}`)
  })
})
