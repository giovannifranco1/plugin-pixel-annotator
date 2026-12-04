import type { UiHost } from './host'
import { el } from './dom'
import type { AnnotationStore } from '@/lib/store'
import { resolveAnnotation } from '@/lib/resolve'
import { CATEGORY_COLOR, categoryOf } from '@/lib/viewport'
import { pixelIcon, RESOLVED_CHECK } from './icons'
import { defineMessages } from '@/lib/i18n'

const msg = defineMessages({
  doneTitle: (n: string) => `#${n} resolved — click to send it again with a follow-up`,
}, {
  doneTitle: (n) => `#${n} resolvida — clique para mandar de novo com um ajuste`,
})

/** AJUS-01: check na cor do texto do marcador, sobre o verde da Resolvida. */
const DONE_CHECK = RESOLVED_CHECK.map((row) => row.replace(/M/g, 'K'))
const DONE_COLOR = '#3fbf5f'

/** Marcador de anotação Resolvida fica esmaecido (RESO-02). */
const RESOLVED_OPACITY = 0.45
/** Categoria diferente da tela atual (MARC-02). */
const OTHER_CATEGORY_OPACITY = 0.35

/** Intervalo para tentar de novo achar pelo seletor um elemento que sumiu (evita varrer o DOM a cada frame). */
const MISS_RETRY_MS = 500

interface MarkerNode {
  node: HTMLElement
  drawn: string
}

export interface MarkerDeps {
  /** AJUS-01: clique no marcador verde de uma Resolvida (modo Claude MCP): mandar de novo com um ajuste. */
  onResend?(id: string): void
}

/** MARC-03: mínimo de `left`/`top` do canto do elemento para o marcador (por fora, ~22px) não sair da tela. */
export const MARKER_EDGE = 24

/** Marcadores numerados sobre os elementos anotados da rota atual (ANOT-05/08, PAIN-06, MARC-01/02, AJUS-01). */
export function createMarkers(ui: UiHost, store: AnnotationStore, deps: MarkerDeps = {}) {
  const markers = new Map<string, MarkerNode>()
  let claudeMode = false
  let lastPathname = ''
  let lastRetry = -Infinity

  /** Lê posições agora e devolve as escritas, para o tick juntar todas as leituras antes das escritas. */
  function measure(): () => void {
    const pathname = location.pathname
    const now = performance.now()
    const retry = pathname !== lastPathname || now - lastRetry >= MISS_RETRY_MS
    lastPathname = pathname
    if (retry) lastRetry = now
    const current = categoryOf(innerWidth)
    const plan: Array<[MarkerNode, string]> = []
    const seen = new Set<string>()

    for (const a of store.list()) {
      seen.add(a.id)
      let m = markers.get(a.id)
      if (!m) {
        m = { node: el('div', { className: 'pxa-marker', textContent: String(a.number) }), drawn: '' }
        m.node.style.background = CATEGORY_COLOR[a.viewport.category] // MARC-01
        m.node.dataset.id = a.id
        m.node.addEventListener('click', (e) => {
          if (!m!.node.classList.contains('pxa-marker--done')) return
          e.stopPropagation()
          deps.onResend?.(a.id)
        })
        ui.layer.append(m.node)
        markers.set(a.id, m)
      }
      let target: Element | null = null
      if (a.pathname === pathname) {
        const ref = store.refOf(a.id)?.deref()
        target = ref?.isConnected ? ref : retry ? resolveAnnotation(store, a.id, pathname) : null
      }
      if (!target) {
        plan.push([m, 'hidden'])
        continue
      }
      const r = target.getBoundingClientRect()
      // MARC-03: o marcador fica por fora do canto de cima à esquerda (CSS translate -100%); na borda da tela, entra.
      const left = Math.max(r.left, MARKER_EDGE)
      const top = Math.max(r.top, MARKER_EDGE)
      // MARC-02 e RESO-02: o mais esmaecido vence. AJUS-01: no Claude MCP a Resolvida fica verde com check, sem esmaecer.
      const done = claudeMode && !!a.resolution
      const opacity = Math.min(a.viewport.category === current ? 1 : OTHER_CATEGORY_OPACITY, a.resolution && !done ? RESOLVED_OPACITY : 1)
      plan.push([m, `${left},${top},${opacity},${a.resolution ? 1 : 0},${done ? 1 : 0},${a.number},${a.viewport.category}`])
    }
    for (const [id, m] of markers) {
      if (!seen.has(id)) {
        m.node.remove()
        markers.delete(id)
      }
    }

    return () => {
      for (const [m, key] of plan) {
        if (key === m.drawn) continue
        m.drawn = key
        if (key === 'hidden') {
          m.node.style.display = 'none'
          continue
        }
        const [left, top, opacity, resolved, done, number, category] = key.split(',')
        Object.assign(m.node.style, { display: 'flex', left: `${left}px`, top: `${top}px`, opacity })
        m.node.classList.toggle('pxa-marker--resolved', resolved === '1')
        const isDone = done === '1'
        if (m.node.classList.contains('pxa-marker--done') !== isDone || m.node.textContent !== number) {
          m.node.classList.toggle('pxa-marker--done', isDone)
          m.node.replaceChildren(...(isDone ? [pixelIcon(DONE_CHECK)] : []), number!)
          m.node.style.background = isDone ? DONE_COLOR : CATEGORY_COLOR[category as keyof typeof CATEGORY_COLOR]
          m.node.title = isDone ? msg('doneTitle')(number!) : ''
        }
      }
    }
  }

  return {
    measure,
    update: () => measure()(),
    /** AJUS-01: só no Claude MCP a Resolvida vira o marcador verde clicável. */
    setClaudeMode(on: boolean) {
      claudeMode = on
    },
    hideAll() {
      for (const m of markers.values()) {
        m.node.style.display = 'none'
        m.drawn = 'hidden'
      }
    },
  }
}
