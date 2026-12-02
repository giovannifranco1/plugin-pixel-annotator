import type { UiHost } from './host'
import { el } from './dom'
import { createBoxes, type BoxSpec } from './boxes'
import type { AnnotationStore } from '@/lib/store'
import { clamp } from '@/lib/format'

/** SCAN-02: sem sinal novo do Claude por tanto tempo, o scanner some sozinho. */
export const SCAN_TIMEOUT_MS = 10 * 60_000
/** Moldura em volta do elemento, em px (a largura da borda tracejada). */
const FRAME = 2
/** Altura do selo; sem espaço acima da moldura, ele vai para baixo. */
const BADGE_H = 22
/** Largura aproximada do selo: o selo fica alinhado à direita da moldura (o marcador #N fica à esquerda). */
const BADGE_W = 200

interface Scan {
  badge: HTMLElement
  timer: ReturnType<typeof setTimeout>
  drawn: string
}

/**
 * Scanner "Claude trabalhando" (SCAN-01..03): moldura pixel tracejada sobre o elemento, linha rosa
 * varrendo de cima a baixo (CSS `::after`, parada com `prefers-reduced-motion`) e o selo com ×. Um por
 * anotação, vários ao mesmo tempo, tudo no shadow root. Desenha no tick (ler → escrever), como os
 * marcadores, e depois deles: o elemento é a ref que `markers.measure()` mantém fresca.
 */
export function createScanner(ui: UiHost, store: AnnotationStore) {
  const badges = el('div', { className: 'pxa-scan-badges' })
  ui.layer.prepend(badges) // abaixo do Painel, do editor e do Seletor
  const frames = createBoxes(ui, 'pxa-scan') // prepend: as molduras ficam abaixo dos selos
  const scans = new Map<string, Scan>()
  const listeners = new Set<() => void>()
  const changed = () => { for (const fn of [...listeners]) fn() }

  function drop(id: string): boolean {
    const s = scans.get(id)
    if (!s) return false
    clearTimeout(s.timer)
    s.badge.remove()
    scans.delete(id)
    return true
  }

  function stop(id: string) {
    if (drop(id)) changed()
  }

  /** Liga (ou reinicia o prazo de) cada anotação conhecida; avisa o Painel uma vez só. */
  function start(...ids: string[]) {
    let any = false
    for (const id of ids) {
      const a = store.get(id)
      if (!a) continue
      const current = scans.get(id)
      if (current) {
        clearTimeout(current.timer) // SCAN-02: sinal novo reinicia o prazo
        current.timer = setTimeout(() => stop(id), SCAN_TIMEOUT_MS)
        continue
      }
      const close = el('button', { type: 'button', className: 'pxa-icon', textContent: '×', onclick: () => stop(id) })
      close.setAttribute('aria-label', `Esconder o scanner da anotação ${a.number}`)
      const badge = el('div', { className: 'pxa-scan-badge' }, el('span', { textContent: `#${a.number} Claude trabalhando…` }), close)
      badge.setAttribute('role', 'status')
      badge.style.display = 'none'
      badge.dataset.id = id
      badges.append(badge)
      scans.set(id, { badge, timer: setTimeout(() => stop(id), SCAN_TIMEOUT_MS), drawn: 'hidden' })
      any = true
    }
    if (any) changed()
  }

  /** O elemento da anotação na rota atual: a ref que os marcadores reencontram (`rememberRef`). */
  function target(id: string): Element | null {
    if (store.get(id)?.pathname !== location.pathname) return null
    const ref = store.refOf(id)?.deref()
    return ref?.isConnected ? ref : null
  }

  /** Lê posições agora e devolve as escritas (o tick junta as leituras antes das escritas). */
  function measure(): () => void {
    for (const id of [...scans.keys()]) if (!store.get(id)) stop(id) // anotação excluída
    const boxes: BoxSpec[] = []
    const plan: Array<[Scan, string]> = []
    for (const [id, s] of scans) {
      const r = target(id)?.getBoundingClientRect()
      const visible = r && (r.width > 0 || r.height > 0) && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
      if (!r || !visible) {
        plan.push([s, 'hidden'])
        continue
      }
      const box = { left: r.left - FRAME, top: r.top - FRAME, width: r.width + 2 * FRAME, height: r.height + 2 * FRAME }
      boxes.push(box)
      const above = box.top - BADGE_H >= 0
      const badgeTop = above ? box.top - BADGE_H : Math.min(box.top + box.height, innerHeight - BADGE_H)
      const badgeRight = clamp(box.left + box.width, Math.min(BADGE_W + 4, innerWidth - 4), innerWidth - 4)
      plan.push([s, `${badgeRight},${badgeTop}`])
    }
    return () => {
      frames.draw(boxes)
      for (const [s, key] of plan) {
        if (key === s.drawn || !s.badge.isConnected) continue
        s.drawn = key
        if (key === 'hidden') {
          s.badge.style.display = 'none'
          continue
        }
        const [right, top] = key.split(',')
        Object.assign(s.badge.style, { display: 'flex', left: `${right}px`, top: `${top}px` }) // CSS: translateX(-100%)
      }
    }
  }

  return {
    start,
    stop,
    /** Desligar o PxA: o tick para junto, então as molduras saem aqui. */
    stopAll() {
      const had = scans.size > 0
      for (const id of [...scans.keys()]) drop(id)
      frames.clear()
      if (had) changed()
    },
    has: (id: string) => scans.has(id),
    onChange(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    measure,
  }
}

export type Scanner = ReturnType<typeof createScanner>
