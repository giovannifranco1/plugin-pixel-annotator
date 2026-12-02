import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createVariantPicker, type VariantPicker } from '@/entrypoints/annotator.content/ui/variant-picker'
import { createPreviewSheet, type PreviewSheet } from '@/entrypoints/annotator.content/preview-sheet'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { VARIANTS_TIMEOUT_MS } from '@/lib/bridge-protocol'
import { MESSAGE_MAX, MIX_MAX } from '@/lib/css-guard'
import type { Variant } from '@/lib/types'

let ui: UiHost
let sheet: PreviewSheet
const opened: VariantPicker[] = []

const VARIANTS: Variant[] = [
  { label: 'Vermelho', why: 'Mais contraste.', css: '#alvo { color: red }' },
  { label: 'Azul', why: 'Combina com a marca.', css: '#alvo { color: blue }' },
  { label: 'Verde', why: 'Sinaliza sucesso.', css: '#alvo { color: green }' },
]

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 })
  document.body.innerHTML = '<button id="alvo">Salvar</button>'
  document.adoptedStyleSheets = []
  ui = createHost()
  sheet = createPreviewSheet()
})
// O Seletor escuta teclas e pagehide em window: fechar no teardown para não vazar entre testes.
afterEach(() => {
  for (const p of opened.splice(0)) p.dismiss()
  sheet.clear()
  ui.host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup() {
  const p = createVariantPicker(ui, sheet)
  opened.push(p)
  return p
}
const target = () => document.getElementById('alvo')!
/**
 * Cor que o CSS do Claude aplica agora ('' sem folha). Lê a folha adotada em vez do computed style:
 * o happy-dom guarda o computed style em cache e nem sempre o invalida no `replaceSync` (o
 * preview-sheet.test cobre o efeito real na página).
 */
const color = () => {
  if (!sheet.active()) return ''
  const css = [...document.adoptedStyleSheets].flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join(' ')
  return /color: (\w+)/.exec(css)?.[1] ?? ''
}
const win = () => ui.root.querySelector<HTMLElement>('.pxa-variants')
const visible = () => !!win() && win()!.style.display !== 'none'
const cards = () => [...ui.root.querySelectorAll<HTMLElement>('.pxa-variants .pxa-variant-card')]
const button = (text: string) => [...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variants button')].find((b) => b.textContent === text)!
const click = (node: Element) => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
const key = (k: string, on: EventTarget = window) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true })
  on.dispatchEvent(ev)
  return ev
}
/** Retângulo do alvo e da janela (o happy-dom não tem layout). */
function layout(rect: DOMRect, box = new DOMRect(0, 0, 340, 300)) {
  target().scrollIntoView = vi.fn()
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === target()) return rect
    if (this.classList.contains('pxa-variants')) return box
    return new DOMRect()
  })
}
const pos = () => [win()!.style.left, win()!.style.top]

describe('variant-picker: preview', () => {
  test('PREV-01 aplica o CSS, rola até o elemento e abre com a mensagem e Manter/Desfazer/Ajustar…', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().preview(target(), { css: '#alvo { color: red }', message: 'Deixei <b>vermelho</b>' })
    expect(target().scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest' })
    expect(color()).toBe('red')
    expect(visible()).toBe(true)
    expect(win()!.classList.contains('pxa-window')).toBe(true)
    expect(cards()).toHaveLength(1)
    expect(win()!.querySelector('.pxa-variant-msg')!.textContent).toBe('Deixei <b>vermelho</b>')
    expect(win()!.querySelector('b')).toBeNull()
    expect(['Manter', 'Desfazer', 'Ajustar…'].map((t) => !!button(t))).toEqual([true, true, true])
  })

  test('PREV-01 Manter devolve manter e a Prévia fica aplicada e marcada', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().preview(target(), { css: '#alvo { color: red }', message: 'x', annotationId: 'a1' })
    click(button('Manter'))
    await expect(answer).resolves.toBe('manter')
    expect(color()).toBe('red')
    expect(sheet.kept()).toEqual({ label: 'Prévia', annotationId: 'a1' })
    expect(visible()).toBe(false)
  })

  test('PREV-01 Manter com alvo seletor guarda o seletor', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().preview(target(), { css: '#alvo { color: red }', message: 'x', selector: '#alvo' })
    click(button('Manter'))
    await answer
    expect(sheet.kept()).toEqual({ label: 'Prévia', selector: '#alvo' })
  })

  test('PREV-02 Desfazer devolve desfazer e tira o CSS', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().preview(target(), { css: '#alvo { color: red }', message: 'x' })
    click(button('Desfazer'))
    await expect(answer).resolves.toBe('desfazer')
    expect(sheet.active()).toBe(false)
    expect(color()).not.toBe('red')
  })

  test('PREV-02 Ajustar… abre um campo (até MESSAGE_MAX) e Enviar devolve o texto e tira o CSS', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().preview(target(), { css: '#alvo { color: red }', message: 'x' })
    click(button('Ajustar…'))
    const field = win()!.querySelector('textarea')!
    expect(field.maxLength).toBe(MESSAGE_MAX)
    field.value = 'um pouco mais escuro'
    click(button('Enviar'))
    await expect(answer).resolves.toEqual({ ajustar: 'um pouco mais escuro' })
    expect(sheet.active()).toBe(false)
  })

  test('PREV-02 Enviar sem texto não responde', () => {
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    void p.preview(target(), { css: '#alvo { color: red }', message: 'x' })
    click(button('Ajustar…'))
    win()!.querySelector('textarea')!.value = '   '
    click(button('Enviar'))
    expect(p.isOpen()).toBe(true)
  })

  test('PREV-02 sem resposta em VARIANTS_TIMEOUT_MS tira o CSS', async () => {
    vi.useFakeTimers()
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    const answer = p.preview(target(), { css: '#alvo { color: red }', message: 'x' })
    vi.advanceTimersByTime(VARIANTS_TIMEOUT_MS - 1)
    expect(p.isOpen()).toBe(true)
    vi.advanceTimersByTime(1)
    await expect(answer).resolves.toBe('sem resposta')
    expect(sheet.active()).toBe(false)
    expect(p.isOpen()).toBe(false)
  })

  test('PREV-02 Esc devolve dispensado', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().preview(target(), { css: '#alvo { color: red }', message: 'x' })
    expect(key('Escape').defaultPrevented).toBe(true)
    await expect(answer).resolves.toBe('dispensado')
    expect(sheet.active()).toBe(false)
  })
})

describe('variant-picker: variants', () => {
  test('VARI-01 um cartão por variante (A, B, C) com rótulo e porquê; A aplicada', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().variants(target(), { variants: VARIANTS, requested: 3 })
    expect(target().scrollIntoView).toHaveBeenCalledWith({ block: 'center', inline: 'nearest' })
    expect(cards().map((c) => c.querySelector('.pxa-variant-letter')!.textContent)).toEqual(['A', 'B', 'C'])
    expect(cards().map((c) => c.querySelector('.pxa-variant-label')!.textContent)).toEqual(['Vermelho', 'Azul', 'Verde'])
    expect(cards()[1]!.querySelector('.pxa-variant-why')!.textContent).toBe('Combina com a marca.')
    expect(color()).toBe('red')
    expect(cards().map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
    expect(win()!.querySelector('.pxa-variant-asked')).toBeNull()
  })

  test('VARI-02 teclas 1–4 e clique no cartão trocam a variante; tecla sem cartão é ignorada', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().variants(target(), { variants: VARIANTS, requested: 3 })
    expect(key('2').defaultPrevented).toBe(true)
    expect(color()).toBe('blue')
    expect(cards().map((c) => c.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false'])
    click(cards()[2]!)
    expect(color()).toBe('green')
    expect(key('4').defaultPrevented).toBe(false)
    expect(color()).toBe('green')
    key('1')
    expect(color()).toBe('red')
  })

  test('VARI-02 0 e Original mostram a página sem o CSS do Claude', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().variants(target(), { variants: VARIANTS, requested: 3 })
    key('0')
    expect(sheet.active()).toBe(false)
    expect(cards().every((c) => c.getAttribute('aria-pressed') === 'false')).toBe(true)
    expect(button('Original').getAttribute('aria-pressed')).toBe('true')
    key('3')
    expect(color()).toBe('green')
    click(button('Original'))
    expect(sheet.active()).toBe(false)
  })

  test('VARI-02 teclas não valem com foco no campo de texto nem com o Seletor fechado', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().variants(target(), { variants: VARIANTS, requested: 3 })
    click(button('Misturar…'))
    const field = win()!.querySelector('textarea')!
    expect(key('2', field).defaultPrevented).toBe(false)
    expect(key('Enter', field).defaultPrevented).toBe(false)
    expect(color()).toBe('red')
    click(button('Nenhuma'))
    await answer
    expect(key('2').defaultPrevented).toBe(false)
  })

  test('VARI-03 Escolher devolve escolhida com o índice; fica como Prévia com o rótulo', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().variants(target(), { variants: VARIANTS, requested: 3, annotationId: 'a1' })
    key('2')
    click(button('Escolher'))
    await expect(answer).resolves.toEqual({ kind: 'escolhida', index: 1 })
    expect(color()).toBe('blue')
    expect(sheet.kept()).toEqual({ label: 'Azul', annotationId: 'a1' })
    expect(visible()).toBe(false)
  })

  test('VARI-03 Enter escolhe a variante atual; com Original não escolhe', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    const answer = p.variants(target(), { variants: VARIANTS, requested: 3 })
    key('0')
    expect(button('Escolher').disabled).toBe(true)
    key('Enter')
    expect(p.isOpen()).toBe(true)
    key('3')
    expect(key('Enter').defaultPrevented).toBe(true)
    await expect(answer).resolves.toEqual({ kind: 'escolhida', index: 2 })
    expect(color()).toBe('green')
  })

  test('VARI-04 Nenhuma devolve nenhuma e volta ao original', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().variants(target(), { variants: VARIANTS, requested: 3 })
    click(button('Nenhuma'))
    await expect(answer).resolves.toEqual({ kind: 'nenhuma' })
    expect(sheet.active()).toBe(false)
    expect(sheet.kept()).toBeNull()
  })

  test('VARI-05 Misturar… abre um campo (até MIX_MAX); Enviar devolve misturar e volta ao original', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().variants(target(), { variants: VARIANTS, requested: 3 })
    click(button('Misturar…'))
    const field = win()!.querySelector('textarea')!
    expect(field.maxLength).toBe(MIX_MAX)
    field.value = 'cor da A com a borda da B'
    click(button('Enviar'))
    await expect(answer).resolves.toEqual({ kind: 'misturar', text: 'cor da A com a borda da B' })
    expect(sheet.active()).toBe(false)
  })

  test('VARI-06 sem resposta em VARIANTS_TIMEOUT_MS', async () => {
    vi.useFakeTimers()
    layout(new DOMRect(100, 200, 300, 40))
    const answer = setup().variants(target(), { variants: VARIANTS, requested: 3 })
    vi.advanceTimersByTime(VARIANTS_TIMEOUT_MS)
    await expect(answer).resolves.toEqual({ kind: 'sem resposta' })
    expect(sheet.active()).toBe(false)
  })

  test('VARI-06 Esc, × e pagehide devolvem dispensado e voltam ao original', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    let answer = p.variants(target(), { variants: VARIANTS, requested: 3 })
    key('Escape')
    await expect(answer).resolves.toEqual({ kind: 'dispensado' })
    expect(sheet.active()).toBe(false)

    answer = p.variants(target(), { variants: VARIANTS, requested: 3 })
    click(ui.root.querySelector('.pxa-variants > header button')!)
    await expect(answer).resolves.toEqual({ kind: 'dispensado' })
    expect(sheet.active()).toBe(false)

    answer = p.variants(target(), { variants: VARIANTS, requested: 3 })
    window.dispatchEvent(new Event('pagehide'))
    await expect(answer).resolves.toEqual({ kind: 'dispensado' })
    expect(sheet.active()).toBe(false)
    expect(p.isOpen()).toBe(false)
  })

  test('VARI-06 dismiss devolve dispensado; sem nada aberto não faz nada', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    p.dismiss()
    const answer = p.preview(target(), { css: '#alvo { color: red }', message: 'x' })
    p.dismiss()
    await expect(answer).resolves.toBe('dispensado')
    expect(sheet.active()).toBe(false)
  })

  test('VARI-06 um novo pedido devolve substituído ao anterior e abre o novo', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    const first = p.preview(target(), { css: '#alvo { color: red }', message: 'x' })
    const second = p.variants(target(), { variants: VARIANTS, requested: 3 })
    await expect(first).resolves.toBe('substituído')
    expect(p.isOpen()).toBe(true)
    expect(cards()).toHaveLength(3)
    expect(color()).toBe('red')
    const third = p.preview(target(), { css: '#alvo { color: blue }', message: 'y' })
    await expect(second).resolves.toEqual({ kind: 'substituído' })
    expect(color()).toBe('blue')
    click(button('Desfazer'))
    await expect(third).resolves.toBe('desfazer')
    expect(ui.root.querySelectorAll('.pxa-variants')).toHaveLength(1)
  })

  test('VARI-07 mostra "o dev pediu N" quando a quantidade difere', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().variants(target(), { variants: VARIANTS, requested: 2 })
    expect(win()!.querySelector('.pxa-variant-asked')!.textContent).toBe('o dev pediu 2')
  })

  test('VARI-08 janela arrastável pelo cabeçalho, no shadow root do PxA', () => {
    layout(new DOMRect(100, 200, 300, 40))
    void setup().variants(target(), { variants: VARIANTS, requested: 3 })
    expect(ui.host.hasAttribute('data-pxa-ignore')).toBe(true)
    expect(win()!.getRootNode()).toBe(ui.root)
    const header = win()!.querySelector<HTMLElement>(':scope > header')!
    expect(header.tabIndex).toBe(0)
    expect(header.title).toContain('Arraste')
  })

  test('VARI-08 fica fora do retângulo do elemento quando cabe', () => {
    // À direita do elemento.
    layout(new DOMRect(100, 200, 300, 40))
    const p = setup()
    void p.variants(target(), { variants: VARIANTS, requested: 3 })
    expect(pos()).toEqual(['412px', '200px'])
    p.dismiss()
    vi.restoreAllMocks()
    // Sem espaço à direita: à esquerda.
    layout(new DOMRect(600, 200, 380, 40))
    void p.variants(target(), { variants: VARIANTS, requested: 3 })
    expect(pos()).toEqual(['248px', '200px'])
    p.dismiss()
    vi.restoreAllMocks()
    // Largo demais dos dois lados: abaixo.
    layout(new DOMRect(20, 100, 980, 40))
    void p.variants(target(), { variants: VARIANTS, requested: 3 })
    expect(pos()).toEqual(['20px', '152px'])
  })

  test('VARI-08 sem espaço em volta: canto inferior direito', () => {
    layout(new DOMRect(0, 0, 1024, 768))
    void setup().variants(target(), { variants: VARIANTS, requested: 3 })
    expect(pos()).toEqual(['672px', '456px'])
  })

  test('VARI-08 cabe em 390px: largura e altura limitadas com rolagem interna', () => {
    const rule = (sel: string) => STYLES.slice(STYLES.indexOf(`${sel} {`), STYLES.indexOf('}', STYLES.indexOf(`${sel} {`)))
    expect(rule('.pxa-variants')).toMatch(/max-width: calc\(100vw - \d+px\)/)
    expect(rule('.pxa-variants')).toMatch(/max-height: calc\(100vh - \d+px\)/)
    expect(rule('.pxa-variants-body')).toContain('overflow-y: auto')
  })

  test('SEGC-04 rótulo, porquê e texto do Misturar… entram como texto, nunca HTML', async () => {
    layout(new DOMRect(100, 200, 300, 40))
    const evil: Variant[] = [{ label: '<img src=x onerror=alert(1)>', why: '<script>alert(1)</script>', css: '#alvo { color: red }' }]
    const answer = setup().variants(target(), { variants: evil, requested: 1 })
    expect(win()!.querySelector('img, script')).toBeNull()
    expect(cards()[0]!.querySelector('.pxa-variant-label')!.textContent).toBe('<img src=x onerror=alert(1)>')
    expect(cards()[0]!.querySelector('.pxa-variant-why')!.textContent).toBe('<script>alert(1)</script>')
    click(button('Misturar…'))
    win()!.querySelector('textarea')!.value = '<b>oi</b>'
    click(button('Enviar'))
    await expect(answer).resolves.toEqual({ kind: 'misturar', text: '<b>oi</b>' })
  })
})
