import type { UiHost } from './host'
import { el } from './dom'
import { CATEGORY_PIXEL_ICON, CHEVRON_DOWN, CHEVRON_UP, circleCheck, CLAUDE_MASCOT, CLAUDE_PALETTE, CLIPBOARD, MENU, pixelIcon, COMMENT_PLUS, RESOLVED_CHECK, SEND, SPARKLE } from './icons'
import type { AnnotationStore } from '@/lib/store'
import { hostOf, plural, variantLetter } from '@/lib/format'
import { locate } from '@/lib/resolve'
import { formatDateTime, outcomeText, roundSummary } from '@/lib/markdown'
import { isSent, pendingFollowUp, wantsVariants, wentToClaude, type VariantRound } from '@/lib/types'
import type { KeptPreview, PreviewSheet } from '../preview-sheet'
import type { ScanState } from './scanner'
import type { BridgeStatus } from '@/lib/messages'

export interface PanelActions {
  onFocus(id: string): void
  onEdit(id: string): void
  onDelete(id: string): void
  onExportZip(): void
  /** Sem `ids`: todas (rodapé); com `ids`: só elas (COPI-01, botão do item no Copiar). */
  onCopyMarkdown(ids?: string[]): void
  onClearAll(): void
  onPresent(): void // APRE-01
  onImport(file: File): void // IMPO-02
  onDraw(id: string): void // DESE-01
  onChangelog(): void // NOVI-01
  onReopen(id: string): void // RESO-03
  onOptions(): void // CONF-01 / JANE-01
  /** Prévia mantida na aba (PREV-05): o Painel lê a cada redesenho e redesenha quando ela muda. */
  preview?: Pick<PreviewSheet, 'kept' | 'onChange'>
  /** Mandar pro Claude (ENVI-02): um item ou as abertas do rodapé. */
  onSend(ids: string[]): void
  /** Scanner "Claude trabalhando" (SCAN-01/04): o Painel lê a cada redesenho e redesenha quando muda. */
  working?: { state(id: string): ScanState | undefined; onChange(fn: () => void): unknown }
  /** × do selo de trabalho no item (SCAN-02). */
  onStopWorking?(id: string): void
  /** AJUS-04/05: botão de ajuste ao lado do check da Resolvida: mandar de novo com um comentário por cima. */
  onResend?(id: string): void
  /** ENVI-06: mandadas que ainda não voltaram: três pontos pulando, desabilitado, no lugar da seta. */
  sending?: { has(id: string): boolean; onChange(fn: () => void): unknown }
  /** Gerar variantes (GERA-01): liga/desliga o pedido de variantes da anotação. */
  onToggleVariants?(id: string): void
}

/** CONX-01/MODO-07: rótulo e ponto do indicador: verde conectado, amarelo conectando, vermelho sem conexão (inclusive sem pareamento). */
function conxOf(s: BridgeStatus): { dot: 'ok' | 'wait' | 'off'; label: string } {
  if (s.state === 'connected') return { dot: 'ok', label: 'Conectado ao Claude' }
  if (s.state === 'connecting') return { dot: 'wait', label: 'Conectando ao Claude…' }
  if (s.state === 'unpaired') return { dot: 'off', label: 'Ponte não pareada — veja Configurações' }
  if ('retryInMs' in s) return { dot: 'off', label: 'Sem conexão com o Claude — tentando de novo' }
  return { dot: 'off', label: 'Ponte desconectada — veja Configurações' }
}

/** Ferramenta liga/desliga que outra feature põe no menu de ações (Raio-X: Detector e Lupa). */
export interface MenuTool {
  label: string
  title: string
  isOn(): boolean
  toggle(): void
}

const NOTE_PREVIEW = 60
/** ENVI-02/MODO-03: no Claude MCP o rodapé troca Copiar markdown por Enviar pro Claude. */
const SEND_OPEN = 'Enviar as anotações abertas pro Claude'

/** Painel estilo quest log (PAIN-01..05, EXPO-05). */
/** `tools`: ferramentas liga/desliga no topo do menu de ações, separadas das ações por uma linha. */
export function createPanel(ui: UiHost, store: AnnotationStore, actions: PanelActions, tools: readonly MenuTool[] = []) {
  const title = el('span', { className: 'pxa-title' })
  const collapse = el('button', {
    type: 'button',
    className: 'pxa-icon pxa-head-btn',
    onclick: () => {
      manual = true
      setCollapsed(!collapsed)
    },
  })
  // Menu de ações no cabeçalho (Raio-X, Apresentar, Importar, Exportar): continua à mão com o painel recolhido.
  const menuBtn = kebab('pxa-icon pxa-head-btn pxa-menu-btn', 'Ações', () => panelMenu())
  // Um dropdown só, aberto pelo ⋮ do cabeçalho ou pelo ⋮ de uma anotação.
  const menu = el('div', { className: 'pxa-menu', hidden: true })
  menu.setAttribute('role', 'menu')
  menu.addEventListener('keydown', onMenuKey)
  // Clique em qualquer parte da UI do PxA que não seja o menu aberto nem o ⋮ que o abriu fecha o menu.
  // No Shadow root (não em window): clique na página já é tratado pelo onPick (fecha e engole o clique),
  // então escutar aqui cobre só o vão — clicar no resto do painel — sem reabrir/anotar por engano.
  ui.root.addEventListener('pointerdown', (ev) => {
    if (!open) return
    const path = ev.composedPath()
    if (path.includes(menu) || path.includes(open.button)) return
    closeMenu()
  }, true)
  const list = el('ol')
  const footer = el('footer')
  // Ponto de inserção no cabeçalho para outras features (mascote): o painel não conhece o conteúdo.
  const headStart = el('span', { className: 'pxa-head-slot' })
  // CONX-01: só o ícone (o cabeçalho é estreito em 390px); clicar abre as Configurações.
  const conx = el('button', { type: 'button', className: 'pxa-conx', hidden: true, onclick: () => actions.onOptions() })
  let conxDrawn = ''
  let bridge: BridgeStatus = { state: 'unpaired' }
  /** MODO-02/03: botões de envio, indicador e selo do scanner só nos modos do Claude. */
  let claudeMode = false
  const header = el('header', {}, headStart, title, conx, menuBtn, collapse)
  // Faixa do cabeçalho com a Prévia mantida por seletor (PREV-05); vazia some.
  const previewSlot = el('div', { className: 'pxa-preview-slot' })
  const panel = el('aside', { className: 'pxa-panel' }, header, previewSlot, menu, list, footer)
  panel.setAttribute('aria-label', 'Anotações do PxA')
  panel.style.display = 'none'
  ui.layer.append(panel)
  let visible = false
  let confirming = false
  let collapsed = false
  let manual = false // o dev recolheu/expandiu à mão: a largura da tela deixa de decidir
  /** Dropdown aberto: o ⋮ que o abriu e quem desenha os itens (redesenhado quando o store muda). */
  let open: { button: HTMLButtonElement; items: () => Node[] } | null = null
  let news = false // NOVI-09: versão nova ainda não vista no Changelog
  const thumbUrls = new Map<Blob, string>() // miniatura por print composto; liberada quando o Desenho sai

  // Importar .zip (IMPO-02): o input fica escondido; o item do menu abre o seletor.
  const fileInput = el('input', { type: 'file', accept: '.zip,application/zip', hidden: true })
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (file) actions.onImport(file)
  })
  panel.append(fileInput)

  // Recolhido = só a barra com o contador, no rodapé da tela. Continua visível (PAIN-01) sem cobrir a página.
  function setCollapsed(value: boolean) {
    closeMenu()
    collapsed = value
    panel.classList.toggle('pxa-collapsed', value)
    collapse.replaceChildren(pixelIcon(value ? CHEVRON_UP : CHEVRON_DOWN))
    collapse.setAttribute('aria-label', value ? 'Expandir painel' : 'Recolher painel')
    collapse.setAttribute('aria-expanded', String(!value))
  }
  setCollapsed(false)

  /** Botão ⋮ que abre/fecha o dropdown com os itens de `items`. */
  function kebab(className: string, label: string, items: () => Node[]) {
    const b: HTMLButtonElement = el('button', { type: 'button', className, title: label, onclick: () => (open?.button === b ? closeMenu(true) : openMenu(b, items)) }, pixelIcon(MENU))
    b.setAttribute('aria-label', label)
    b.setAttribute('aria-haspopup', 'menu')
    b.setAttribute('aria-expanded', 'false')
    return b
  }

  function menuItem(label: string, title: string, run: () => void, disabled = false, danger = false) {
    const b = el('button', { type: 'button', className: danger ? 'pxa-menu-item pxa-danger' : 'pxa-menu-item', textContent: label, title, disabled, onclick: () => { closeMenu(true); run() } })
    b.setAttribute('role', 'menuitem')
    return b
  }

  const sep = () => el('hr', { className: 'pxa-menu-sep' })

  function toolItem(tool: MenuTool) {
    const on = tool.isOn()
    // Ligada: check em círculo à direita, o mesmo do "tudo certo" do Detector.
    const b = el('button', { type: 'button', className: 'pxa-menu-item', title: tool.title, onclick: () => { closeMenu(true); tool.toggle() } }, tool.label, ...(on ? [circleCheck()] : []))
    b.setAttribute('role', 'menuitemcheckbox')
    b.setAttribute('aria-checked', String(on))
    return b
  }

  /** Changelog (NOVI-01) com o ponto de novidade à direita, no lugar do check das ferramentas. */
  function changelogItem() {
    const b = menuItem('Changelog', 'O que mudou em cada versão do PxA', () => actions.onChangelog())
    if (news) b.append(el('span', { className: 'pxa-news-dot', title: 'Versão nova' }))
    return b
  }

  /** Menu do cabeçalho: ferramentas Raio-X, Apresentar, Importar, Exportar, Changelog e, por último, Configurações. */
  function panelMenu(): Node[] {
    const empty = store.list().length === 0
    return [
      ...(tools.length ? [...tools.map(toolItem), sep()] : []),
      menuItem('Apresentar', 'Passar pelas anotações uma a uma (← →, Esc sai)', () => actions.onPresent(), empty),
      menuItem('Importar .zip', 'Abrir o .zip exportado por outro PxA', () => fileInput.click()),
      menuItem('Exportar .zip', 'Baixar feedback.md, pxa.json e os prints', () => actions.onExportZip(), empty),
      sep(),
      changelogItem(),
      menuItem('Configurações', 'Abrir as configurações do PxA', () => actions.onOptions()),
    ]
  }

  /** Menu de uma anotação: editar, desenhar no print (só com print, DESE-05), reabrir (só Resolvida e fora do Claude MCP, RESO-03/AJUS-06) e excluir. */
  function itemMenu(a: Item): Node[] {
    return [
      ...(claudeMode && actions.onToggleVariants ? [variantsItem(a)] : []),
      // AJUS-07: no Claude MCP, o que já foi pro Claude não se edita: o Editar some.
      ...(claudeMode && isSent(a) ? [] : [menuItem('Editar', `Editar a nota da anotação ${a.number}`, () => actions.onEdit(a.id))]),
      ...(a.shot ? [menuItem('Desenhar no print', `Desenhar no print da anotação ${a.number}`, () => actions.onDraw(a.id))] : []),
      sep(),
      // AJUS-06: no Claude MCP o balão de ajuste substitui o Reabrir.
      ...(a.resolution && !claudeMode ? [menuItem('Reabrir', `Reabrir a anotação ${a.number}`, () => actions.onReopen(a.id))] : []),
      menuItem('Excluir', `Excluir a anotação ${a.number}`, () => actions.onDelete(a.id), false, true),
    ]
  }

  /** GERA-01: "Gerar variantes" com o check à direita quando ligado, como as ferramentas do Raio-X. */
  function variantsItem(a: Item) {
    return toolItem({
      label: 'Gerar variantes',
      title: `O Claude propõe variantes para a anotação ${a.number} antes de mexer no código`,
      isOn: () => wantsVariants(a),
      toggle: () => actions.onToggleVariants?.(a.id),
    })
  }

  function renderMenu() {
    if (!open) return
    const focused = menu.querySelector<HTMLButtonElement>('.pxa-menu-item:focus')?.textContent
    menu.replaceChildren(...open.items())
    // Redesenho com o menu aberto (anotação nova, ferramenta mudou): o foco fica no mesmo item.
    if (focused) menuItems().find((b) => b.textContent === focused)?.focus()
  }

  const menuItems = () => Array.from(menu.querySelectorAll<HTMLButtonElement>('.pxa-menu-item:not(:disabled)'))

  /** Abre embaixo do ⋮, alinhado à direita dele; sem espaço embaixo, abre para cima. */
  function place(button: HTMLButtonElement) {
    menu.style.top = menu.style.right = ''
    if (button === menuBtn) return // cabeçalho: posição do CSS (para cima quando recolhido)
    const p = panel.getBoundingClientRect()
    const b = button.getBoundingClientRect()
    menu.style.right = `${p.right - b.right}px`
    const fitsBelow = b.bottom + 4 + menu.offsetHeight <= p.bottom
    menu.style.top = `${fitsBelow ? b.bottom - p.top + 4 : Math.max(4, b.top - p.top - 4 - menu.offsetHeight)}px`
  }

  function openMenu(button: HTMLButtonElement, items: () => Node[]) {
    closeMenu()
    open = { button, items }
    menu.setAttribute('aria-label', button.getAttribute('aria-label') ?? 'Ações')
    renderMenu()
    menu.hidden = false
    place(button)
    button.setAttribute('aria-expanded', 'true')
    menuItems()[0]?.focus()
  }

  /** Fecha o menu; devolve se estava aberto. `refocus` devolve o foco ao ⋮ que o abriu (teclado). */
  function closeMenu(refocus = false): boolean {
    if (!open) return false
    const { button } = open
    open = null
    menu.hidden = true
    button.setAttribute('aria-expanded', 'false')
    if (refocus && button.isConnected) button.focus()
    return true
  }

  function onMenuKey(ev: KeyboardEvent) {
    const items = menuItems()
    const i = items.indexOf(ev.composedPath()[0] as HTMLButtonElement)
    const go = (n: number) => items[(n + items.length) % items.length]?.focus()
    if (ev.key === 'ArrowDown') go(i + 1)
    else if (ev.key === 'ArrowUp') go(i - 1)
    else if (ev.key === 'Home') go(0)
    else if (ev.key === 'End') go(items.length - 1)
    else if (ev.key === 'Escape') closeMenu(true)
    else if (ev.key === 'Tab') return void closeMenu()
    else return
    ev.preventDefault()
    ev.stopPropagation() // Esc do menu não chega aos atalhos da página nem do PxA
  }

  function renderFooter(count: number) {
    if (confirming) {
      footer.replaceChildren(
        el('span', { className: 'pxa-confirm', textContent: `Apagar ${count} ${count === 1 ? 'anotação' : 'anotações'}?` }),
        el('button', { type: 'button', textContent: 'Sim', onclick: () => { confirming = false; actions.onClearAll(); render() } }),
        el('button', { type: 'button', textContent: 'Não', onclick: () => { confirming = false; render() } }),
      )
      return
    }
    const empty = count === 0
    const open = store.list().filter((a) => !a.resolution && !actions.sending?.has(a.id)).map((a) => a.id) // ENVI-06: as já mandadas não vão de novo
    const primary = claudeMode
      ? el('button', { type: 'button', className: 'pxa-primary pxa-send-open', title: SEND_OPEN, disabled: open.length === 0, onclick: () => actions.onSend(open) }, 'Enviar pro Claude')
      : el('button', { type: 'button', className: 'pxa-primary', textContent: 'Copiar markdown', disabled: empty, onclick: () => actions.onCopyMarkdown() })
    footer.replaceChildren(
      el('button', { type: 'button', textContent: 'Limpar tudo', disabled: empty, onclick: () => { confirming = true; render() } }),
      primary,
    )
  }

  type Item = ReturnType<AnnotationStore['list']>[number]

  function item(a: Item, kept: KeptPreview | null) {
    const note = a.note.length > NOTE_PREVIEW ? `${a.note.slice(0, NOTE_PREVIEW)}…` : a.note
    const main = el(
      'button',
      { type: 'button', className: 'pxa-item-main', title: 'Ir até o elemento', onclick: () => actions.onFocus(a.id) },
      el(
        'span',
        { className: 'pxa-item-meta' },
        `#${a.number} `,
        el('span', { className: 'pxa-cat', title: a.viewport.category }, pixelIcon(CATEGORY_PIXEL_ICON[a.viewport.category])),
        ` ${a.viewport.width}px`,
        ...extras(a),
      ),
      el('span', { className: 'pxa-item-path', textContent: a.path }),
      el('span', { className: 'pxa-item-note', textContent: note }),
      // AJUS-02: o último ajuste pedido depois de Resolvida (texto, nunca HTML).
      ...(a.followUps?.length ? [el('span', { className: 'pxa-item-followup' }, el('b', { textContent: 'Ajuste: ' }), a.followUps.at(-1)!.note)] : []),
      // RESO-02: resumo do Claude como texto (nunca HTML).
      ...(a.resolution
        ? [el('span', { className: 'pxa-item-resolution' }, pixelIcon(RESOLVED_CHECK), el('span', { textContent: a.resolution.summary }))]
        : []),
      ...thumb(a),
    )
    // Editar, Desenhar e Excluir num ⋮ por anotação (pedido do dev: ícones soltos poluíam a linha).
    const actionsBtn = kebab('pxa-icon pxa-item-menu', `Ações da anotação ${a.number}`, () => itemMenu(a))
    // AJUS-05/09: balão em toda anotação que já foi pro Claude, à direita da seta (colado no ⋮). Com ajuste ainda não mandado, edita esse ajuste;
    // com tudo mandado, põe uma nota nova por cima.
    const redo = () => {
      if (!actions.onResend || !wentToClaude(a)) return []
      const pending = !!pendingFollowUp(a)
      const r = el('button', {
        type: 'button',
        className: 'pxa-icon pxa-item-redo',
        title: pending ? 'Editar o ajuste que ainda não foi pro Claude' : 'Não gostou? Pedir um ajuste ao Claude',
        onclick: () => actions.onResend?.(a.id),
      }, pixelIcon(COMMENT_PLUS))
      r.setAttribute('aria-label', pending ? `Editar o ajuste da anotação ${a.number}` : `Pedir um ajuste na anotação ${a.number}`)
      return [r]
    }
    const send = () => {
      // AJUS-04/05: Resolvida mostra o check rosa (só indicação) e, do lado, o balão.
      if (a.resolution && actions.onResend) {
        const done = el('span', { className: 'pxa-item-done', title: 'Resolvida pelo Claude' }, circleCheck())
        done.setAttribute('role', 'img')
        done.setAttribute('aria-label', `Anotação ${a.number} resolvida`)
        return [done, ...redo()]
      }
      // ENVI-06: mandada e ainda com o Claude: três pontos pulando, desabilitado (sem clique duplo).
      if (actions.sending?.has(a.id)) {
        const w = el('button', { type: 'button', className: 'pxa-icon pxa-item-send', title: 'Com o Claude…', disabled: true }, el('span', { className: 'pxa-dots' }, el('span'), el('span'), el('span')))
        w.setAttribute('aria-label', `Anotação ${a.number} com o Claude`)
        w.setAttribute('aria-busy', 'true')
        return [w, ...redo()]
      }
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-send', title: 'Mandar pro Claude', onclick: () => actions.onSend([a.id]) }, pixelIcon(SEND))
      b.setAttribute('aria-label', `Mandar a anotação ${a.number} pro Claude`)
      return [b, ...redo()]
    }
    // GERA-01: o brilho só aparece com "Gerar variantes" ligado; clicar desliga.
    const sparkle = () => {
      if (!actions.onToggleVariants || !wantsVariants(a)) return []
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-gen', title: 'Gera variantes — clique para desligar', onclick: () => actions.onToggleVariants?.(a.id) }, pixelIcon(SPARKLE))
      b.setAttribute('aria-label', `Desligar Gerar variantes da anotação ${a.number}`)
      return [b]
    }
    const copy = () => {
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-copy', title: 'Copiar o markdown desta anotação', onclick: () => actions.onCopyMarkdown([a.id]) }, pixelIcon(CLIPBOARD))
      b.setAttribute('aria-label', `Copiar a anotação ${a.number}`)
      return b
    }
    const below = [
      ...workingRow(a),
      ...(kept?.annotationId === a.id ? [previewRow(kept.label, 'pxa-item-preview')] : []),
      ...(a.variantRounds?.length ? [variantsBlock(a.variantRounds)] : []),
    ]
    const li = el('li', { className: a.resolution ? 'pxa-item pxa-item--resolved' : 'pxa-item' }, main, ...(claudeMode ? [...sparkle(), ...send()] : [copy()]), actionsBtn, ...below)
    li.dataset.id = a.id
    return li
  }

  /** Selo do scanner (SCAN-01) ou "Claude perguntou: …" (SCAN-04), com × para apagar (SCAN-02/06). */
  function workingRow(a: Item) {
    const scan = claudeMode ? actions.working?.state(a.id) : undefined
    if (!scan) return []
    const stop = el('button', { type: 'button', textContent: '×', title: 'Esconder o scanner', onclick: () => actions.onStopWorking?.(a.id) })
    stop.setAttribute('aria-label', `Esconder o scanner da anotação ${a.number}`)
    const badge = el('span', { textContent: scan.label, title: scan.label }) // texto, nunca HTML; o title leva o texto inteiro
    return [el('div', { className: scan.waiting ? 'pxa-item-working pxa-item-working--waiting' : 'pxa-item-working' }, badge, stop)]
  }

  /** Só o selo **Prévia** (PREV-05/06); `what` (rótulo ou seletor) fica no title. Sai sozinho quando o Claude resolve. */
  function previewRow(what: string, className: string) {
    return el('div', { className }, el('span', { className: 'pxa-preview-badge', textContent: 'Prévia', title: `Prévia do Claude na página: ${what}` }))
  }

  /** Resumo das rodadas de variantes + detalhe ao expandir (HIST-02). Tudo como texto (SEGC-04). */
  function variantsBlock(rounds: readonly VariantRound[]) {
    const line = `Variantes: ${plural(rounds.length, 'rodada', 'rodadas')} · última: ${roundSummary(rounds.at(-1)!)}`
    // O detalhe só é montado na primeira vez que o dev abre o <details>: o Painel redesenha a cada mudança do store.
    const details = el('details', {}, el('summary', { textContent: 'Ver rodadas' }))
    details.addEventListener('toggle', () => {
      if (details.open && details.childElementCount === 1) details.append(roundList(rounds))
    })
    return el('div', { className: 'pxa-item-variants' }, el('span', { className: 'pxa-item-variants-line', textContent: line }), details)
  }

  function roundList(rounds: readonly VariantRound[]) {
    const items = rounds.map((r, n) => {
      const chosen = r.outcome.kind === 'escolhida' ? r.outcome.index : -1
      return el(
        'li',
        { className: 'pxa-round' },
        el('span', { className: 'pxa-round-head', textContent: `Rodada ${n + 1} · ${formatDateTime(new Date(r.at))} · ${outcomeText(r.outcome)}` }),
        el('ul', {}, ...r.variants.map((v, i) =>
          el('li', { className: i === chosen ? 'pxa-round-chosen' : '', textContent: `${variantLetter(i)} — ${v.label}${i === chosen ? ' (escolhida)' : ''}: ${v.why}` }),
        )),
      )
    })
    return el('ol', {}, ...items)
  }

  /** Selo de erros (ERRO-04), origem importada (IMPO-03) e elemento ausente (IMPO-05). */
  function extras(a: Item): Array<Node | string> {
    const out: Array<Node | string> = []
    if (a.errors?.length) out.push(' ', el('span', { className: 'pxa-err', textContent: `⚠ ${a.errors.length}`, title: `${plural(a.errors.length, 'erro', 'erros')} no console` }))
    if (a.importedFrom) out.push(' ', el('span', { className: 'pxa-imported', textContent: `#${a.importedFrom.number} de ${hostOf(a.importedFrom.origin)}` }))
    if (a.importedFrom && locate(store, a.id) === 'missing') out.push(' ', el('span', { className: 'pxa-missing', textContent: 'elemento não encontrado' }))
    return out
  }

  /** Miniatura do print composto quando há Desenho (DESE-04). A URL é reaproveitada entre renders. */
  function thumb(a: Item): Node[] {
    if (!a.drawing) return []
    const blob = a.drawing.composite
    let url = thumbUrls.get(blob)
    if (!url) thumbUrls.set(blob, (url = URL.createObjectURL(blob)))
    return [el('img', { className: 'pxa-thumb', src: url, alt: `Print com desenho da anotação ${a.number}` })]
  }

  function releaseThumbs(items: readonly Item[]) {
    const live = new Set(items.map((a) => a.drawing?.composite))
    for (const [blob, url] of thumbUrls) {
      if (live.has(blob)) continue
      URL.revokeObjectURL(url)
      thumbUrls.delete(blob)
    }
  }

  function render() {
    const items = store.list()
    releaseThumbs(items)
    if (!visible) return // oculto: show() renderiza ao voltar
    title.textContent = `PxA · Anotações (${items.length})`
    if (items.length === 0) confirming = false
    const kept = actions.preview?.kept() ?? null
    list.replaceChildren(
      ...(items.length === 0
        ? [el('p', { className: 'pxa-empty', textContent: 'Clique em um elemento da página para anotar. Clique no ícone do PxA para sair.' })]
        : items.map((a) => item(a, kept))),
    )
    renderFooter(items.length)
    previewSlot.replaceChildren(...(kept && kept.annotationId === undefined ? [previewRow(kept.selector ?? '', 'pxa-preview-bar')] : []))
    // Lista redesenhada com o menu de uma anotação aberto: o ⋮ dele saiu da página, então fecha.
    if (open && !open.button.isConnected) closeMenu()
    else renderMenu()
  }

  store.subscribe(render)
  actions.sending?.onChange(render) // ENVI-06
  function drawConx() {
    const c = claudeMode ? conxOf(bridge) : null
    const key = c ? `${c.dot}|${c.label}` : ''
    if (key === conxDrawn) return
    conxDrawn = key
    conx.hidden = c === null
    if (!c) return conx.replaceChildren()
    conx.title = c.label
    conx.setAttribute('aria-label', c.label)
    const dot = el('span', { className: 'pxa-conx-dot' })
    dot.dataset.tone = c.dot
    conx.replaceChildren(pixelIcon(CLAUDE_MASCOT, 1, CLAUDE_PALETTE), dot)
  }

  actions.preview?.onChange(render)
  actions.working?.onChange(render)
  return {
    mount: { header, headStart },
    show() {
      visible = true
      manual = false
      panel.style.display = 'flex'
      render()
    },
    hide() {
      closeMenu()
      visible = false
      confirming = false
      panel.style.display = 'none'
    },
    /** Clique na página com o menu aberto só fecha o menu (devolve `true` se fechou). */
    closeMenu: () => closeMenu(),
    /** Redesenha o menu aberto quando uma ferramenta liga/desliga por fora (Esc da Lupa, × do relatório). */
    syncTools() {
      if (open?.button === menuBtn) renderMenu()
      menuBtn.classList.toggle('pxa-tool-on', tools.some((t) => t.isOn()))
    },
    /** Ponto de novidade no ⋮ e no item Changelog (NOVI-09/10). */
    setNews(value: boolean) {
      news = value
      menuBtn.classList.toggle('pxa-news', value)
      menuBtn.title = value ? 'Ações (há novidades)' : 'Ações'
      if (open?.button === menuBtn) renderMenu()
    },
    /** Indicador da Ponte no cabeçalho (CONX-01, MODO-07): mascote do Claude com o ponto do estado. */
    setBridge(status: BridgeStatus) {
      bridge = status
      drawConx()
    },
    /** MODO-02/03: liga ou desliga os controles do Claude (modo Claude MCP). */
    setClaudeMode(on: boolean) {
      if (on === claudeMode) return
      claudeMode = on
      drawConx()
      render()
    },
    /** Recolhe em tela mobile e expande fora dela, até o dev decidir à mão. */
    autoCollapse(mobile: boolean) {
      if (!manual && mobile !== collapsed) setCollapsed(mobile)
    },
  }
}
