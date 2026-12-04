import type { UiHost } from './host'
import { captureKeys, el } from './dom'
import { createBoxes } from './boxes'
import type { AnnotationStore } from '@/lib/store'
import { HIGHLIGHT_TIMEOUT_MS, isRecord, type HighlightAnswer } from '@/lib/bridge-protocol'
import { clamp } from '@/lib/format'
import { findTarget, type TargetRef } from '@/lib/resolve'
import { defineMessages } from '@/lib/i18n'

const m = defineMessages(
  { yes: "That's it", no: 'Not this one', heading: 'Claude asks', label: 'Claude highlight' },
  { yes: 'É esse', no: 'Não é', heading: 'Claude pergunta', label: 'Destaque do Claude' },
)

export interface AskHighlight {
  /** Abre o Destaque e devolve a resposta do dev. Lança na hora `not-found` (DEST-05) ou `bad-args`. */
  ask(args: unknown): Promise<HighlightAnswer>
  /** Fase de leitura do tick; devolve a escrita (DEST-07). */
  measure(): () => void
  /** Fecha o Destaque aberto como `dispensado` (desligar o modo). */
  dismiss(): void
}

/** Teto da mensagem no balão (design, "Segurança"). */
export const MAX_MESSAGE_CHARS = 280
/** Moldura em volta do elemento, em px (mesma largura da borda). */
const FRAME = 3
/** Folga entre a moldura e o balão, e do balão até a borda da tela. */
const GAP = 8
/** Elemento sumiu (re-render da página): busca de novo no máximo a cada tanto. */
const REFIND_MS = 500

function truncate(text: string): string {
  const chars = [...text]
  return chars.length <= MAX_MESSAGE_CHARS ? text : `${chars.slice(0, MAX_MESSAGE_CHARS - 1).join('')}…`
}


interface Open {
  target: Element | null
  find: () => Element | null
  foundAt: number
  balloon: HTMLElement
  drawn: string
  finish: (answer: HighlightAnswer) => void
}

/**
 * Destaque (DEST-01..08): moldura pixel piscando em volta de um elemento + balão com a pergunta do
 * Claude e os botões "É esse" / "Não é". Um por vez; tudo no shadow root do host (`data-pxa-ignore`),
 * que o print já esconde. A mensagem entra só como texto.
 */
export function createAskHighlight(ui: UiHost, store: AnnotationStore): AskHighlight {
  const frame = createBoxes(ui, 'pxa-ask-hl')
  let current: Open | null = null

  /** Rebusca do alvo; qualquer falha (anotação, elemento, seletor inválido) é "não achou". */
  function finder(t: TargetRef): () => Element | null {
    return () => {
      const found = findTarget(store, t)
      return found instanceof Element ? found : null
    }
  }

  function parse(args: unknown): { message: string; target: TargetRef } | null {
    if (!isRecord(args) || typeof args.message !== 'string') return null
    if (typeof args.id === 'string') return { message: args.message, target: { id: args.id } }
    if (typeof args.selector === 'string') return { message: args.message, target: { selector: args.selector } }
    return null
  }

  function measure(): () => void {
    const open = current
    if (!open) return () => {}
    if (!open.target?.isConnected && Date.now() - open.foundAt >= REFIND_MS) {
      open.target = open.find()
      open.foundAt = Date.now()
    }
    const r = open.target?.isConnected ? open.target.getBoundingClientRect() : null
    const b = open.balloon.getBoundingClientRect()
    let key = 'none'
    let spec = null
    let pos = null
    if (r) {
      spec = { left: r.left - FRAME, top: r.top - FRAME, width: r.width + 2 * FRAME, height: r.height + 2 * FRAME }
      const below = spec.top + spec.height + GAP
      const above = spec.top - GAP - b.height
      const fitsBelow = below + b.height <= innerHeight - GAP
      const top = fitsBelow || above < GAP ? clamp(below, GAP, Math.max(GAP, innerHeight - b.height - GAP)) : above
      const left = clamp(r.left, GAP, Math.max(GAP, innerWidth - b.width - GAP))
      pos = { left, top }
      key = `${spec.left},${spec.top},${spec.width},${spec.height},${left},${top}`
    }
    return () => {
      if (current !== open || key === open.drawn) return
      open.drawn = key
      frame.draw(spec ? [spec] : [])
      // Sem o elemento, o balão fica onde estava: o dev ainda pode responder.
      if (pos) Object.assign(open.balloon.style, { left: `${pos.left}px`, top: `${pos.top}px` })
    }
  }

  /** Lança na hora (`bad-args`/`not-found`) sem abrir nada: a ponte só avisa o scanner se o Destaque abriu. */
  function ask(args: unknown): Promise<HighlightAnswer> {
    const parsed = parse(args)
    if (!parsed) throw new Error('bad-args')
    const find = finder(parsed.target)
    const target = find()
    if (!target) throw new Error('not-found')
    current?.finish('substituído')

    return new Promise<HighlightAnswer>((resolve) => {
      const answer = (a: HighlightAnswer) => () => open.finish(a)
      const yes = el('button', { type: 'button', className: 'pxa-primary', textContent: m('yes'), onclick: answer('sim') })
      const no = el('button', { type: 'button', textContent: m('no'), onclick: answer('não') })
      const balloon = el(
        'section',
        { className: 'pxa-ask' },
        el('header', { className: 'pxa-ask-head', textContent: m('heading') }),
        el('p', { className: 'pxa-ask-msg', textContent: truncate(parsed.message) }),
        el('footer', {}, yes, no),
      )
      balloon.setAttribute('role', 'alertdialog')
      balloon.setAttribute('aria-label', m('label'))
      ui.layer.append(balloon)

      const releaseKeys = captureKeys((ev) => (ev.key === 'Escape' ? answer('dispensado') : undefined))
      const onPageHide = answer('dispensado')
      window.addEventListener('pagehide', onPageHide, { capture: true })
      const timer = setTimeout(answer('sem resposta'), HIGHLIGHT_TIMEOUT_MS)

      const open: Open = {
        target,
        find,
        foundAt: Date.now(),
        balloon,
        drawn: '',
        finish(a) {
          if (current !== open) return
          current = null
          clearTimeout(timer)
          releaseKeys()
          window.removeEventListener('pagehide', onPageHide, { capture: true })
          balloon.remove()
          frame.clear()
          resolve(a)
        },
      }
      current = open
      target.scrollIntoView({ block: 'center', inline: 'nearest' })
      measure()()
      yes.focus({ preventScroll: true })
    })
  }

  return {
    ask,
    measure,
    dismiss: () => current?.finish('dispensado'),
  }
}
