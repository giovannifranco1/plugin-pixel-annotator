import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { createPreviewSheet, type PreviewSheet } from '@/entrypoints/annotator.content/preview-sheet'

let sheet: PreviewSheet
const pageSheet = new CSSStyleSheet()

const color = () => getComputedStyle(document.querySelector('#alvo')!).color
const ours = () => document.adoptedStyleSheets.filter((s) => s !== pageSheet)

beforeEach(() => {
  document.body.innerHTML = '<p id="alvo">x</p>'
  pageSheet.replaceSync('.pagina { margin: 0 }')
  document.adoptedStyleSheets = [pageSheet]
  sheet = createPreviewSheet()
})
afterEach(() => {
  sheet.clear()
  document.adoptedStyleSheets = []
})

describe('preview-sheet', () => {
  test('PREV-03 show aplica o CSS como folha construída no fim de adoptedStyleSheets', () => {
    sheet.show('#alvo { color: red }')
    expect(document.adoptedStyleSheets).toHaveLength(2)
    expect(document.adoptedStyleSheets[0]).toBe(pageSheet)
    expect(color()).toBe('red')
    expect(sheet.active()).toBe(true)
  })

  test('PREV-03 trocar de variante é outro show: mesma folha, CSS novo, sem duplicar', () => {
    sheet.show('#alvo { color: red }')
    const first = ours()[0]
    sheet.show('#alvo { color: blue }')
    expect(ours()).toHaveLength(1)
    expect(ours()[0]).toBe(first)
    expect(color()).toBe('blue')
  })

  test('PREV-03 clear tira o CSS da página e preserva as folhas da página', () => {
    sheet.show('#alvo { color: red }')
    sheet.clear()
    expect(document.adoptedStyleSheets).toEqual([pageSheet])
    expect(color()).not.toBe('red')
    expect(sheet.active()).toBe(false)
  })

  test('PREV-03 clear sem show não quebra', () => {
    expect(() => sheet.clear()).not.toThrow()
    expect(document.adoptedStyleSheets).toEqual([pageSheet])
  })

  test('PREV-05 keep mantém a Prévia aplicada e kept devolve o alvo', () => {
    expect(sheet.kept()).toBeNull()
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'B', annotationId: 'a1' })
    expect(sheet.kept()).toEqual({ label: 'B', annotationId: 'a1' })
    expect(color()).toBe('red')
    expect(sheet.active()).toBe(true)
  })

  test('PREV-05 keep sem folha ativa não marca Prévia', () => {
    sheet.keep({ label: 'B', selector: '.x' })
    expect(sheet.kept()).toBeNull()
  })

  test('PREV-05 Remover prévia (clear) apaga o estado mantido', () => {
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'A', selector: '#alvo' })
    sheet.clear()
    expect(sheet.kept()).toBeNull()
    expect(ours()).toHaveLength(0)
  })

  test('PREV-05 novo show depois de keep descarta a Prévia mantida anterior', () => {
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'A', annotationId: 'a1' })
    sheet.show('#alvo { color: blue }')
    expect(sheet.kept()).toBeNull()
  })

  test('PREV-05 onChange avisa quando a Prévia mantida muda (keep, clear, show que a descarta)', () => {
    const calls: Array<ReturnType<PreviewSheet['kept']>> = []
    const off = sheet.onChange(() => calls.push(sheet.kept()))
    sheet.show('#alvo { color: red }') // nada mantido ainda: sem aviso
    expect(calls).toEqual([])
    sheet.keep({ label: 'A', annotationId: 'a1' })
    expect(calls).toEqual([{ label: 'A', annotationId: 'a1' }])
    sheet.show('#alvo { color: blue }') // nova Prévia descarta a mantida
    expect(calls).toEqual([{ label: 'A', annotationId: 'a1' }, null])
    sheet.clear() // já não havia mantida: sem aviso
    expect(calls).toHaveLength(2)
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'B', selector: '#alvo' })
    sheet.clear()
    expect(calls.slice(2)).toEqual([{ label: 'B', selector: '#alvo' }, null])
    off()
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'C', annotationId: 'a1' })
    expect(calls).toHaveLength(4)
  })

  test('PREV-05 ensure recoloca a folha no fim quando a página reatribui adoptedStyleSheets', () => {
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'B', annotationId: 'a1' })
    const other = new CSSStyleSheet()
    document.adoptedStyleSheets = [pageSheet, other]
    expect(color()).not.toBe('red')
    sheet.ensure()
    expect(document.adoptedStyleSheets).toHaveLength(3)
    expect(document.adoptedStyleSheets.slice(0, 2)).toEqual([pageSheet, other])
    expect(color()).toBe('red')
  })

  test('PREV-05 ensure não mexe em adoptedStyleSheets se a folha já está lá ou não há folha ativa', () => {
    let list: CSSStyleSheet[] = []
    let writes = 0
    const fake = {
      get adoptedStyleSheets() { return list },
      set adoptedStyleSheets(v: CSSStyleSheet[]) { writes++; list = v },
    } as unknown as Document
    const s = createPreviewSheet(fake)
    s.ensure()
    expect(writes).toBe(0)
    s.show('#alvo { color: red }')
    expect(writes).toBe(1)
    for (let i = 0; i < 5; i++) s.ensure()
    expect(writes).toBe(1)
    expect(list).toHaveLength(1)
  })

  test('SEGC-02 nada entra no DOM: sem <style>, sem atributo style, styleSheets intacto', () => {
    const el = document.querySelector('#alvo')!
    const nodes = document.documentElement.outerHTML
    sheet.show('#alvo { color: red }')
    sheet.keep({ label: 'A', annotationId: 'a1' })
    expect(document.querySelectorAll('style, link').length).toBe(0)
    expect(el.hasAttribute('style')).toBe(false)
    expect(document.documentElement.outerHTML).toBe(nodes)
    sheet.clear()
    expect(document.documentElement.outerHTML).toBe(nodes)
  })

  test('SEGC-02 sai por completo: depois de clear nenhuma folha nossa fica, e ensure não a recoloca', () => {
    sheet.show('#alvo { color: red }')
    sheet.clear()
    sheet.ensure()
    expect(document.adoptedStyleSheets).toEqual([pageSheet])
    expect(color()).not.toBe('red')
  })

  test('SEGC-02 aceita um document injetado (iframe/teste) e só mexe nele', () => {
    const fake = { adoptedStyleSheets: [] as CSSStyleSheet[] } as unknown as Document
    const other = createPreviewSheet(fake)
    other.show('#alvo { color: red }')
    expect(fake.adoptedStyleSheets).toHaveLength(1)
    expect(document.adoptedStyleSheets).toEqual([pageSheet])
    other.clear()
    expect(fake.adoptedStyleSheets).toHaveLength(0)
  })
})
