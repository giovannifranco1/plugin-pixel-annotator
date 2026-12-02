import { VARIANTS_TIMEOUT_MS, type PreviewAnswer, type VariantsAnswer } from '@/lib/bridge-protocol'
import { MESSAGE_MAX, MIX_MAX } from '@/lib/css-guard'
import { clamp, variantLetter } from '@/lib/format'
import { MAX_VARIANTS, type Variant } from '@/lib/types'
import type { PreviewRequest } from '../bridge-link'
import type { KeptPreview, PreviewSheet } from '../preview-sheet'
import { captureKeys, el, trapKeys } from './dom'
import { makeDraggable } from './draggable'
import type { UiHost } from './host'

export interface VariantsPickerArgs {
  variants: Variant[]
  /** Quantas o dev pediu (VARI-07). */
  requested: number
  /** Anotação da Rodada: alvo da Prévia mantida pela escolhida (PREV-05). */
  annotationId?: string
}

export interface VariantPicker {
  /** Modo `preview` (PREV-01/02): aplica o CSS e espera Manter / Desfazer / Ajustar…. O pedido já vem validado. */
  preview(target: Element, args: PreviewRequest): Promise<PreviewAnswer>
  /** Modo `variants` (VARI-01..07): cartões A–D, A aplicada, espera Escolher / Nenhuma / Misturar…. */
  variants(target: Element, args: VariantsPickerArgs): Promise<VariantsAnswer>
  /** Fecha o Seletor aberto como `dispensado` (pagehide, desligar o PxA). */
  dismiss(): void
  isOpen(): boolean
}

type End = 'sem resposta' | 'dispensado' | 'substituído'
type Finish<A> = (answer: A, keep?: KeptPreview) => void
interface Mounted {
  nodes: Node[]
  focus: HTMLElement
  keys?: (ev: KeyboardEvent) => (() => void) | undefined
}

/** Folga entre a janela e o elemento, e da janela até a borda da tela (a mesma do `.pxa-window`). */
const GAP = 12
/** Tecla de cada variante: `1` a `MAX_VARIANTS`. */
const VARIANT_KEY = new RegExp(`^[1-${MAX_VARIANTS}]$`)

/** A tecla veio de um campo de texto (nosso ou da página)? Aí `1`–`4`/`0`/Enter são do campo (VARI-02). */
function typing(ev: KeyboardEvent): boolean {
  const t = ev.composedPath()[0]
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
}

const button = (text: string, onclick: () => void, className = '') => el('button', { type: 'button', className, textContent: text, onclick })

/** Botão que abre um campo de texto com Enviar (Ajustar…, Misturar…). Texto vazio não envia. */
function composer(label: string, max: number, placeholder: string, send: (text: string) => void) {
  const field = el('textarea', { maxLength: max, rows: 3, placeholder })
  field.setAttribute('aria-label', placeholder)
  const submit = () => {
    const text = field.value.trim() // `maxLength` já limita o que se digita
    if (text) send(text)
  }
  const form = el('div', { className: 'pxa-variant-compose', hidden: true }, field, button('Enviar', submit, 'pxa-primary'))
  const toggle = button(label, () => {
    form.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    field.focus()
  })
  toggle.setAttribute('aria-expanded', 'false')
  return { toggle, form }
}

/**
 * Seletor de variantes (PREV-01/02, VARI-01..08, SEGC-04): janela `.pxa-window` arrastável no shadow
 * root do PxA, aberta fora do retângulo do elemento quando cabe. Um pedido por vez, como o Destaque:
 * o novo devolve `substituído` ao anterior. Só a resposta "manter"/"escolhida" deixa o CSS na página.
 * Rótulo, porquê, mensagem e textos digitados entram só como texto.
 */
export function createVariantPicker(ui: UiHost, sheet: PreviewSheet): VariantPicker {
  let current: { end(e: End): void } | null = null

  const title = el('span', { className: 'pxa-variants-title' })
  const close = el('button', { type: 'button', className: 'pxa-icon pxa-head-btn', textContent: '×', onclick: () => current?.end('dispensado') })
  close.setAttribute('aria-label', 'Fechar seletor de variantes')
  const header = el('header', {}, title, close)
  const body = el('div', { className: 'pxa-variants-body' })
  const box = el('section', { className: 'pxa-window pxa-variants' }, header, body)
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Seletor de variantes')
  box.style.display = 'none'
  trapKeys(box) // digitar no Ajustar…/Misturar… não chega aos atalhos da página
  ui.layer.append(box)
  makeDraggable(box, header)

  /** VARI-08: à direita, à esquerda, abaixo ou acima do elemento; sem espaço, canto inferior direito. */
  function place(target: Element) {
    const r = target.getBoundingClientRect()
    const b = box.getBoundingClientRect()
    const maxLeft = innerWidth - b.width - GAP
    const maxTop = innerHeight - b.height - GAP
    const top = clamp(r.top, GAP, maxTop)
    const left = clamp(r.left, GAP, maxLeft)
    const spots: Array<[number, number] | null> = [
      r.right + GAP <= maxLeft ? [r.right + GAP, top] : null,
      r.left - GAP - b.width >= GAP ? [r.left - GAP - b.width, top] : null,
      r.bottom + GAP <= maxTop ? [left, r.bottom + GAP] : null,
      r.top - GAP - b.height >= GAP ? [left, r.top - GAP - b.height] : null,
    ]
    const [x, y] = spots.find((s) => s !== null) ?? [Math.max(GAP, maxLeft), Math.max(GAP, maxTop)]
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' })
  }

  function session<A>(target: Element, heading: string, mount: (finish: Finish<A>) => Mounted, ended: (e: End) => A): Promise<A> {
    current?.end('substituído')
    return new Promise<A>((resolve) => {
      let releaseKeys = () => {}
      const onPageHide = () => self.end('dispensado')
      const finish: Finish<A> = (answer, keep) => {
        if (current !== self) return
        current = null
        clearTimeout(timer)
        releaseKeys()
        window.removeEventListener('pagehide', onPageHide, { capture: true })
        if (keep) sheet.keep(keep)
        else sheet.clear()
        box.style.display = 'none'
        body.replaceChildren()
        resolve(answer)
      }
      const self = { end: (e: End) => finish(ended(e)) }
      current = self
      const timer = setTimeout(() => self.end('sem resposta'), VARIANTS_TIMEOUT_MS)
      window.addEventListener('pagehide', onPageHide, { capture: true })

      title.textContent = heading
      const mounted = mount(finish)
      body.replaceChildren(...mounted.nodes)
      releaseKeys = captureKeys((ev) => (ev.key === 'Escape' ? () => self.end('dispensado') : mounted.keys?.(ev)))
      target.scrollIntoView({ block: 'center', inline: 'nearest' })
      box.style.display = 'flex'
      place(target)
      mounted.focus.focus({ preventScroll: true })
    })
  }

  function preview(target: Element, args: PreviewRequest): Promise<PreviewAnswer> {
    return session<PreviewAnswer>(
      target,
      'Prévia do Claude',
      (finish) => {
        sheet.show(args.css)
        const card = el(
          'div',
          { className: 'pxa-variant-card pxa-variant-solo' },
          el('span', { className: 'pxa-variant-letter', textContent: '★' }),
          el('p', { className: 'pxa-variant-msg', textContent: args.message }),
        )
        const { annotationId, selector } = args
        const keep = button('Manter', () => finish('manter', { label: 'Prévia', annotationId, selector }), 'pxa-primary')
        const adjust = composer('Ajustar…', MESSAGE_MAX, 'O que ajustar?', (text) => finish({ ajustar: text }))
        const actions = el('footer', { className: 'pxa-variant-actions' }, keep, button('Desfazer', () => finish('desfazer')), adjust.toggle)
        return { nodes: [card, actions, adjust.form], focus: keep }
      },
      (e) => e,
    )
  }

  function variants(target: Element, args: VariantsPickerArgs): Promise<VariantsAnswer> {
    const list = args.variants.slice(0, MAX_VARIANTS)
    return session<VariantsAnswer>(
      target,
      'Escolha seu power-up',
      (finish) => {
        let active: number | null = null
        const cards = list.map((v, i) => {
          const card = el(
            'button',
            { type: 'button', className: 'pxa-variant-card', onclick: () => select(i) },
            el('span', { className: 'pxa-variant-letter', textContent: variantLetter(i) }),
            el('strong', { className: 'pxa-variant-label', textContent: v.label }),
            el('span', { className: 'pxa-variant-why', textContent: v.why }),
          )
          card.title = `Tecla ${i + 1}`
          return card
        })
        const original = button('Original', () => select(null), 'pxa-variant-original')
        original.title = 'Tecla 0: a página sem o CSS do Claude'
        const choose = button('Escolher', () => pick(), 'pxa-primary')
        const mix = composer('Misturar…', MIX_MAX, 'Como misturar?', (text) => finish({ kind: 'misturar', text }))

        function select(i: number | null) {
          active = i
          if (i === null) sheet.clear()
          else sheet.show(list[i]!.css)
          cards.forEach((c, j) => c.setAttribute('aria-pressed', String(j === i)))
          original.setAttribute('aria-pressed', String(i === null))
          choose.disabled = i === null
        }
        function pick() {
          if (active === null) return
          finish({ kind: 'escolhida', index: active }, { label: list[active]!.label, annotationId: args.annotationId })
        }
        select(0)

        const nodes: Node[] = []
        if (list.length !== args.requested) nodes.push(el('p', { className: 'pxa-variant-asked', textContent: `o dev pediu ${args.requested}` }))
        nodes.push(
          el('div', { className: 'pxa-variant-cards' }, ...cards),
          el('p', { className: 'pxa-variant-hint', textContent: `1–${list.length} troca · 0 original · Enter escolhe` }),
          el('footer', { className: 'pxa-variant-actions' }, choose, original, button('Nenhuma', () => finish({ kind: 'nenhuma' })), mix.toggle),
          mix.form,
        )
        return {
          nodes,
          focus: choose,
          keys(ev) {
            if (typing(ev)) return undefined
            if (ev.key === '0') return () => select(null)
            const n = Number(ev.key)
            if (VARIANT_KEY.test(ev.key) && n <= list.length) return () => select(n - 1)
            if (ev.key !== 'Enter' || active === null) return undefined
            // Enter num botão de ação é o clique dele; no cartão ou fora, escolhe a atual.
            const t = ev.composedPath()[0]
            if (t instanceof HTMLButtonElement && !t.classList.contains('pxa-variant-card')) return undefined
            return pick
          },
        }
      },
      (kind) => ({ kind }),
    )
  }

  return {
    preview,
    variants,
    dismiss: () => current?.end('dispensado'),
    isOpen: () => current !== null,
  }
}
