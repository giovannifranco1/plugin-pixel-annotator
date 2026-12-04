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
import { defineMessages } from '@/lib/i18n'

const m = defineMessages({
  connected: 'Connected to Claude',
  connecting: 'Connecting to Claude…',
  unpaired: 'Bridge not paired — see Settings',
  retrying: 'No connection to Claude — retrying',
  disconnected: 'Bridge disconnected — see Settings',
  sendOpen: 'Send the open annotations to Claude',
  actions: 'Actions',
  actionsNews: 'Actions (new updates)',
  panelLabel: 'PxA annotations',
  expand: 'Expand panel',
  collapse: 'Collapse panel',
  changelog: 'Changelog',
  changelogTitle: 'What changed in each PxA version',
  newVersion: 'New version',
  present: 'Present',
  presentTitle: 'Step through the annotations one by one (← →, Esc exits)',
  import: 'Import .zip',
  importTitle: 'Open a .zip exported by another PxA',
  export: 'Export .zip',
  exportTitle: 'Download feedback.md, pxa.json and the screenshots',
  settings: 'Settings',
  settingsTitle: 'Open the PxA settings',
  edit: 'Edit',
  editTitle: (n: number) => `Edit the note of annotation ${n}`,
  draw: 'Draw on screenshot',
  drawTitle: (n: number) => `Draw on the screenshot of annotation ${n}`,
  reopen: 'Reopen',
  reopenTitle: (n: number) => `Reopen annotation ${n}`,
  delete: 'Delete',
  deleteTitle: (n: number) => `Delete annotation ${n}`,
  variants: 'Generate variants',
  variantsTitle: (n: number) => `Claude proposes variants for annotation ${n} before touching the code`,
  confirmClear: (n: number) => `Delete ${plural(n, 'annotation', 'annotations')}?`,
  yes: 'Yes',
  no: 'No',
  sendToClaude: 'Send to Claude',
  copyMarkdown: 'Copy markdown',
  clearAll: 'Clear all',
  goToElement: 'Go to element',
  followUp: 'Follow-up: ',
  itemActions: (n: number) => `Actions for annotation ${n}`,
  editFollowUpTitle: 'Edit the follow-up not yet sent to Claude',
  askFollowUpTitle: 'Not quite right? Ask Claude for a follow-up',
  editFollowUp: (n: number) => `Edit the follow-up for annotation ${n}`,
  askFollowUp: (n: number) => `Ask for a follow-up on annotation ${n}`,
  resolvedTitle: 'Resolved by Claude',
  resolved: (n: number) => `Annotation ${n} resolved`,
  withClaudeTitle: 'With Claude…',
  withClaude: (n: number) => `Annotation ${n} is with Claude`,
  sendTitle: 'Send to Claude',
  send: (n: number) => `Send annotation ${n} to Claude`,
  genOnTitle: 'Generating variants — click to turn off',
  genOff: (n: number) => `Turn off Generate variants for annotation ${n}`,
  copyTitle: "Copy this annotation's markdown",
  copy: (n: number) => `Copy annotation ${n}`,
  hideScannerTitle: 'Hide the scanner',
  hideScanner: (n: number) => `Hide the scanner for annotation ${n}`,
  preview: 'Preview',
  previewTitle: (what: string) => `Claude's preview on the page: ${what}`,
  variantsLine: (n: number, last: string) => `Variants: ${plural(n, 'round', 'rounds')} · last: ${last}`,
  showRounds: 'Show rounds',
  roundHead: (n: number, at: string, outcome: string) => `Round ${n} · ${at} · ${outcome}`,
  chosen: ' (chosen)',
  consoleErrors: (n: number) => `${plural(n, 'console error', 'console errors')}`,
  importedFrom: (n: number, host: string) => `#${n} from ${host}`,
  missing: 'element not found',
  thumbAlt: (n: number) => `Screenshot with drawing of annotation ${n}`,
  title: (n: number) => `PxA · Annotations (${n})`,
  empty: 'Click an element on the page to annotate it. Click the PxA icon to exit.',
}, {
  connected: 'Conectado ao Claude',
  connecting: 'Conectando ao Claude…',
  unpaired: 'Ponte não pareada — veja Configurações',
  retrying: 'Sem conexão com o Claude — tentando de novo',
  disconnected: 'Ponte desconectada — veja Configurações',
  sendOpen: 'Enviar as anotações abertas pro Claude',
  actions: 'Ações',
  actionsNews: 'Ações (há novidades)',
  panelLabel: 'Anotações do PxA',
  expand: 'Expandir painel',
  collapse: 'Recolher painel',
  changelog: 'Changelog',
  changelogTitle: 'O que mudou em cada versão do PxA',
  newVersion: 'Versão nova',
  present: 'Apresentar',
  presentTitle: 'Passar pelas anotações uma a uma (← →, Esc sai)',
  import: 'Importar .zip',
  importTitle: 'Abrir o .zip exportado por outro PxA',
  export: 'Exportar .zip',
  exportTitle: 'Baixar feedback.md, pxa.json e os prints',
  settings: 'Configurações',
  settingsTitle: 'Abrir as configurações do PxA',
  edit: 'Editar',
  editTitle: (n) => `Editar a nota da anotação ${n}`,
  draw: 'Desenhar no print',
  drawTitle: (n) => `Desenhar no print da anotação ${n}`,
  reopen: 'Reabrir',
  reopenTitle: (n) => `Reabrir a anotação ${n}`,
  delete: 'Excluir',
  deleteTitle: (n) => `Excluir a anotação ${n}`,
  variants: 'Gerar variantes',
  variantsTitle: (n) => `O Claude propõe variantes para a anotação ${n} antes de mexer no código`,
  confirmClear: (n) => `Apagar ${plural(n, 'anotação', 'anotações')}?`,
  yes: 'Sim',
  no: 'Não',
  sendToClaude: 'Enviar pro Claude',
  copyMarkdown: 'Copiar markdown',
  clearAll: 'Limpar tudo',
  goToElement: 'Ir até o elemento',
  followUp: 'Ajuste: ',
  itemActions: (n) => `Ações da anotação ${n}`,
  editFollowUpTitle: 'Editar o ajuste que ainda não foi pro Claude',
  askFollowUpTitle: 'Não gostou? Pedir um ajuste ao Claude',
  editFollowUp: (n) => `Editar o ajuste da anotação ${n}`,
  askFollowUp: (n) => `Pedir um ajuste na anotação ${n}`,
  resolvedTitle: 'Resolvida pelo Claude',
  resolved: (n) => `Anotação ${n} resolvida`,
  withClaudeTitle: 'Com o Claude…',
  withClaude: (n) => `Anotação ${n} com o Claude`,
  sendTitle: 'Mandar pro Claude',
  send: (n) => `Mandar a anotação ${n} pro Claude`,
  genOnTitle: 'Gera variantes — clique para desligar',
  genOff: (n) => `Desligar Gerar variantes da anotação ${n}`,
  copyTitle: 'Copiar o markdown desta anotação',
  copy: (n) => `Copiar a anotação ${n}`,
  hideScannerTitle: 'Esconder o scanner',
  hideScanner: (n) => `Esconder o scanner da anotação ${n}`,
  preview: 'Prévia',
  previewTitle: (what) => `Prévia do Claude na página: ${what}`,
  variantsLine: (n, last) => `Variantes: ${plural(n, 'rodada', 'rodadas')} · última: ${last}`,
  showRounds: 'Ver rodadas',
  roundHead: (n, at, outcome) => `Rodada ${n} · ${at} · ${outcome}`,
  chosen: ' (escolhida)',
  consoleErrors: (n) => `${plural(n, 'erro', 'erros')} no console`,
  importedFrom: (n, host) => `#${n} de ${host}`,
  missing: 'elemento não encontrado',
  thumbAlt: (n) => `Print com desenho da anotação ${n}`,
  title: (n) => `PxA · Anotações (${n})`,
  empty: 'Clique em um elemento da página para anotar. Clique no ícone do PxA para sair.',
})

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
  if (s.state === 'connected') return { dot: 'ok', label: m('connected') }
  if (s.state === 'connecting') return { dot: 'wait', label: m('connecting') }
  if (s.state === 'unpaired') return { dot: 'off', label: m('unpaired') }
  if ('retryInMs' in s) return { dot: 'off', label: m('retrying') }
  return { dot: 'off', label: m('disconnected') }
}

/** Ferramenta liga/desliga que outra feature põe no menu de ações (Raio-X: Detector e Lupa). */
export interface MenuTool {
  label: string
  title: string
  isOn(): boolean
  toggle(): void
}

const NOTE_PREVIEW = 60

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
  const menuBtn = kebab('pxa-icon pxa-head-btn pxa-menu-btn', m('actions'), () => panelMenu())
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
  panel.setAttribute('aria-label', m('panelLabel'))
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
    collapse.setAttribute('aria-label', value ? m('expand') : m('collapse'))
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
    const b = menuItem(m('changelog'), m('changelogTitle'), () => actions.onChangelog())
    if (news) b.append(el('span', { className: 'pxa-news-dot', title: m('newVersion') }))
    return b
  }

  /** Menu do cabeçalho: ferramentas Raio-X, Apresentar, Importar, Exportar, Changelog e, por último, Configurações. */
  function panelMenu(): Node[] {
    const empty = store.list().length === 0
    return [
      ...(tools.length ? [...tools.map(toolItem), sep()] : []),
      menuItem(m('present'), m('presentTitle'), () => actions.onPresent(), empty),
      menuItem(m('import'), m('importTitle'), () => fileInput.click()),
      menuItem(m('export'), m('exportTitle'), () => actions.onExportZip(), empty),
      sep(),
      changelogItem(),
      menuItem(m('settings'), m('settingsTitle'), () => actions.onOptions()),
    ]
  }

  /** Menu de uma anotação: editar, desenhar no print (só com print, DESE-05), reabrir (só Resolvida e fora do Claude MCP, RESO-03/AJUS-06) e excluir. */
  function itemMenu(a: Item): Node[] {
    return [
      ...(claudeMode && actions.onToggleVariants ? [variantsItem(a)] : []),
      // AJUS-07: no Claude MCP, o que já foi pro Claude não se edita: o Editar some.
      ...(claudeMode && isSent(a) ? [] : [menuItem(m('edit'), m('editTitle')(a.number), () => actions.onEdit(a.id))]),
      ...(a.shot ? [menuItem(m('draw'), m('drawTitle')(a.number), () => actions.onDraw(a.id))] : []),
      sep(),
      // AJUS-06: no Claude MCP o balão de ajuste substitui o Reabrir.
      ...(a.resolution && !claudeMode ? [menuItem(m('reopen'), m('reopenTitle')(a.number), () => actions.onReopen(a.id))] : []),
      menuItem(m('delete'), m('deleteTitle')(a.number), () => actions.onDelete(a.id), false, true),
    ]
  }

  /** GERA-01: "Gerar variantes" com o check à direita quando ligado, como as ferramentas do Raio-X. */
  function variantsItem(a: Item) {
    return toolItem({
      label: m('variants'),
      title: m('variantsTitle')(a.number),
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
    menu.setAttribute('aria-label', button.getAttribute('aria-label') ?? m('actions'))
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
        el('span', { className: 'pxa-confirm', textContent: m('confirmClear')(count) }),
        el('button', { type: 'button', textContent: m('yes'), onclick: () => { confirming = false; actions.onClearAll(); render() } }),
        el('button', { type: 'button', textContent: m('no'), onclick: () => { confirming = false; render() } }),
      )
      return
    }
    const empty = count === 0
    const open = store.list().filter((a) => !a.resolution && !actions.sending?.has(a.id)).map((a) => a.id) // ENVI-06: as já mandadas não vão de novo
    const primary = claudeMode
      ? el('button', { type: 'button', className: 'pxa-primary pxa-send-open', title: m('sendOpen'), disabled: open.length === 0, onclick: () => actions.onSend(open) }, m('sendToClaude'))
      : el('button', { type: 'button', className: 'pxa-primary', textContent: m('copyMarkdown'), disabled: empty, onclick: () => actions.onCopyMarkdown() })
    footer.replaceChildren(
      el('button', { type: 'button', textContent: m('clearAll'), disabled: empty, onclick: () => { confirming = true; render() } }),
      primary,
    )
  }

  type Item = ReturnType<AnnotationStore['list']>[number]

  function item(a: Item, kept: KeptPreview | null) {
    const note = a.note.length > NOTE_PREVIEW ? `${a.note.slice(0, NOTE_PREVIEW)}…` : a.note
    const main = el(
      'button',
      { type: 'button', className: 'pxa-item-main', title: m('goToElement'), onclick: () => actions.onFocus(a.id) },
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
      ...(a.followUps?.length ? [el('span', { className: 'pxa-item-followup' }, el('b', { textContent: m('followUp') }), a.followUps.at(-1)!.note)] : []),
      // RESO-02: resumo do Claude como texto (nunca HTML).
      ...(a.resolution
        ? [el('span', { className: 'pxa-item-resolution' }, pixelIcon(RESOLVED_CHECK), el('span', { textContent: a.resolution.summary }))]
        : []),
      ...thumb(a),
    )
    // Editar, Desenhar e Excluir num ⋮ por anotação (pedido do dev: ícones soltos poluíam a linha).
    const actionsBtn = kebab('pxa-icon pxa-item-menu', m('itemActions')(a.number), () => itemMenu(a))
    // AJUS-05/09: balão em toda anotação que já foi pro Claude, à direita da seta (colado no ⋮). Com ajuste ainda não mandado, edita esse ajuste;
    // com tudo mandado, põe uma nota nova por cima.
    const redo = () => {
      if (!actions.onResend || !wentToClaude(a)) return []
      const pending = !!pendingFollowUp(a)
      const r = el('button', {
        type: 'button',
        className: 'pxa-icon pxa-item-redo',
        title: pending ? m('editFollowUpTitle') : m('askFollowUpTitle'),
        onclick: () => actions.onResend?.(a.id),
      }, pixelIcon(COMMENT_PLUS))
      r.setAttribute('aria-label', pending ? m('editFollowUp')(a.number) : m('askFollowUp')(a.number))
      return [r]
    }
    const send = () => {
      // AJUS-04/05: Resolvida mostra o check rosa (só indicação) e, do lado, o balão.
      if (a.resolution && actions.onResend) {
        const done = el('span', { className: 'pxa-item-done', title: m('resolvedTitle') }, circleCheck())
        done.setAttribute('role', 'img')
        done.setAttribute('aria-label', m('resolved')(a.number))
        return [done, ...redo()]
      }
      // ENVI-06: mandada e ainda com o Claude: três pontos pulando, desabilitado (sem clique duplo).
      if (actions.sending?.has(a.id)) {
        const w = el('button', { type: 'button', className: 'pxa-icon pxa-item-send', title: m('withClaudeTitle'), disabled: true }, el('span', { className: 'pxa-dots' }, el('span'), el('span'), el('span')))
        w.setAttribute('aria-label', m('withClaude')(a.number))
        w.setAttribute('aria-busy', 'true')
        return [w, ...redo()]
      }
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-send', title: m('sendTitle'), onclick: () => actions.onSend([a.id]) }, pixelIcon(SEND))
      b.setAttribute('aria-label', m('send')(a.number))
      return [b, ...redo()]
    }
    // GERA-01: o brilho só aparece com "Gerar variantes" ligado; clicar desliga.
    const sparkle = () => {
      if (!actions.onToggleVariants || !wantsVariants(a)) return []
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-gen', title: m('genOnTitle'), onclick: () => actions.onToggleVariants?.(a.id) }, pixelIcon(SPARKLE))
      b.setAttribute('aria-label', m('genOff')(a.number))
      return [b]
    }
    const copy = () => {
      const b = el('button', { type: 'button', className: 'pxa-icon pxa-item-copy', title: m('copyTitle'), onclick: () => actions.onCopyMarkdown([a.id]) }, pixelIcon(CLIPBOARD))
      b.setAttribute('aria-label', m('copy')(a.number))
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
    const stop = el('button', { type: 'button', textContent: '×', title: m('hideScannerTitle'), onclick: () => actions.onStopWorking?.(a.id) })
    stop.setAttribute('aria-label', m('hideScanner')(a.number))
    const badge = el('span', { textContent: scan.label, title: scan.label }) // texto, nunca HTML; o title leva o texto inteiro
    return [el('div', { className: scan.waiting ? 'pxa-item-working pxa-item-working--waiting' : 'pxa-item-working' }, badge, stop)]
  }

  /** Só o selo **Prévia** (PREV-05/06); `what` (rótulo ou seletor) fica no title. Sai sozinho quando o Claude resolve. */
  function previewRow(what: string, className: string) {
    return el('div', { className }, el('span', { className: 'pxa-preview-badge', textContent: m('preview'), title: m('previewTitle')(what) }))
  }

  /** Resumo das rodadas de variantes + detalhe ao expandir (HIST-02). Tudo como texto (SEGC-04). */
  function variantsBlock(rounds: readonly VariantRound[]) {
    const line = m('variantsLine')(rounds.length, roundSummary(rounds.at(-1)!))
    // O detalhe só é montado na primeira vez que o dev abre o <details>: o Painel redesenha a cada mudança do store.
    const details = el('details', {}, el('summary', { textContent: m('showRounds') }))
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
        el('span', { className: 'pxa-round-head', textContent: m('roundHead')(n + 1, formatDateTime(new Date(r.at)), outcomeText(r.outcome)) }),
        el('ul', {}, ...r.variants.map((v, i) =>
          el('li', { className: i === chosen ? 'pxa-round-chosen' : '', textContent: `${variantLetter(i)} — ${v.label}${i === chosen ? m('chosen') : ''}: ${v.why}` }),
        )),
      )
    })
    return el('ol', {}, ...items)
  }

  /** Selo de erros (ERRO-04), origem importada (IMPO-03) e elemento ausente (IMPO-05). */
  function extras(a: Item): Array<Node | string> {
    const out: Array<Node | string> = []
    if (a.errors?.length) out.push(' ', el('span', { className: 'pxa-err', textContent: `⚠ ${a.errors.length}`, title: m('consoleErrors')(a.errors.length) }))
    if (a.importedFrom) out.push(' ', el('span', { className: 'pxa-imported', textContent: m('importedFrom')(a.importedFrom.number, hostOf(a.importedFrom.origin)) }))
    if (a.importedFrom && locate(store, a.id) === 'missing') out.push(' ', el('span', { className: 'pxa-missing', textContent: m('missing') }))
    return out
  }

  /** Miniatura do print composto quando há Desenho (DESE-04). A URL é reaproveitada entre renders. */
  function thumb(a: Item): Node[] {
    if (!a.drawing) return []
    const blob = a.drawing.composite
    let url = thumbUrls.get(blob)
    if (!url) thumbUrls.set(blob, (url = URL.createObjectURL(blob)))
    return [el('img', { className: 'pxa-thumb', src: url, alt: m('thumbAlt')(a.number) })]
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
    title.textContent = m('title')(items.length)
    if (items.length === 0) confirming = false
    const kept = actions.preview?.kept() ?? null
    list.replaceChildren(
      ...(items.length === 0
        ? [el('p', { className: 'pxa-empty', textContent: m('empty') })]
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
      menuBtn.title = value ? m('actionsNews') : m('actions')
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
