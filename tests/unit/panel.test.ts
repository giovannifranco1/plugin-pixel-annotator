import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { createPanel, type PanelActions } from '@/entrypoints/annotator.content/ui/panel'
import { createPreviewSheet } from '@/entrypoints/annotator.content/preview-sheet'
import { STYLES } from '@/entrypoints/annotator.content/ui/styles'
import { CLAUDE_MASCOT, CLAUDE_PALETTE, CLIPBOARD, COMMENT_PLUS, pixelIcon, SEND, SPARKLE } from '@/entrypoints/annotator.content/ui/icons'
import { createStore, type AnnotationStore } from '@/lib/store'
import { draft } from './fixtures/annotations'
import { setLocale } from '@/lib/i18n'

let ui: UiHost
let store: AnnotationStore
let panel: ReturnType<typeof createPanel>
/** Só as ações obrigatórias; a Prévia (opcional) entra nos testes dela. */
type BaseActions = Required<Omit<PanelActions, 'preview' | 'working' | 'onStopWorking' | 'sending'>>
let actions: { [K in keyof BaseActions]: ReturnType<typeof vi.fn<BaseActions[K]>> }

beforeEach(() => {
  ui = createHost()
  store = createStore()
  actions = {
    onFocus: vi.fn<PanelActions['onFocus']>(), onEdit: vi.fn<PanelActions['onEdit']>(), onDelete: vi.fn<PanelActions['onDelete']>(),
    onExportZip: vi.fn<PanelActions['onExportZip']>(), onCopyMarkdown: vi.fn<PanelActions['onCopyMarkdown']>(), onClearAll: vi.fn<PanelActions['onClearAll']>(),
    onPresent: vi.fn<PanelActions['onPresent']>(), onImport: vi.fn<PanelActions['onImport']>(), onDraw: vi.fn<PanelActions['onDraw']>(),
    onChangelog: vi.fn<PanelActions['onChangelog']>(), onReopen: vi.fn<PanelActions['onReopen']>(), onOptions: vi.fn<PanelActions['onOptions']>(),
    onSend: vi.fn<PanelActions['onSend']>(), onToggleVariants: vi.fn<BaseActions['onToggleVariants']>(), onResend: vi.fn<BaseActions['onResend']>(),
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

  test('PAIN-03/PAIN-04/COPI-01 no modo Copiar cada item tem copiar e o ⋮ (ícones pixel, sem emoji); Excluir vem por último, destacado', () => {
    store.add(draft())
    const li = $('li.pxa-item')!
    const btns = Array.from(li.querySelectorAll(':scope > button'))
    expect(btns.map((b) => b.getAttribute('aria-label') ?? 'main')).toEqual(['main', 'Copiar a anotação 1', 'Ações da anotação 1'])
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

  test('EXPO-01 exportar .zip fica no menu de ações do cabeçalho; rodapé do modo Markdown com limpar e copiar', () => {
    store.add(draft())
    expect(menuBtn().querySelector('svg[shape-rendering="crispEdges"]')).not.toBeNull()
    expect(menuBtn().getAttribute('aria-haspopup')).toBe('menu')
    menuItem('Exportar .zip').click()
    expect(actions.onExportZip).toHaveBeenCalled()
    expect($('.pxa-menu')!.hidden).toBe(true) // escolher um item fecha o menu
    expect(Array.from($('footer')!.querySelectorAll('button')).map((b) => b.textContent || b.getAttribute('aria-label'))).toEqual(['Limpar tudo', 'Copiar markdown'])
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

  test('AJUS-06 no Claude MCP a Resolvida não tem Reabrir no ⋮ (o balão de ajuste faz esse papel)', () => {
    const a = store.add(draft())
    store.resolve(a.id, 'feito')
    panel.setClaudeMode(true)
    itemMenu(1, 'Editar')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).not.toContain('Reabrir')
  })

  test('AJUS-07 no Claude MCP, depois de ir pro Claude o ⋮ não tem Editar (nem outra opção no lugar)', () => {
    const a = store.add(draft())
    panel.setClaudeMode(true)
    itemMenu(1, 'Editar')
    panel.closeMenu()
    store.markSent([a.id])
    itemMenu(1, 'Excluir')
    expect($$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)).toEqual(['Gerar variantes', 'Desenhar no print', 'Excluir'])
    panel.closeMenu()
    store.followUp(a.id, 'mais largo') // ajuste ainda não mandado: esse dá para editar
    expect(itemMenu(1, 'Editar')).toBeDefined()
    panel.setClaudeMode(false)
    store.markSent([a.id])
    expect(itemMenu(1, 'Editar')).toBeDefined() // no Copiar não trava
  })

  test('AJUS-09 o balão fica em toda anotação que já foi pro Claude: com ajuste pendente vira editar, depois de mandar volta a pôr nota por cima', () => {
    const a = store.add(draft())
    panel.setClaudeMode(true)
    const redo = () => $<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-redo`)
    expect(redo()).toBeNull() // nunca foi: só a seta
    store.markSent([a.id])
    expect(redo()!.getAttribute('aria-label')).toBe('Pedir um ajuste na anotação 1')
    // seta à esquerda, balão colado no ⋮ (pedido do dev)
    expect(Array.from($(`li[data-id="${a.id}"]`)!.children).map((c) => c.className.split(' ').find((k) => k.startsWith('pxa-item-') && k !== 'pxa-item-main') ?? c.tagName)).toEqual(['DIV', 'pxa-item-send', 'pxa-item-redo', 'pxa-item-menu'].map((k, i) => (i === 0 ? expect.anything() : k)))
    store.followUp(a.id, 'mais largo')
    expect(redo()!.getAttribute('aria-label')).toBe('Editar o ajuste da anotação 1')
    redo()!.click()
    expect(actions.onResend).toHaveBeenCalledWith(a.id)
    store.markSent([a.id])
    expect(redo()!.getAttribute('aria-label')).toBe('Pedir um ajuste na anotação 1')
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
    /** Painel ligado a uma folha de Prévia real (num document falso). */
    function withPreview() {
      panel.hide()
      ui.layer.replaceChildren()
      const sheet = createPreviewSheet({ adoptedStyleSheets: [] } as unknown as Document)
      createPanel(ui, store, { ...actions, preview: sheet }).show()
      return { sheet }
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
      expect($('.pxa-item-variants-line')!.textContent).toBe('Variantes: 1 rodada · última: ficou com o original')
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

    test('HIST-02 Regerar aparece como "pediu outras"', () => {
      const a = store.add(draft())
      store.addRound(a.id, { requested: 2, variants, outcome: { kind: 'regerar' } })
      expect($('.pxa-item-variants-line')!.textContent).toBe('Variantes: 1 rodada · última: pediu outras')
    })

    test('PREV-05 só o selo Prévia no item quando a Prévia mantida é da anotação (sem texto repetido nem botão)', () => {
      const { sheet } = withPreview()
      const a = store.add(draft())
      store.add(draft())
      sheet.show('#a { color: blue }')
      expect($('.pxa-preview-badge')).toBeNull()
      sheet.keep({ label: 'Azul', annotationId: a.id })
      const row = $(`li[data-id="${a.id}"] .pxa-item-preview`)!
      expect(row.textContent).toBe('Prévia')
      expect(row.querySelector('button')).toBeNull()
      expect(row.querySelector<HTMLElement>('.pxa-preview-badge')!.title).toBe('Prévia do Claude na página: Azul')
      expect($$('.pxa-preview-badge')).toHaveLength(1)
      expect($('.pxa-preview-bar')).toBeNull()
    })

    test('PREV-05 Prévia por seletor: só o selo no cabeçalho', () => {
      const { sheet } = withPreview()
      sheet.show('button.pay { color: red }')
      sheet.keep({ label: 'Prévia', selector: 'button.pay' })
      const bar = $('.pxa-preview-bar')!
      expect(bar.textContent).toBe('Prévia')
      expect(bar.querySelector('button')).toBeNull()
      expect(bar.querySelector<HTMLElement>('.pxa-preview-badge')!.title).toBe('Prévia do Claude na página: button.pay')
    })
  })
})

describe('panel: Mandar pro Claude, scanner e conexão', () => {
  test('MODO-02 modo Markdown (padrão): sem botão de envio, sem indicador e sem selo do scanner; rodapé como antes', () => {
    const a = store.add(draft())
    panel.setBridge({ state: 'connected' })
    expect($('.pxa-item-send')).toBeNull()
    expect($('footer .pxa-send-open')).toBeNull()
    expect([...$$('footer button')].map((b) => b.textContent)).toEqual(['Limpar tudo', 'Copiar markdown'])
    expect($<HTMLButtonElement>('header .pxa-conx')!.hidden).toBe(true)
    panel.setClaudeMode(true)
    expect($(`li[data-id="${a.id}"] .pxa-item-send`)).not.toBeNull()
    expect($('footer .pxa-send-open')).not.toBeNull()
    expect($<HTMLButtonElement>('header .pxa-conx')!.hidden).toBe(false)
    panel.setClaudeMode(false)
    expect($('.pxa-item-send')).toBeNull()
    expect($<HTMLButtonElement>('header .pxa-conx')!.hidden).toBe(true)
  })

  test('COPI-01 no Copiar cada item tem o botão de copiar só ele (ícone de prancheta); no Claude MCP some', () => {
    const a = store.add(draft())
    const copy = () => $<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-copy`)
    expect(copy()!.getAttribute('aria-label')).toBe(`Copiar a anotação ${a.number}`)
    expect(copy()!.title).toBe('Copiar o markdown desta anotação')
    expect(copy()!.querySelector('svg')!.outerHTML).toBe(pixelIcon(CLIPBOARD).outerHTML)
    copy()!.click()
    expect(actions.onCopyMarkdown).toHaveBeenCalledWith([a.id])
    panel.setClaudeMode(true)
    expect(copy()).toBeNull()
  })

  test('GERA-02 ícone de envio do item é a seta (➤); o Enviar pro Claude do rodapé é só texto', () => {
    panel.setClaudeMode(true)
    store.add(draft())
    expect($('.pxa-item-send')!.querySelector('svg')!.outerHTML).toBe(pixelIcon(SEND).outerHTML)
    expect($('footer .pxa-send-open')!.querySelector('svg')).toBeNull()
  })

  test('AJUS-05 Resolvida no Claude MCP: check em círculo rosa (só indicação) e, do lado, o balão de pedir ajuste', () => {
    panel.setClaudeMode(true)
    const a = store.add(draft())
    expect($('.pxa-item-redo')).toBeNull()
    store.resolve(a.id, 'feito')
    expect($('.pxa-item-send')).toBeNull()
    const done = $('li .pxa-item-done')!
    expect(done.tagName).toBe('SPAN') // não é botão
    expect(done.getAttribute('aria-label')).toBe('Anotação 1 resolvida')
    expect(done.querySelector('circle')).not.toBeNull()
    expect(STYLES).toMatch(/\.pxa-item-done \{[^}]*color: var\(--pxa-primary\)/)
    const redo = $<HTMLButtonElement>('button[aria-label="Pedir um ajuste na anotação 1"]')!
    expect(redo.querySelector('svg')!.outerHTML).toBe(pixelIcon(COMMENT_PLUS).outerHTML)
    expect(redo.title).toBe('Não gostou? Pedir um ajuste ao Claude')
    redo.click()
    expect(actions.onResend).toHaveBeenCalledWith(a.id)
    expect(actions.onSend).not.toHaveBeenCalled()
  })

  test('ENVI-06 mandada: loading desabilitado no lugar da seta até voltar; o rodapé não manda de novo', () => {
    const ids = new Set<string>()
    let changed = () => {}
    panel = createPanel(ui, store, { ...actions, sending: { has: (id) => ids.has(id), onChange: (fn) => { changed = fn } } })
    panel.show()
    panel.setClaudeMode(true)
    const a = store.add(draft())
    const b = store.add(draft())
    ids.add(a.id)
    changed()
    const busy = $<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-send`)!
    expect(busy.disabled).toBe(true)
    expect(busy.querySelector('.pxa-dots')).not.toBeNull()
    expect(busy.getAttribute('aria-busy')).toBe('true')
    expect($(`li[data-id="${b.id}"] .pxa-item-send svg`)).not.toBeNull()
    $<HTMLButtonElement>('footer .pxa-send-open')!.click()
    expect(actions.onSend).toHaveBeenCalledWith([b.id])
    ids.delete(a.id)
    changed()
    expect($<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-send`)!.disabled).toBe(false)
  })

  test('GERA-01 "Gerar variantes" no ⋮ (só no Claude MCP); o brilho rosa só aparece na linha quando ligado e clicar nele desliga', () => {
    const a = store.add(draft())
    expect(itemMenu(1, 'Gerar variantes')).toBeUndefined() // Copiar: sem o item
    $<HTMLButtonElement>('button[aria-label="Ações da anotação 1"]')!.click()
    panel.setClaudeMode(true)
    expect($('.pxa-item-gen')).toBeNull() // desligado: nada na linha
    const item = itemMenu(1, 'Gerar variantes')
    expect(item.getAttribute('role')).toBe('menuitemcheckbox')
    expect(item.getAttribute('aria-checked')).toBe('false')
    item.click()
    expect(actions.onToggleVariants).toHaveBeenCalledWith(a.id)

    store.update(a.id, { variantCount: 4 })
    const sparkle = $<HTMLButtonElement>('li .pxa-item-gen')!
    expect(sparkle.querySelector('svg')!.outerHTML).toBe(pixelIcon(SPARKLE).outerHTML)
    expect(sparkle.getAttribute('aria-label')).toBe('Desligar Gerar variantes da anotação 1')
    expect(itemMenu(1, 'Gerar variantes').getAttribute('aria-checked')).toBe('true')
    sparkle.click()
    expect(actions.onToggleVariants).toHaveBeenCalledTimes(2)
    // a ordem na linha: brilho, avião, ⋮
    expect([...$$('li.pxa-item > button')].map((b) => b.className)).toEqual(['pxa-item-main', 'pxa-icon pxa-item-gen', 'pxa-icon pxa-item-send', 'pxa-icon pxa-item-menu'])
  })

  test('ENVI-02 cada item tem o botão pixel Mandar pro Claude; clicar manda o id da anotação', () => {
    panel.setClaudeMode(true)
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

  test('ENVI-02/MODO-03 rodapé do Claude MCP: só Limpar tudo e Enviar pro Claude (principal, só texto, sem Copiar markdown); manda só as não Resolvidas', () => {
    panel.setClaudeMode(true)
    const open = () => $<HTMLButtonElement>('footer .pxa-send-open')!
    expect([...$$('footer button')].map((b) => b.textContent)).toEqual(['Limpar tudo', 'Enviar pro Claude'])
    expect(open().classList.contains('pxa-primary')).toBe(true)
    expect(open().querySelector('svg')).toBeNull()
    expect(open().title).toBe('Enviar as anotações abertas pro Claude')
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
    panel.setClaudeMode(true)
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

  test('MODO-04 modo Markdown esconde o selo do scanner no item; voltar mostra o que ainda vale', () => {
    const { scans, notify } = withScanner()
    const a = store.add(draft())
    scans.set(a.id, { waiting: true, label: 'Claude perguntou: qual?' })
    notify()
    panel.setClaudeMode(false)
    expect($('.pxa-item-working')).toBeNull()
    panel.setClaudeMode(true)
    expect($(`li[data-id="${a.id}"] .pxa-item-working`)!.textContent).toContain('Claude perguntou: qual?')
  })

  test('MODO-07 indicador é o mascote do Claude: ponto verde conectado, amarelo conectando, vermelho sem conexão', () => {
    panel.setClaudeMode(true)
    const conx = () => $<HTMLButtonElement>('header .pxa-conx')!
    const dot = () => conx().querySelector<HTMLElement>('.pxa-conx-dot')!
    panel.setBridge({ state: 'connected' })
    expect(conx().querySelector('svg')!.outerHTML).toBe(pixelIcon(CLAUDE_MASCOT, 1, CLAUDE_PALETTE).outerHTML)
    expect(dot().dataset.tone).toBe('ok')
    panel.setBridge({ state: 'connecting' })
    expect(dot().dataset.tone).toBe('wait')
    for (const s of [{ state: 'unpaired' }, { state: 'disconnected', retryInMs: 2000, reason: 'server-gone' }, { state: 'disconnected', reason: 'replaced' }, { state: 'disconnected', reason: 'version' }] as const) {
      panel.setBridge(s)
      expect(conx().hidden).toBe(false)
      expect(dot().dataset.tone).toBe('off')
    }
    expect(STYLES).toMatch(/--pxa-conx-ok: #3fbf5f/)
    expect(STYLES).toMatch(/--pxa-conx-off: #e5484d/)
    expect(STYLES).toMatch(/\.pxa-conx-dot\[data-tone="ok"\] \{[^}]*var\(--pxa-conx-ok\)/)
    expect(STYLES).toMatch(/\.pxa-conx-dot\[data-tone="wait"\] \{[^}]*var\(--pxa-wait\)/)
    expect(STYLES).toMatch(/\.pxa-conx-dot\[data-tone="off"\] \{[^}]*var\(--pxa-conx-off\)/)
  })

  test('CONX-01 indicador da conexão no cabeçalho: rótulos por estado, aparece também sem pareamento', () => {
    panel.setClaudeMode(true)
    const conx = () => $<HTMLButtonElement>('header .pxa-conx')!
    expect(conx().hidden).toBe(false) // status desconhecido = não pareado: mascote com ponto vermelho
    expect(conx().getAttribute('aria-label')).toBe('Ponte não pareada — veja Configurações')
    panel.setBridge({ state: 'connected' })
    expect(conx().getAttribute('aria-label')).toBe('Conectado ao Claude')
    expect(conx().title).toBe('Conectado ao Claude')
    expect(conx().querySelector('svg')).not.toBeNull()
    expect(conx().textContent).toBe('') // só o ícone: cabe em 390px
    panel.setBridge({ state: 'connecting' })
    expect(conx().getAttribute('aria-label')).toBe('Conectando ao Claude…')
    panel.setBridge({ state: 'disconnected', retryInMs: 2000, reason: 'server-gone' })
    expect(conx().getAttribute('aria-label')).toBe('Sem conexão com o Claude — tentando de novo')
    for (const s of [{ state: 'disconnected', reason: 'replaced' }, { state: 'disconnected', reason: 'version' }] as const) {
      panel.setBridge(s)
      expect(conx().getAttribute('aria-label')).toBe('Ponte desconectada — veja Configurações')
    }
    conx().click()
    expect(actions.onOptions).toHaveBeenCalledTimes(1)
    panel.setClaudeMode(false)
    expect(conx().hidden).toBe(true)
  })
})

test('IDIO-04 painel em inglês: menu de ações e rótulos', () => {
  ui.host.remove()
  setLocale('en')
  try {
    ui = createHost()
    panel = createPanel(ui, store, actions)
    panel.show()
    $<HTMLButtonElement>('header button[aria-label="Actions"]')!.click()
    const items = $$('.pxa-menu .pxa-menu-item').map((b) => b.textContent)
    expect(items).toEqual(expect.arrayContaining(['Present', 'Export .zip', 'Settings', 'Changelog']))
    expect($('button[aria-label="Ações"]')).toBeNull()
  } finally {
    setLocale('pt')
  }
})
