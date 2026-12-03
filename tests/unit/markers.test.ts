import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createMarkers, MARKER_EDGE } from '@/entrypoints/annotator.content/ui/markers'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { createStore, type AnnotationStore } from '@/lib/store'
import { draft } from './fixtures/annotations'

let ui: UiHost
let store: AnnotationStore
const rect = (left: number, top: number) => ({ left, top, width: 10, height: 10, x: left, y: top, right: left + 10, bottom: top + 10, toJSON() {} }) as DOMRect
const markers = () => Array.from(ui.root.querySelectorAll<HTMLElement>('.pxa-marker'))

beforeEach(() => {
  history.replaceState(null, '', '/a')
  document.body.innerHTML = '<p id="p1">1</p><p id="p2">2</p>'
  ui = createHost()
  store = createStore()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
})
afterEach(() => ui.host.remove())

const add = (id: string, over = {}) => store.add(draft({ selector: `#${id}`, pathname: '/a', ...over }), document.getElementById(id)!)

describe('markers', () => {
  test('ANOT-05 cria marcador numerado para cada anotação', () => {
    add('p1'); add('p2')
    createMarkers(ui, store).update()
    expect(markers().map((m) => m.textContent)).toEqual(['1', '2'])
  })

  test('ANOT-08 reposiciona conforme getBoundingClientRect muda', () => {
    const p = document.getElementById('p1')!
    const spy = vi.spyOn(p, 'getBoundingClientRect').mockReturnValue(rect(100, 200))
    add('p1')
    const m = createMarkers(ui, store)
    m.update()
    expect(markers()[0]!.style.left).toBe('100px')
    spy.mockReturnValue(rect(40, 300))
    m.update()
    expect(markers()[0]!.style.left).toBe('40px')
    expect(markers()[0]!.style.top).toBe('300px')
  })

  test('MARC-03 o marcador fica fora do elemento (canto de cima à esquerda, por fora) e não sai da tela na borda', () => {
    const p = document.getElementById('p1')!
    vi.spyOn(p, 'getBoundingClientRect').mockReturnValue(rect(4, 3))
    add('p1')
    createMarkers(ui, store).update()
    expect(markers()[0]!.style.left).toBe(`${MARKER_EDGE}px`) // encostado na borda: empurrado para dentro da tela
    expect(markers()[0]!.style.top).toBe(`${MARKER_EDGE}px`)
    expect(STYLES).toMatch(/\.pxa-marker \{[^}]*transform: translate\(calc\(-100% \+ 2px\), calc\(-100% \+ 2px\)\)/)
  })

  test('PAIN-06 oculta marcadores de outra rota e mantém os da rota atual', () => {
    add('p1')
    add('p2', { pathname: '/b' })
    const m = createMarkers(ui, store)
    m.update()
    expect(markers().map((x) => x.style.display)).toEqual(['flex', 'none'])
    history.pushState(null, '', '/b')
    m.update()
    expect(markers().map((x) => x.style.display)).toEqual(['none', 'flex'])
  })

  test('caso limite: elemento removido e seletor sem match → marcador oculto', () => {
    add('p1')
    document.getElementById('p1')!.remove()
    createMarkers(ui, store).update()
    expect(markers()[0]!.style.display).toBe('none')
  })

  test('PAIN-04 remove marcador da anotação excluída', () => {
    const a = add('p1'); add('p2')
    const m = createMarkers(ui, store)
    m.update()
    store.remove(a.id)
    m.update()
    expect(markers().map((x) => x.textContent)).toEqual(['2'])
  })

  test('MARC-01 cor por categoria', () => {
    add('p1')
    add('p2', { viewport: { width: 1440, height: 900, breakpoint: 'xl', category: 'desktop', dpr: 1, orientation: 'paisagem' } })
    createMarkers(ui, store).update()
    expect(markers()[0]!.style.background).toMatch(/#3fbf5f|rgb\(63, 191, 95\)/)
    expect(markers()[1]!.style.background).toMatch(/#4a8cff|rgb\(74, 140, 255\)/)
  })

  test('MARC-02 opacidade 0.35 quando a categoria atual difere', () => {
    add('p1')
    const m = createMarkers(ui, store)
    m.update()
    expect(markers()[0]!.style.opacity).toBe('1')
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    m.update()
    expect(markers()[0]!.style.opacity).toBe('0.35')
  })

  test('RESO-02 item Resolvido aparece riscado com o resumo e o Marcador esmaecido', () => {
    const a = add('p1')
    add('p2')
    const m = createMarkers(ui, store)
    m.update()
    expect(markers()[0]!.classList.contains('pxa-marker--resolved')).toBe(false)
    store.resolve(a.id, 'feito')
    m.update()
    expect(markers()[0]!.classList.contains('pxa-marker--resolved')).toBe(true)
    expect(markers()[0]!.style.opacity).toBe('0.45')
    expect(markers()[1]!.classList.contains('pxa-marker--resolved')).toBe(false)
    expect(markers()[1]!.style.opacity).toBe('1')
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    m.update()
    expect(markers()[0]!.style.opacity).toBe('0.35') // outra categoria: o mais esmaecido vence
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    store.reopen(a.id)
    m.update()
    expect(markers()[0]!.classList.contains('pxa-marker--resolved')).toBe(false)
    expect(markers()[0]!.style.opacity).toBe('1')
  })

  test('AJUS-01 no Claude MCP a Resolvida vira marcador verde com check, sem esmaecer, e o clique pede o reenvio; no Copiar fica como antes', () => {
    const a = add('p1')
    add('p2')
    store.resolve(a.id, 'feito')
    const onResend = vi.fn()
    const m = createMarkers(ui, store, { onResend })
    m.update()
    expect(markers()[0]!.classList.contains('pxa-marker--done')).toBe(false) // Copiar: esmaecida, sem clique
    expect(markers()[0]!.style.opacity).toBe('0.45')
    markers()[0]!.click()
    expect(onResend).not.toHaveBeenCalled()

    m.setClaudeMode(true)
    m.update()
    const done = markers()[0]!
    expect(done.classList.contains('pxa-marker--done')).toBe(true)
    expect(done.querySelector('svg')).not.toBeNull()
    expect(done.textContent).toBe('1')
    expect(done.style.opacity).toBe('1')
    expect(done.title).toBe('#1 resolvida — clique para mandar de novo com um ajuste')
    expect(markers()[1]!.classList.contains('pxa-marker--done')).toBe(false) // aberta
    done.click()
    expect(onResend).toHaveBeenCalledWith(a.id)

    store.reopen(a.id)
    m.update()
    expect(markers()[0]!.classList.contains('pxa-marker--done')).toBe(false)
    expect(markers()[0]!.querySelector('svg')).toBeNull()
  })
})
