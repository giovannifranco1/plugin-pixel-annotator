import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createPanel, type PanelActions } from '@/entrypoints/annotator.content/ui/panel'
import { createPreviewSheet } from '@/entrypoints/annotator.content/preview-sheet'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { createStore, type AnnotationStore } from '@/lib/store'
import { draft } from './fixtures/annotations'

let ui: UiHost
let store: AnnotationStore
let panel: ReturnType<typeof createPanel>
/** Só as ações obrigatórias; a Prévia (opcional) entra nos testes dela. */
type BaseActions = Omit<PanelActions, 'preview' | 'onRemovePreview' | 'working' | 'onStopWorking'>
let actions: { [K in keyof BaseActions]: ReturnType<typeof vi.fn<BaseActions[K]>> }

beforeEach(() => {
  ui = createHost()
  store = createStore()
  actions = {
    onFocus: vi.fn<PanelActions['onFocus']>(), onEdit: vi.fn<PanelActions['onEdit']>(), onDelete: vi.fn<PanelActions['onDelete']>(),
    onExportZip: vi.fn<PanelActions['onExportZip']>(), onCopyMarkdown: vi.fn<PanelActions['onCopyMarkdown']>(), onClearAll: vi.fn<PanelActions['onClearAll']>(),
    onPresent: vi.fn<PanelActions['onPresent']>(), onImport: vi.fn<PanelActions['onImport']>(), onDraw: vi.fn<PanelActions['onDraw']>(),
    onChangelog: vi.fn<PanelActions['onChangelog']>(), onReopen: vi.fn<PanelActions['onReopen']>(), onOptions: vi.fn<PanelActions['onOptions']>(),
    onSend: vi.fn<PanelActions['onSend']>(),
  }
  panel = createPanel(ui, store, actions)
  panel.show()
})
afterEach(() => ui.host.remove())

const $ = <T extends Element = HTMLElement>(sel: string) => ui.root.querySelector<T & HTMLElement>(sel)
const $$ = (sel: string) => Array.from(ui.root.querySelectorAll<HTMLElement>(sel))
const button = (label: string) => $$('button').find((b) => b.textContent?.includes(label) || b.getAttribute('aria-label')?.includes(label)) as HTMLButtonElement
const menuBtn = () => $<HTMLButtonElement>('header button[aria-label="Ações"]')!
/** Abre o ⋮ da anotação n (se fechado) e devolve o item do menu. */
const itemMenu = (n: number, label: string) => {
  const kebab = $<HTMLButtonElement>(`button[aria-label="Ações da anotação ${n}"]`)!
  if (kebab.getAttribute('aria-expanded') !== 'true') kebab.click()
  return $$('.pxa-menu .pxa-menu-item').find((b) => b.textContent === label) as HTMLButtonElement
}
/** Abre o menu de ações (se fechado) e devolve o item. */
const menuItem = (label: string) => {
  if (menuBtn().getAttribute('aria-expanded') !== 'true') menuBtn().click()
  return $$('.pxa-menu .pxa-menu-item').find((b) => b.textContent === label) as HTMLButtonElement
}

describe('panel', () => {
  test('PAIN-01 lista itens em ordem com número, ícone, largura, caminho e início da nota', () => {
    store.add(draft({ note: 'primeira' }))
    store.add(draft({ note: 'segunda', path: '/x?y=1' }))
    const items = $$('li.pxa-item')
    expect(items).toHaveLength(2)
    expect(items[0]!.textContent).toContain('#1')
    const cat = items[0]!.querySelector('.pxa-cat')!
    expect(cat.getAttribute('title')).toBe('mobile')
    expect(cat.querySelector('svg[width="12"]')).not.toBeNull()
    expect(items[0]!.textContent).not.toMatch(/📱|📟|🖥/)
    expect(items[0]!.textContent).toContain('390px')
    expect(items[0]!.textContent).toContain('/dashboard?tab=2')
    expect(items[0]!.textContent).toContain('primeira')
    expect(items[1]!.textContent).toContain('/x?y=1')
    expect($('header')!.textContent).toContain('(2)')
  })

  test('PAIN-01 nota longa cortada em 60 caracteres com reticências', () => {
    store.add(draft({ note: 'a'.repeat(80) }))
    expect($('.pxa-item-note')!.textContent).toBe('a'.repeat(60) + '…')
  })

  test('PAIN-02 clique no item chama onFocus com o id', () => {
    const a = store.add(draft())
    $('.pxa-item-main')!.click()
    expect(actions.onFocus).toHaveBeenCalledWith(a.id)
  })

  test('PAIN-03/PAIN-04 editar e excluir no ⋮ da anotação', () => {
    const a = store.add(draft())
    itemMenu(1, 'Editar').click()
    expect(actions.onEdit).toHaveBeenCalledWith(a.id)
    expect($('.pxa-menu')!.hidden).toBe(true)
    itemMenu(1, 'Excluir').click()
    expect(actions.onDelete).toHaveBeenCalledWith(a.id)
  })

  test('PAIN-03/PAIN-04 cada item tem só o Mandar pro Claude (ENVI-02) e o ⋮ (ícones pixel, sem emoji); Excluir vem por último, destacado', () => {
    store.add(draft())
    const li = $('li.pxa-item')!
    const btns = Array.from(li.querySelectorAll(':scope > button'))
    expect(btns.map((b) => b.getAttribute('aria-label') ?? 'main')).toEqual(['main', 'Mandar a anotação 1 pro Claude', 'Ações da anotação 1'])
    const kebab = btns[2]!
    expect(kebab.querySelector('svg[shape-rendering="crispEdges"][width="12"]')).not.toBeNull()
    expect(kebab.textContent).toBe('')
    expect(kebab.getAttribute('aria-haspopup')).toBe('menu')
    itemMenu(1, 'Editar')
    expect(kebab.getAttribute('aria-expanded')).toBe('true')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Editar', 'Desenhar no print', 'Excluir'])
    expect($('.pxa-menu .pxa-danger')!.textContent).toBe('Excluir')
  })

  test('abrir o ⋮ de outra anotação troca o menu; abrir o do cabeçalho também', () => {
    store.add(draft())
    store.add(draft())
    itemMenu(1, 'Editar')
    itemMenu(2, 'Editar')
    expect(ui.root.querySelector('button[aria-label="Ações da anotação 1"]')!.getAttribute('aria-expanded')).toBe('false')
    expect(ui.root.querySelector('button[aria-label="Ações da anotação 2"]')!.getAttribute('aria-expanded')).toBe('true')
    menuBtn().click()
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Apresentar', 'Importar .zip', 'Exportar .zip', 'Changelog', 'Configurações'])
  })

  test('EXPO-01 exportar .zip fica no menu de ações do cabeçalho; rodapé com mandar abertas (ENVI-02), limpar e copiar', () => {
    store.add(draft())
    expect(menuBtn().querySelector('svg[shape-rendering="crispEdges"]')).not.toBeNull()
    expect(menuBtn().getAttribute('aria-haspopup')).toBe('menu')
    menuItem('Exportar .zip').click()
    expect(actions.onExportZip).toHaveBeenCalled()
    expect($('.pxa-menu')!.hidden).toBe(true) // escolher um item fecha o menu
    expect(Array.from($('footer')!.querySelectorAll('button')).map((b) => b.textContent || b.getAttribute('aria-label'))).toEqual(['Limpar tudo', 'Mandar as anotações abertas pro Claude', 'Copiar markdown'])
    expect($('footer .pxa-primary')!.textContent).toBe('Copiar markdown')
  })

  test('EXPO-05 confirmação no singular com 1 anotação', () => {
    store.add(draft())
    button('Limpar tudo').click()
    expect($('.pxa-confirm')!.textContent).toBe('Apagar 1 anotação?')
  })

  test('PAIN-05 vazio mostra instrução e desabilita exportar/copiar/limpar', () => {
    expect($('.pxa-empty')!.textContent).toContain('Clique em um elemento')
    expect(menuItem('Exportar .zip').disabled).toBe(true)
    for (const l of ['Copiar markdown', 'Limpar tudo']) expect(button(l).disabled, l).toBe(true)
    store.add(draft()) // com o menu aberto: ele é redesenhado
    expect(menuItem('Exportar .zip').disabled).toBe(false)
    for (const l of ['Copiar markdown', 'Limpar tudo']) expect(button(l).disabled, l).toBe(false)
    menuItem('Exportar .zip').click()
    button('Copiar markdown').click()
    expect(actions.onExportZip).toHaveBeenCalled()
    expect(actions.onCopyMarkdown).toHaveBeenCalled()
  })

  test('EXPO-05 limpar tudo pede confirmação; "Não" não apaga; "Sim" chama onClearAll', () => {
    store.add(draft()); store.add(draft())
    button('Limpar tudo').click()
    expect($('.pxa-confirm')!.textContent).toContain('Apagar 2 anotações?')
    button('Não').click()
    expect(actions.onClearAll).not.toHaveBeenCalled()
    expect($('.pxa-confirm')).toBeNull()
    button('Limpar tudo').click()
    button('Sim').click()
    expect(actions.onClearAll).toHaveBeenCalled()
  })

  test('PAIN-01 recolher deixa só a barra com o contador; expandir volta a lista', () => {
    store.add(draft())
    button('Recolher painel').click()
    expect($('.pxa-panel')!.classList.contains('pxa-collapsed')).toBe(true)
    expect($('header')!.textContent).toContain('(1)')
    button('Expandir painel').click()
    expect($('.pxa-panel')!.classList.contains('pxa-collapsed')).toBe(false)
  })

  test('PAIN-01 botão de recolher é seta pixel 12px (não glifo de texto) e inverte ao recolher', () => {
    const collapse = button('Recolher painel')
    expect(collapse.textContent).toBe('')
    const svg = collapse.querySelector('svg[shape-rendering="crispEdges"]')!
    expect(svg.getAttribute('width')).toBe('12')
    const down = collapse.innerHTML
    collapse.click()
    expect(button('Expandir painel').innerHTML).not.toBe(down)
  })

  test('ANOT-04 autoCollapse segue a largura até o dev recolher/expandir à mão', () => {
    const ui2 = createHost()
    const p = createPanel(ui2, store, actions)
    const cls = () => ui2.root.querySelector('.pxa-panel')!.classList
    p.show()
    p.autoCollapse(true)
    expect(cls().contains('pxa-collapsed')).toBe(true)
    p.autoCollapse(false)
    expect(cls().contains('pxa-collapsed')).toBe(false)
    ui2.root.querySelector<HTMLButtonElement>('button[aria-label="Recolher painel"]')!.click()
    p.autoCollapse(false)
    expect(cls().contains('pxa-collapsed')).toBe(true) // escolha manual vence
    p.hide(); p.show()
    p.autoCollapse(false)
    expect(cls().contains('pxa-collapsed')).toBe(false) // reativar devolve o controle à largura
    ui2.host.remove()
  })

  test('PAIN-01 hide oculta o painel', () => {
    const ui2 = createHost()
    const p = createPanel(ui2, store, actions)
    p.show()
    p.hide()
    expect(ui2.root.querySelector<HTMLElement>('.pxa-panel')!.style.display).toBe('none')
    ui2.host.remove()
  })

  test('APRE-01 "Apresentar" no menu de ações, habilitado só com anotações', () => {
    expect(menuItem('Apresentar').disabled).toBe(true)
    store.add(draft())
    menuItem('Apresentar').click()
    expect(actions.onPresent).toHaveBeenCalled()
  })

  test('IMPO-02 "Importar .zip" abre o seletor de arquivo e entrega o arquivo escolhido', () => {
    expect(menuItem('Importar .zip').disabled).toBe(false) // funciona com o painel vazio
    const input = $<HTMLInputElement>('input[type="file"]')!
    expect(input.accept).toContain('.zip')
    const picked = vi.spyOn(input, 'click').mockImplementation(() => {})
    menuItem('Importar .zip').click()
    expect(picked).toHaveBeenCalled()
    const file = new File([new Uint8Array([1])], 'pxa.zip', { type: 'application/zip' })
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    input.dispatchEvent(new Event('change'))
    expect(actions.onImport).toHaveBeenCalledWith(file)
    expect(input.value).toBe('') // escolher o mesmo arquivo de novo dispara change outra vez
  })

  test('ERRO-04 selo ⚠ N no item com erros', () => {
    const err = { kind: 'console' as const, message: 'x', at: '2026-11-14T12:00:00.000Z', count: 1 }
    store.add(draft({ errors: [err, { ...err, message: 'y' }] }))
    store.add(draft())
    const badges = $$('.pxa-err')
    expect(badges).toHaveLength(1)
    expect(badges[0]!.textContent).toBe('⚠ 2')
    expect(badges[0]!.title).toBe('2 erros no console')
  })

  test('DESE-01/DESE-05 "Desenhar no print" no ⋮ só em itens com print', () => {
    const withShot = store.add(draft())
    store.add(draft({ shot: null }))
    itemMenu(2, 'Editar')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Editar', 'Excluir'])
    itemMenu(1, 'Desenhar no print').click()
    expect(actions.onDraw).toHaveBeenCalledWith(withShot.id)
  })

  test('DESE-04 item com Desenho mostra a miniatura do print composto; URL reaproveitada e liberada quando o Desenho muda', () => {
    let n = 0
    const urls = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`)
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const composite = new Blob(['c'])
    const a = store.add(draft({ drawing: { strokes: [], block: 2, composite } }))
    store.add(draft())
    expect($$('img.pxa-thumb').map((i) => i.getAttribute('src'))).toEqual(['blob:1'])
    expect(urls).toHaveBeenCalledWith(composite)
    store.update(a.id, { note: 'outra' }) // mesmo composto: sem decodificar de novo
    expect(urls).toHaveBeenCalledTimes(1)
    expect(revoke).not.toHaveBeenCalled()
    store.update(a.id, { drawing: { strokes: [], block: 2, composite: new Blob(['d']) } })
    expect(revoke).toHaveBeenCalledWith('blob:1')
    expect($('img.pxa-thumb')!.getAttribute('src')).toBe('blob:2')
    vi.restoreAllMocks()
  })

  test('IMPO-03 item importado mostra o número e a origem originais', () => {
    store.importAnnotations([{ ...draft(), id: 'x', number: 3, createdAt: '', updatedAt: '' }], 'https://staging.app.com')
    expect($('.pxa-imported')!.textContent).toBe('#3 de staging.app.com')
  })

  test('IMPO-05 importada cujo elemento não está na página avisa no item (outra rota e próprias não)', () => {
    document.body.innerHTML = '<p id="existe">x</p>'
    const here = location.pathname
    const imported = (id: string, selector: string, pathname = here) => ({ ...draft({ selector, pathname }), id, number: 3, createdAt: '', updatedAt: '' })
    store.importAnnotations([imported('x', '#sumiu'), imported('y', '#existe'), imported('z', '#sumiu', '/outra-rota')], 'https://a.com')
    store.add(draft({ selector: '#sumiu', pathname: here }))
    expect($$('li.pxa-item').filter((li) => li.querySelector('.pxa-missing')).map((li) => li.dataset.id)).toEqual(['x'])
    expect($$('.pxa-missing').map((m) => m.textContent)).toEqual(['elemento não encontrado'])
  })

  test('menu de ações: ordem dos itens, setas, Esc fecha e devolve o foco ao botão', () => {
    store.add(draft())
    menuBtn().click()
    expect(menuBtn().getAttribute('aria-expanded')).toBe('true')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Apresentar', 'Importar .zip', 'Exportar .zip', 'Changelog', 'Configurações'])
    const items = $$('.pxa-menu .pxa-menu-item')
    expect(ui.root.activeElement).toBe(items[0])
    const key = (k: string) => ui.root.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true }))
    key('ArrowDown')
    expect(ui.root.activeElement).toBe(items[1])
    key('ArrowUp')
    key('ArrowUp') // dá a volta
    expect(ui.root.activeElement).toBe(items[4])
    key('Escape')
    expect($('.pxa-menu')!.hidden).toBe(true)
    expect(menuBtn().getAttribute('aria-expanded')).toBe('false')
    expect(ui.root.activeElement).toBe(menuBtn())
  })

  test('menu de ações fecha ao clicar fora dele (no resto do painel), não só no próprio ⋮', () => {
    store.add(draft())
    const down = (node: Element) => node.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }))
    // Cabeçalho: abre pelo ⋮ e fecha clicando num item qualquer da lista (fora do menu).
    menuBtn().click()
    expect(menuBtn().getAttribute('aria-expanded')).toBe('true')
    down($('.pxa-item-main')!)
    expect($('.pxa-menu')!.hidden).toBe(true)
    expect(menuBtn().getAttribute('aria-expanded')).toBe('false')
    // Clicar dentro do próprio menu não fecha.
    menuBtn().click()
    down($('.pxa-menu .pxa-menu-item')!)
    expect($('.pxa-menu')!.hidden).toBe(false)
    // Item: abre o ⋮ da anotação e fecha clicando no cabeçalho (fora do menu).
    itemMenu(1, 'Editar')
    expect($<HTMLButtonElement>('button[aria-label="Ações da anotação 1"]')!.getAttribute('aria-expanded')).toBe('true')
    down($('.pxa-item-note')!)
    expect($('.pxa-menu')!.hidden).toBe(true)
  })

  test('menu de ações: ferramentas no topo, sem título de grupo, marcadas quando ligadas', () => {
    const ui2 = createHost()
    let on = false
    const tool = { label: 'Lupa', title: 'Zoom', isOn: () => on, toggle: vi.fn(() => { on = !on }) }
    const p = createPanel(ui2, createStore(), actions, [tool])
    p.show()
    const q = (sel: string) => Array.from(ui2.root.querySelectorAll<HTMLElement>(sel))
    const btn = ui2.root.querySelector<HTMLButtonElement>('header button[aria-label="Ações"]')!
    btn.click()
    expect(q('.pxa-menu-label')).toHaveLength(0)
    expect(q('.pxa-menu-sep')).toHaveLength(2) // ferramentas | ações | Changelog
    const lupa = q('.pxa-menu-item')[0]!
    expect(lupa.getAttribute('role')).toBe('menuitemcheckbox')
    expect(lupa.getAttribute('aria-checked')).toBe('false')
    expect(lupa.querySelector('svg')).toBeNull()
    lupa.click()
    expect(tool.toggle).toHaveBeenCalled()
    p.syncTools()
    expect(btn.classList.contains('pxa-tool-on')).toBe(true) // ferramenta ligada aparece no ícone com o menu fechado
    btn.click()
    expect(q('.pxa-menu-item')[0]!.getAttribute('aria-checked')).toBe('true')
    expect(q('.pxa-menu-item')[0]!.querySelector('svg circle')).not.toBeNull() // check em círculo
    expect(q('.pxa-menu-item')[0]!.textContent).toBe('Lupa')
    expect(p.closeMenu()).toBe(true)
    expect(p.closeMenu()).toBe(false)
    ui2.host.remove()
  })

  test('NOVI-01 "Changelog" vem depois de uma linha, antes só de Configurações, e chama onChangelog', () => {
    const item = menuItem('Changelog')
    const children = $$('.pxa-menu > *')
    expect(children.at(-2)).toBe(item)
    expect(children.at(-3)!.classList.contains('pxa-menu-sep')).toBe(true)
    expect(item.disabled).toBe(false) // vale mesmo sem anotações
    item.click()
    expect(actions.onChangelog).toHaveBeenCalledTimes(1)
    expect($('.pxa-menu')!.hidden).toBe(true)
  })

  test('NOVI-09/10 ponto de novidade no ⋮ e no item Changelog, enquanto houver novidade', () => {
    panel.setNews(true)
    expect(menuBtn().classList.contains('pxa-news')).toBe(true)
    expect(menuBtn().title).toBe('Ações (há novidades)')
    expect(menuItem('Changelog').querySelector('.pxa-news-dot')).not.toBeNull()
    expect(menuItem('Changelog').textContent).toBe('Changelog')
    panel.setNews(false) // com o menu aberto: redesenha
    expect(menuBtn().classList.contains('pxa-news')).toBe(false)
    expect(menuBtn().title).toBe('Ações')
    expect(menuItem('Changelog').querySelector('.pxa-news-dot')).toBeNull()
  })

  test('RESO-02 item Resolvido aparece riscado com o resumo e o Marcador esmaecido', () => {
    const a = store.add(draft({ note: 'botão desalinhado' }))
    store.add(draft({ note: 'aberta' }))
    store.resolve(a.id, 'alinhei o <b>botão</b>')
    const [resolved, open] = $$('li.pxa-item')
    expect(resolved!.classList.contains('pxa-item--resolved')).toBe(true)
    expect(open!.classList.contains('pxa-item--resolved')).toBe(false)
    const summary = resolved!.querySelector('.pxa-item-resolution')!
    expect(summary.textContent).toBe('alinhei o <b>botão</b>') // texto, nunca HTML
    expect(summary.querySelector('svg[shape-rendering="crispEdges"]')).not.toBeNull() // check pixel, sem emoji
    expect(summary.querySelector('b')).toBeNull()
    expect(open!.querySelector('.pxa-item-resolution')).toBeNull()
    store.reopen(a.id)
    expect($$('li.pxa-item')[0]!.classList.contains('pxa-item--resolved')).toBe(false)
    expect($$('li.pxa-item')[0]!.querySelector('.pxa-item-resolution')).toBeNull()
  })

  test('RESO-03 Reabrir no ⋮ só aparece em Resolvida e reabre', () => {
    const a = store.add(draft())
    itemMenu(1, 'Editar')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Editar', 'Desenhar no print', 'Excluir'])
    panel.closeMenu()
    store.resolve(a.id, 'feito')
    itemMenu(1, 'Editar')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Editar', 'Desenhar no print', 'Reabrir', 'Excluir'])
    itemMenu(1, 'Reabrir').click()
    expect(actions.onReopen).toHaveBeenCalledWith(a.id)
    expect($('.pxa-menu')!.hidden).toBe(true)
  })

  test('CONF-01 item Configurações no menu de ações pede pxa:open-options', () => {
    const item = menuItem('Configurações')
    const children = $$('.pxa-menu > *')
    expect(children.at(-1)).toBe(item)
    expect(children.at(-2)!.textContent).toBe('Changelog')
    expect(item.disabled).toBe(false) // vale mesmo sem anotações
    item.click()
    expect(actions.onOptions).toHaveBeenCalledTimes(1)
    expect($('.pxa-menu')!.hidden).toBe(true)
  })

  describe('variantes e Prévia', () => {
    const variants = [
      { label: 'Vermelho', why: 'contraste', css: '#a { color: red }' },
      { label: 'Azul <b>', why: 'marca <i>x</i>', css: '#a { color: blue }' },
    ]
    /** Painel ligado a uma folha de Prévia real (num document falso); Remover prévia = `clear`, como no controller. */
    function withPreview() {
      panel.hide()
      ui.layer.replaceChildren()
      const sheet = createPreviewSheet({ adoptedStyleSheets: [] } as unknown as Document)
      const onRemovePreview = vi.fn(() => sheet.clear())
      createPanel(ui, store, { ...actions, preview: sheet, onRemovePreview }).show()
      return { sheet, onRemovePreview }
    }

    /** Abre o <details> como o clique no summary: `open` + evento `toggle`. */
    function openDetails(details: HTMLDetailsElement) {
      details.open = true
      details.dispatchEvent(new Event('toggle'))
    }

    test('HIST-02 o detalhe das rodadas só é montado ao abrir o <details>, uma vez', () => {
      const a = store.add(draft())
      store.addRound(a.id, { requested: 2, variants, outcome: { kind: 'nenhuma' } })
      const details = $<HTMLDetailsElement>('.pxa-item-variants details')!
      expect(details.querySelector('ol')).toBeNull()
      openDetails(details)
      expect(details.querySelectorAll('li.pxa-round')).toHaveLength(1)
      details.open = false
      details.dispatchEvent(new Event('toggle'))
      openDetails(details)
      expect(details.querySelectorAll('ol')).toHaveLength(1)
    })

    test('HIST-02 item mostra quantas rodadas e a escolhida da última; o detalhe das rodadas fica num <details> em texto', () => {
      const a = store.add(draft())
      expect($('.pxa-item-variants')).toBeNull()
      store.addRound(a.id, { requested: 2, variants, outcome: { kind: 'nenhuma' } })
      expect($('.pxa-item-variants-line')!.textContent).toBe('Variantes: 1 rodada · última: nenhuma serviu')
      store.addRound(a.id, { requested: 2, variants, outcome: { kind: 'escolhida', index: 1 } })
      expect($('.pxa-item-variants-line')!.textContent).toBe('Variantes: 2 rodadas · última: escolhida B "Azul <b>"')
      const details = $<HTMLDetailsElement>('.pxa-item-variants details')!
      expect(details.open).toBe(false)
      openDetails(details)
      const rounds = details.querySelectorAll('li.pxa-round')
      expect(rounds).toHaveLength(2)
      expect(rounds[1]!.textContent).toContain('Rodada 2')
      expect(rounds[1]!.textContent).toContain('B — Azul <b> (escolhida): marca <i>x</i>')
      expect(details.querySelector('b, i')).toBeNull() // SEGC-04: rótulo e porquê só como texto
    })

    test('HIST-02 Misturar… aparece com o texto do dev', () => {
      const a = store.add(draft())
      store.addRound(a.id, { requested: 2, variants, outcome: { kind: 'misturar', text: 'cor do B com o peso do A' } })
      expect($('.pxa-item-variants-line')!.textContent).toBe('Variantes: 1 rodada · última: misturar')
      const details = $<HTMLDetailsElement>('.pxa-item-variants details')!
      openDetails(details)
      expect(details.textContent).toContain('"cor do B com o peso do A"')
    })

    test('PREV-05 selo Prévia + Remover prévia no item quando a Prévia mantida é da anotação', () => {
      const { sheet, onRemovePreview } = withPreview()
      const a = store.add(draft())
      store.add(draft())
      sheet.show('#a { color: blue }')
      expect($('.pxa-preview-badge')).toBeNull()
      sheet.keep({ label: 'Azul', annotationId: a.id })
      const item = $(`li[data-id="${a.id}"]`)!
      expect(item.querySelector('.pxa-preview-badge')!.textContent).toBe('Prévia')
      expect(item.textContent).toContain('Azul')
      expect($$('.pxa-preview-badge')).toHaveLength(1)
      expect($('.pxa-preview-bar')).toBeNull()
      button('Remover prévia').click()
      expect(onRemovePreview).toHaveBeenCalledTimes(1)
      expect($('.pxa-preview-badge')).toBeNull()
    })

    test('PREV-05 Prévia por seletor: selo e Remover prévia no cabeçalho', () => {
      const { sheet, onRemovePreview } = withPreview()
      sheet.show('button.pay { color: red }')
      sheet.keep({ label: 'Prévia', selector: 'button.pay' })
      const bar = $('.pxa-preview-bar')!
      expect(bar.querySelector('.pxa-preview-badge')!.textContent).toBe('Prévia')
      expect(bar.textContent).toContain('button.pay')
      bar.querySelector<HTMLButtonElement>('button')!.click()
      expect(onRemovePreview).toHaveBeenCalledTimes(1)
      expect($('.pxa-preview-bar')).toBeNull()
    })
  })
})

describe('panel: Mandar pro Claude, scanner e conexão', () => {
  test('ENVI-02 cada item tem o botão pixel Mandar pro Claude; clicar manda o id da anotação', () => {
    const a = store.add(draft({ note: 'primeira' }))
    store.add(draft({ note: 'segunda' }))
    const btn = $<HTMLButtonElement>('button[aria-label="Mandar a anotação 1 pro Claude"]')!
    expect(btn.title).toBe('Mandar pro Claude')
    expect(btn.querySelector('svg[shape-rendering="crispEdges"]')).not.toBeNull()
    btn.click()
    expect(actions.onSend).toHaveBeenCalledWith([a.id])
    expect(actions.onFocus).not.toHaveBeenCalled()
    expect($$('li.pxa-item .pxa-item-send')).toHaveLength(2)
  })

  test('ENVI-02 rodapé: botão só ícone, entre Limpar tudo e Copiar markdown, manda só as não Resolvidas; desabilitado sem nenhuma aberta', () => {
    const open = () => $<HTMLButtonElement>('footer .pxa-send-open')!
    expect(open().textContent).toBe('') // só o ícone pixel
    expect(open().querySelector('svg')).not.toBeNull()
    expect(open().title).toBe('Mandar as anotações abertas pro Claude')
    expect(open().getAttribute('aria-label')).toBe('Mandar as anotações abertas pro Claude')
    expect(open().previousElementSibling!.textContent).toBe('Limpar tudo')
    expect(open().nextElementSibling!.textContent).toBe('Copiar markdown')
    expect(STYLES).not.toMatch(/\.pxa-send-open \{[^}]*100%/) // sem a linha inteira
    expect(open().disabled).toBe(true)
    const a = store.add(draft())
    const b = store.add(draft())
    const c = store.add(draft())
    store.resolve(b.id, 'feito')
    expect(open().disabled).toBe(false)
    open().click()
    expect(actions.onSend).toHaveBeenCalledWith([a.id, c.id])
    store.resolve(a.id, 'ok')
    store.resolve(c.id, 'ok')
    expect(open().disabled).toBe(true)
  })

  /** Painel com um scanner falso: `scans` é o estado por id; `notify` redesenha. */
  function withScanner() {
    ui.host.remove()
    ui = createHost()
    store = createStore()
    const scans = new Map<string, { waiting: boolean; label: string }>()
    let notify = () => {}
    const onStopWorking = vi.fn((id: string) => { scans.delete(id); notify() })
    panel = createPanel(ui, store, { ...actions, working: { state: (id) => scans.get(id), onChange: (fn) => { notify = fn } }, onStopWorking })
    panel.show()
    return { scans, notify: () => notify(), onStopWorking }
  }

  test('SCAN-01 item com o scanner ligado mostra "Claude trabalhando…"; × para', () => {
    const { scans, notify, onStopWorking } = withScanner()
    const a = store.add(draft())
    expect($('.pxa-item-working')).toBeNull()
    scans.set(a.id, { waiting: false, label: 'Claude trabalhando…' })
    notify()
    const row = $(`li[data-id="${a.id}"] .pxa-item-working`)!
    expect(row.textContent).toContain('Claude trabalhando…')
    row.querySelector<HTMLButtonElement>('button')!.click()
    expect(onStopWorking).toHaveBeenCalledWith(a.id)
    expect($('.pxa-item-working')).toBeNull()
  })

  test('SCAN-04 item aguardando mostra "Claude perguntou: …" como texto, cortado com o texto inteiro no title; × apaga', () => {
    const { scans, notify, onStopWorking } = withScanner()
    const a = store.add(draft())
    const label = `Claude perguntou: <i>qual</i> ${'cor '.repeat(60)}?`
    scans.set(a.id, { waiting: true, label })
    notify()
    const row = $(`li[data-id="${a.id}"] .pxa-item-working`)!
    expect(row.classList.contains('pxa-item-working--waiting')).toBe(true)
    const span = row.querySelector('span')!
    expect(span.textContent).toBe(label)
    expect(span.querySelector('i')).toBeNull()
    expect(span.title).toBe(label)
    expect(STYLES).toMatch(/\.pxa-item-working > span \{[^}]*text-overflow: ellipsis/)
    expect(STYLES).toMatch(/\.pxa-item-working--waiting > span \{[^}]*var\(--pxa-wait\)[^}]*animation: none/)
    row.querySelector<HTMLButtonElement>('button')!.click()
    expect(onStopWorking).toHaveBeenCalledWith(a.id)
    expect($('.pxa-item-working')).toBeNull()
  })

  test('CONX-01 indicador da conexão no cabeçalho: verde conectado, amarelo reconectando, vermelho desconectado, some sem pareamento', () => {
    const conx = () => $<HTMLButtonElement>('header .pxa-conx')!
    expect(conx().hidden).toBe(true) // status desconhecido = não pareado
    panel.setBridge({ state: 'connected' })
    expect(conx().hidden).toBe(false)
    expect(conx().getAttribute('aria-label')).toBe('Conectado ao Claude')
    expect(conx().title).toBe('Conectado ao Claude')
    expect(conx().dataset.tone).toBe('ok')
    expect(conx().querySelector('svg')).not.toBeNull()
    expect(conx().textContent).toBe('') // só o ícone: cabe em 390px
    for (const s of [{ state: 'connecting' }, { state: 'disconnected', retryInMs: 2000, reason: 'server-gone' }] as const) {
      panel.setBridge(s)
      expect(conx().getAttribute('aria-label')).toBe('Reconectando ao Claude…')
      expect(conx().dataset.tone).toBe('wait')
    }
    for (const s of [{ state: 'disconnected', reason: 'replaced' }, { state: 'disconnected', reason: 'version' }] as const) {
      panel.setBridge(s)
      expect(conx().getAttribute('aria-label')).toBe('Ponte desconectada — veja Configurações')
      expect(conx().dataset.tone).toBe('alert')
    }
    conx().click()
    expect(actions.onOptions).toHaveBeenCalledTimes(1)
    panel.setBridge({ state: 'unpaired' })
    expect(conx().hidden).toBe(true)
  })
})
