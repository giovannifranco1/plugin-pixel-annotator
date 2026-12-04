import {
  AUDIT_KINDS, auditHeadline, buildAuditReport, findingNote, flagTexts, isFinding, KIND_LIST, plural, scaleNotice,
  type AuditEntry, type AuditKind, type AuditReport, type AuditScale,
} from '@/lib/design-audit'
import { scanDocument, SCAN_LIMIT, type ScanResult } from '../audit-scan'
import { createBoxes, type BoxSpec } from './boxes'
import { makeDraggable } from './draggable'
import type { UiHost } from './host'
import { el } from './dom'
import { circleCheck } from './icons'
import { defineMessages, formatNumber } from '@/lib/i18n'

const m = defineMessages(
  {
    closeReport: 'Close report',
    rescan: 'Scan again',
    report: 'Detector report',
    truncated: (n: string) => `Cut off at ${n} elements.`,
    stale: 'The page changed. Scan again.',
    goToNext: (value: string) => `${value}: go to the next element`,
    alsoVariants: (list: string) => `also ${list}`,
    alsoTitle: 'Imperceptible difference: counts as the same color',
    annotate: 'Annotate',
    scale: (n: number) => `Scale: ${n}px`,
    allGood: 'all good',
    restCount: (n: number) => plural(n, 'value with no issue', 'values with no issue'),
    footer: (n: string, ms: number) => `${n} elements in ${ms} ms`,
    scanning: 'Scanning…',
    progress: (n: string) => `${n} elements read…`,
  },
  {
    closeReport: 'Fechar relatório',
    rescan: 'Varrer de novo',
    report: 'Relatório do Detector',
    truncated: (n) => `Cortado em ${n} elementos.`,
    stale: 'A página mudou. Varra de novo.',
    goToNext: (value) => `${value}: ir até o próximo elemento`,
    alsoVariants: (list) => `também ${list}`,
    alsoTitle: 'Diferença imperceptível: conta como a mesma cor',
    annotate: 'Anotar',
    scale: (n) => `Escala: ${n}px`,
    allGood: 'tudo certo',
    restCount: (n) => plural(n, 'valor sem problema', 'valores sem problema'),
    footer: (n, ms) => `${n} elementos em ${ms} ms`,
    scanning: 'Varrendo…',
    progress: (n) => `${n} elementos lidos…`,
  },
)

export interface AuditReportActions {
  annotate(elements: Element[], note: string): void
  onClose(): void
}

/** Destaque do hover (DETE-04): no máximo 300 caixas, lendo no máximo 2.000 elementos por frame. */
const MAX_HIGHLIGHT = 300
const MAX_HIGHLIGHT_READS = 2000

const routeKey = () => location.href
const count = formatNumber
const inViewport = (r: DOMRect) => r.right >= 0 && r.bottom >= 0 && r.left <= innerWidth && r.top <= innerHeight

/** `<span>` só quando há texto. */
const optional = (className: string, text: string | false | undefined, title = '') => (text ? [el('span', { className, textContent: text, title })] : [])

function swatch(color: string) {
  const s = el('span', { className: 'pxa-swatch' })
  s.style.background = color
  return s
}

/** Janela do Detector: varre, mostra o relatório, destaca no hover e anota Achados (DETE-02/04/05/06). */
export function createAuditReport(ui: UiHost, actions: AuditReportActions, deps: { scan?: typeof scanDocument } = {}) {
  const scan = deps.scan ?? scanDocument
  const head = el('div', { className: 'pxa-audit-head' })
  const close = el('button', { type: 'button', className: 'pxa-icon pxa-head-btn', textContent: '×', onclick: () => hide() })
  close.setAttribute('aria-label', m('closeReport'))
  const header = el('header', {}, head, close)
  const scaleBtn = el('button', { type: 'button', onclick: () => { scale = scale === 4 ? 8 : 4; render() } })
  const rescan = el('button', { type: 'button', textContent: m('rescan'), onclick: () => void run() })
  const notices = el('div', { className: 'pxa-audit-notices' })
  const body = el('div', { className: 'pxa-audit-body' })
  const foot = el('div', { className: 'pxa-audit-foot' })
  const box = el(
    'section',
    { className: 'pxa-window pxa-audit' },
    header,
    el('div', { className: 'pxa-audit-tools' }, scaleBtn, rescan),
    notices,
    body,
    foot,
  )
  box.setAttribute('aria-label', m('report'))
  box.style.display = 'none'
  ui.layer.append(box)
  makeDraggable(box, header) // DETE-11: tira a janela de cima do que o dev está olhando
  const boxes = createBoxes(ui, 'pxa-audit-hl')

  let open = false
  let scale: AuditScale = 4
  let result: ScanResult | null = null
  let report: AuditReport | null = null
  let scannedAt = ''
  let stale = false
  let hovered: Element[] = []
  let runId = 0

  function renderNotices() {
    const lines: string[] = []
    if (result?.truncated) lines.push(m('truncated')(count(SCAN_LIMIT)))
    if (stale) lines.push(m('stale'))
    const fit = report && scaleNotice(report)
    if (fit) lines.push(fit)
    notices.replaceChildren(...lines.map((t) => el('p', { textContent: t })))
  }

  function row(kind: AuditKind, e: AuditEntry, elements: readonly Element[]) {
    // Índices → elementos só quando usados (hover/clique/Anotar): uma cor comum pode ter milhares.
    const targets = () => e.elements.map((i) => elements[i]!)
    let next = 0
    /** DETE-10: cada clique rola até o próximo elemento vivo que usa o valor. */
    const goToNext = () => {
      const alive = targets().filter((t) => t.isConnected)
      const target = alive[next++ % Math.max(1, alive.length)]
      if (!target) return
      target.scrollIntoView({ block: 'center', inline: 'nearest' })
      hovered = alive
    }
    const li = el(
      'li',
      { className: 'pxa-audit-row', onmouseenter: () => { hovered = targets() }, onmouseleave: () => { hovered = [] } },
      ...(kind === 'color' ? [swatch(e.value)] : []),
      el('button', { type: 'button', className: 'pxa-audit-value', textContent: e.value, title: m('goToNext')(e.value), onclick: goToNext }),
      el('span', { className: 'pxa-audit-count', textContent: `${e.count}×` }),
      ...optional('pxa-audit-props', e.props?.join(', ')),
      ...optional('pxa-audit-props', e.variants && m('alsoVariants')(e.variants.join(', ')), m('alsoTitle')),
      ...flagTexts(kind, e, scale).map((t) => el('span', { className: 'pxa-tag', textContent: t })),
      ...optional('pxa-audit-fix', e.suggestion && `→ ${e.suggestion}`), // sugestão só existe em Achado
    )
    li.dataset.value = e.value
    li.dataset.kind = kind
    if (isFinding(e)) {
      li.append(el('button', { type: 'button', className: 'pxa-audit-annotate', textContent: m('annotate'), onclick: () => actions.annotate(targets(), findingNote(kind, e, scale)) }))
    }
    return li
  }

  function render() {
    scaleBtn.textContent = m('scale')(scale)
    report = result && buildAuditReport(result.samples, scale)
    renderNotices()
    if (!result || !report) return
    const { elements } = result
    const current = report
    head.textContent = auditHeadline(current)
    body.replaceChildren(
      ...KIND_LIST.flatMap((kind) => {
        const entries = AUDIT_KINDS[kind].entries(current)
        const findings = entries.filter(isFinding)
        const rest = entries.filter((e) => !isFinding(e))
        const rows = (list: AuditEntry[]) => el('ul', {}, ...list.map((e) => row(kind, e, elements)))
        // DETE-09: Achados à vista; seção sem Achado diz que está tudo certo; o resto recolhido.
        const top = findings.length ? rows(findings) : el('p', { className: 'pxa-audit-ok' }, circleCheck(), m('allGood'))
        const more = rest.length ? [el('details', {}, el('summary', { textContent: m('restCount')(rest.length) }), rows(rest))] : []
        return [el('h3', { textContent: AUDIT_KINDS[kind].title }), top, ...more]
      }),
    )
    foot.textContent = m('footer')(count(elements.length), Math.round(result.ms))
  }

  /** Cancela a varredura em andamento e solta a anterior (até 10.000 elementos) e as linhas. */
  function reset() {
    runId++
    hovered = []
    result = null
    report = null
    body.replaceChildren()
  }

  async function run() {
    reset()
    const id = runId
    stale = false
    head.textContent = m('scanning')
    foot.textContent = ''
    renderNotices()
    const r = await scan({ onProgress: (n) => { if (id === runId) foot.textContent = m('progress')(count(n)) } })
    if (id !== runId || !open) return
    result = r
    scannedAt = routeKey()
    render()
  }

  function hide() {
    if (!open) return
    open = false
    reset() // reabrir varre de novo
    box.style.display = 'none'
    actions.onClose()
  }

  /** Lê os retângulos do destaque e percebe troca de rota; devolve a escrita (tick). */
  function measure(): () => void {
    const changedRoute = open && result !== null && !stale && routeKey() !== scannedAt
    const specs: BoxSpec[] = []
    for (let i = 0, n = Math.min(hovered.length, MAX_HIGHLIGHT_READS); i < n && specs.length < MAX_HIGHLIGHT; i++) {
      const target = hovered[i]!
      if (!target.isConnected) continue
      const r = target.getBoundingClientRect()
      if (inViewport(r)) specs.push(r)
    }
    return () => {
      if (changedRoute) {
        stale = true
        renderNotices()
      }
      boxes.draw(specs)
    }
  }

  return {
    async open() {
      open = true
      box.style.display = 'flex'
      await run()
    },
    hide,
    isOpen: () => open,
    measure,
  }
}
