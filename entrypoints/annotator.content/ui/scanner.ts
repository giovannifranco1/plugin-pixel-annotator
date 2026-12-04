import type { UiHost } from './host'
import { el } from './dom'
import { createBoxes, type BoxSpec } from './boxes'
import type { AnnotationStore } from '@/lib/store'
import { clamp } from '@/lib/format'
import { defineMessages } from '@/lib/i18n'

/** SCAN-02: sem sinal novo do Claude por tanto tempo, o scanner some sozinho. */
export const SCAN_TIMEOUT_MS = 10 * 60_000
/** Moldura em volta do elemento, em px (a largura da borda tracejada). */
const FRAME = 2
/** Altura do selo; sem espaço acima da moldura, ele vai para baixo. */
const BADGE_H = 22
/** Largura do selo antes da primeira medida (ainda escondido). */
const BADGE_W = 200
/** Teto da largura do selo: pergunta longa corta com reticências e fica inteira no title (SCAN-04). */
const BADGE_MAX = 360

interface Scan {
  badge: HTMLElement
  label: HTMLElement
  timer: ReturnType<typeof setTimeout>
  drawn: string
  /** SCAN-04: o Claude informou que espera o dev (sem varredura, cor de espera). */
  waiting: boolean
  text: string
}

/** O que o Painel mostra no item (SCAN-01/04). */
export interface ScanState {
  waiting: boolean
  label: string
}

/** VARV-01: com mais de uma variante pedida, o selo diz quantas. */
const m = defineMessages(
  {
    working: (n: number) => (n > 1 ? `Claude generating ${n} variants…` : 'Claude working…'),
    queued: 'Variants queued',
    waiting: (message?: string) => (message ? `Claude asked: ${message}` : 'Claude is waiting for you'),
    hide: (n: number) => `Hide the scanner for annotation ${n}`,
  },
  {
    working: (n) => (n > 1 ? `Claude gerando ${n} variantes…` : 'Claude trabalhando…'),
    queued: 'Variantes na fila',
    waiting: (message) => (message ? `Claude perguntou: ${message}` : 'Claude aguardando você'),
    hide: (n) => `Esconder o scanner da anotação ${n}`,
  },
)
const workingLabel = (n: number) => m('working')(n)
const waitingLabel = (message?: string) => m('waiting')(message)

/**
 * Scanner "Claude trabalhando" (SCAN-01..03): moldura pixel tracejada sobre o elemento, linha rosa
 * varrendo de cima a baixo (CSS `::after`, parada com `prefers-reduced-motion`) e o selo com ×. No estado
 * aguardando (SCAN-04, `set_status`) a moldura fica sem a linha, na cor de espera, e o selo diz "Claude
 * perguntou: …". Um por
 * anotação, vários ao mesmo tempo, tudo no shadow root. Desenha no tick (ler → escrever), como os
 * marcadores, e depois deles: o elemento é a ref que `markers.measure()` mantém fresca.
 */
export function createScanner(ui: UiHost, store: AnnotationStore, opts: { requested?: (id: string) => number } = {}) {
  const badges = el('div', { className: 'pxa-scan-badges' })
  ui.layer.prepend(badges) // abaixo do Painel, do editor e do Seletor
  const frames = createBoxes(ui, 'pxa-scan') // prepend: as molduras ficam abaixo dos selos
  const waitFrames = createBoxes(ui, 'pxa-scan pxa-scan--waiting') // SCAN-04: sem a linha que varre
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

  /** Cria o scan (selo escondido até o próximo tick) ou reinicia o prazo (SCAN-02: sinal novo reinicia). */
  function ensure(id: string): Scan | null {
    const a = store.get(id)
    if (!a) return null
    const current = scans.get(id)
    if (current) {
      clearTimeout(current.timer)
      current.timer = setTimeout(() => stop(id), SCAN_TIMEOUT_MS)
      return current
    }
    const close = el('button', { type: 'button', className: 'pxa-icon', textContent: '×', onclick: () => stop(id) })
    close.setAttribute('aria-label', m('hide')(a.number))
    const label = el('span')
    const badge = el('div', { className: 'pxa-scan-badge' }, label, close)
    badge.setAttribute('role', 'status')
    badge.style.display = 'none'
    badge.dataset.id = id
    badges.append(badge)
    const scan: Scan = { badge, label, timer: setTimeout(() => stop(id), SCAN_TIMEOUT_MS), drawn: 'hidden', waiting: false, text: '' }
    scans.set(id, scan)
    return scan
  }

  /** Troca o estado e o texto (sempre `textContent`: a mensagem do Claude nunca vira HTML). */
  function set(id: string, waiting: boolean, text: string): boolean {
    const s = ensure(id)
    if (!s || (s.waiting === waiting && s.text === text)) return false // scan novo tem text ''
    s.waiting = waiting
    s.text = text
    s.label.textContent = `#${store.get(id)!.number} ${text}`
    s.label.title = text // o selo corta mensagem longa; o texto inteiro fica no title
    s.badge.classList.toggle('pxa-scan-badge--waiting', waiting)
    return true
  }

  /** Liga a varredura (ou reinicia o prazo) de cada anotação conhecida; avisa o Painel uma vez só. */
  function start(...ids: string[]) {
    let any = false
    for (const id of ids) if (set(id, false, workingLabel(opts.requested?.(id) ?? 1))) any = true
    if (any) changed()
  }

  /** SCAN-04: o Claude espera o dev; `message` é a pergunta que ele fez no terminal. */
  function wait(id: string, message?: string) {
    if (set(id, true, waitingLabel(message))) changed()
  }

  /** FILA-01: rodada de variantes pronta esperando a vez no Seletor (moldura parada, cor de espera). */
  function queue(id: string) {
    if (set(id, true, m('queued'))) changed()
  }

  /** O elemento da anotação na rota atual: a ref que os marcadores reencontram (`rememberRef`). */
  function target(id: string): Element | null {
    if (store.get(id)?.pathname !== location.pathname) return null
    const ref = store.refOf(id)?.deref()
    return ref?.isConnected ? ref : null
  }

  /** Largura do selo com o texto inteiro (o `span` corta com reticências; `scrollWidth` é o texto todo). */
  function naturalWidth(s: Scan): number {
    if (s.badge.style.display === 'none') return BADGE_W
    return s.badge.offsetWidth - s.label.clientWidth + s.label.scrollWidth
  }

  /** MODO-04: no modo Markdown nada é desenhado; o estado (e o prazo de 10 min) continua. */
  let hidden = false

  /** Lê posições agora e devolve as escritas (o tick junta as leituras antes das escritas). */
  function measure(): () => void {
    for (const id of [...scans.keys()]) if (!store.get(id)) stop(id) // anotação excluída
    const boxes: BoxSpec[] = []
    const waitBoxes: BoxSpec[] = []
    const plan: Array<[Scan, string]> = []
    for (const [id, s] of scans) {
      const r = hidden ? undefined : target(id)?.getBoundingClientRect() // escondido: sem leitura de layout
      const visible = r && (r.width > 0 || r.height > 0) && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
      if (!r || !visible) {
        plan.push([s, 'hidden'])
        continue
      }
      const box = { left: r.left - FRAME, top: r.top - FRAME, width: r.width + 2 * FRAME, height: r.height + 2 * FRAME }
      ;(s.waiting ? waitBoxes : boxes).push(box)
      const above = box.top - BADGE_H >= 0
      const badgeTop = above ? box.top - BADGE_H : Math.min(box.top + box.height, innerHeight - BADGE_H)
      // O selo fica alinhado à direita da moldura (o marcador #N fica à esquerda); quando não cabe à esquerda
      // da borda direita, anda para a direita até caber (sem passar do teto nem da tela).
      const width = Math.min(naturalWidth(s), BADGE_MAX, innerWidth - 8)
      const badgeRight = clamp(box.left + box.width, width + 4, innerWidth - 4)
      plan.push([s, `${badgeRight},${badgeTop},${width}`])
    }
    return () => {
      frames.draw(boxes)
      waitFrames.draw(waitBoxes)
      for (const [s, key] of plan) {
        if (key === s.drawn || !s.badge.isConnected) continue
        s.drawn = key
        if (key === 'hidden') {
          s.badge.style.display = 'none'
          continue
        }
        const [right, top, width] = key.split(',')
        Object.assign(s.badge.style, { display: 'flex', left: `${right}px`, top: `${top}px`, maxWidth: `${width}px` }) // CSS: translateX(-100%)
      }
    }
  }

  return {
    start,
    wait,
    queue,
    stop,
    /** Desligar o PxA: o tick para junto, então as molduras saem aqui. */
    stopAll() {
      const had = scans.size > 0
      for (const id of [...scans.keys()]) drop(id)
      frames.clear()
      waitFrames.clear()
      if (had) changed()
    },
    setHidden(value: boolean) {
      hidden = value
    },
    state(id: string): ScanState | undefined {
      const s = scans.get(id)
      return s && { waiting: s.waiting, label: s.text }
    },
    onChange(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    measure,
  }
}

export type Scanner = ReturnType<typeof createScanner>
