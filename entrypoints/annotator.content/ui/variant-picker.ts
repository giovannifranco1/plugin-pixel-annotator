import { VARIANTS_TIMEOUT_MS, type PreviewAnswer, type VariantsAnswer } from '@/lib/bridge-protocol'
import { MESSAGE_MAX } from '@/lib/css-guard'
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
  /** Variante que o Claude recomenda (RECO-01): badge Recomendado e já abre aplicada. */
  recommended?: number
  /** Número da anotação, no título (FILA-01: com várias na fila, o dev sabe de qual é). */
  number?: number
}

/** FILA-01: avisos de quando a rodada aparece (o scanner para) ou espera na fila (selo "na fila"). */
export interface VariantsHooks {
  onOpen?: () => void
  onQueue?: () => void
}

export interface VariantPicker {
  /** Modo `preview` (PREV-01/02): aplica o CSS e espera OK / Cancelar / Ajustar… (PREV-07: eram Manter / Desfazer). O pedido já vem validado. */
  preview(target: Element, args: PreviewRequest): Promise<PreviewAnswer>
  /**
   * Modo `variants` (VARI-01..08, RECO-01): cartões A–D, a recomendada (ou A) aplicada, espera Original / Regerar /
   * Cancelar / Escolher. Com outra rodada aberta, entra na fila e abre quando ela terminar (FILA-01).
   */
  variants(target: Element, args: VariantsPickerArgs, hooks?: VariantsHooks): Promise<VariantsAnswer>
  /** Fecha o Seletor aberto e a fila como `dispensado` (pagehide, desligar o PxA). */
  dismiss(): void
  isOpen(): boolean
}

type End = 'sem resposta' | 'dispensado' | 'substituído'
type Finish<A> = (answer: A, keep?: KeptPreview) => void
interface Mounted {
  nodes: Node[]
  focus: HTMLElement
  /** Vista antes do Esc da sessão: pode tomar o Esc (Voltar da confirmação). */
  keys?: (ev: KeyboardEvent) => (() => void) | undefined
  /** × e Esc: sem isto, fecham na hora como `dispensado`; com isto, o modo decide (SAIR-01 pede confirmação). */
  close?: () => void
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

/** Botão que abre um campo de texto com Enviar (Ajustar…). Texto vazio não envia. */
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
 * o novo devolve `substituído` ao anterior, exceto rodada de variantes com outra aberta, que entra na fila
 * (FILA-01). Só a resposta "manter"/"escolhida" deixa o CSS na página.
 * Rótulo, porquê, mensagem e textos digitados entram só como texto.
 */
export function createVariantPicker(ui: UiHost, sheet: PreviewSheet): VariantPicker {
  let current: { end(e: End): void; close(): void; variants: boolean } | null = null
  /** FILA-01: rodadas esperando a vez, e quantas do lote já passaram (para o "2 de 3"). */
  const queue: Array<{ target: Element; args: VariantsPickerArgs; hooks: VariantsHooks; resolve: (a: VariantsAnswer) => void }> = []
  let done = 0

  const title = el('span', { className: 'pxa-variants-title' })
  const counter = el('span', { className: 'pxa-variants-queue' })
  const close = el('button', { type: 'button', className: 'pxa-icon pxa-head-btn', textContent: '×', onclick: () => current?.close() })
  close.setAttribute('aria-label', 'Fechar seletor de variantes')
  const header = el('header', {}, title, counter, close)
  const body = el('div', { className: 'pxa-variants-body' })
  const box = el('section', { className: 'pxa-window pxa-variants' }, header, body)
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Seletor de variantes')
  box.style.display = 'none'
  trapKeys(box) // digitar no Ajustar… não chega aos atalhos da página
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

  function showCounter() {
    const total = done + 1 + queue.length
    counter.textContent = current?.variants && total > 1 ? `${done + 1} de ${total}` : ''
  }

  /** Próxima da fila, quando nada está aberto; fila vazia fecha o lote. */
  function next() {
    if (current) return
    const item = queue.shift()
    if (!item) {
      done = 0
      return
    }
    done++
    item.hooks.onOpen?.()
    void openVariants(item.target, item.args).then(item.resolve)
  }

  function session<A>(target: Element, heading: string, mount: (finish: Finish<A>) => Mounted, ended: (e: End) => A, variants = false): Promise<A> {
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
        queueMicrotask(next) // depois da resposta: a anterior chega ao Claude antes de a próxima abrir
      }
      const self = { end: (e: End) => finish(ended(e)), close: () => self.end('dispensado'), variants }
      current = self
      const timer = setTimeout(() => self.end('sem resposta'), VARIANTS_TIMEOUT_MS)
      window.addEventListener('pagehide', onPageHide, { capture: true })

      title.textContent = heading
      showCounter()
      const mounted = mount(finish)
      if (mounted.close) self.close = mounted.close
      body.replaceChildren(...mounted.nodes)
      releaseKeys = captureKeys((ev) => mounted.keys?.(ev) ?? (ev.key === 'Escape' ? self.close : undefined))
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
        // PREV-07: Cancelar (era Desfazer) à esquerda e OK (era Manter) no canto direito. A resposta ao Claude segue manter/desfazer.
        const keep = button('OK', () => finish('manter', { label: 'Prévia', annotationId, selector }), 'pxa-primary pxa-variant-choose')
        const adjust = composer('Ajustar…', MESSAGE_MAX, 'O que ajustar?', (text) => finish({ ajustar: text }))
        const actions = el('footer', { className: 'pxa-variant-actions' }, button('Cancelar', () => finish('desfazer')), adjust.toggle, keep)
        return { nodes: [card, actions, adjust.form], focus: keep }
      },
      (e) => e,
    )
  }

  function variants(target: Element, args: VariantsPickerArgs, hooks: VariantsHooks = {}): Promise<VariantsAnswer> {
    // FILA-01: rodada aberta (ou outras já esperando) → espera a vez em vez de substituir.
    if (current?.variants || queue.length > 0) {
      return new Promise((resolve) => {
        queue.push({ target, args, hooks, resolve })
        hooks.onQueue?.()
        showCounter()
      })
    }
    done = 0
    hooks.onOpen?.()
    return openVariants(target, args)
  }

  function openVariants(target: Element, args: VariantsPickerArgs): Promise<VariantsAnswer> {
    const list = args.variants.slice(0, MAX_VARIANTS)
    return session<VariantsAnswer>(
      target,
      args.number === undefined ? 'Escolha seu power-up' : `Escolha seu power-up · #${args.number}`,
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
          if (i === args.recommended) {
            card.append(el('span', { className: 'pxa-variant-badge', textContent: 'Recomendado' }))
            card.classList.add('pxa-variant-card--recommended')
            card.setAttribute('aria-label', `${variantLetter(i)}: ${v.label} (recomendada pelo Claude)`)
          }
          return card
        })
        const original = button('Original', () => select(null), 'pxa-variant-original')
        original.title = 'Tecla 0: a página sem o CSS do Claude'
        // VARI-08: Escolher fica à direita; com Original selecionado, escolher é ficar com o original (`nenhuma`).
        const choose = button('Escolher', () => pick(), 'pxa-primary pxa-variant-choose')
        const n = args.requested > 1 ? args.requested : list.length // GERA-01: sem pedido do dev, Regerar pede outras tantas
        const regen = button('Regerar', () => ask(`Pedir ${n} ${n === 1 ? 'variante nova' : 'variantes novas'} ao Claude?`, () => finish({ kind: 'regerar' })))
        regen.title = `Pede ao Claude outras ${n} (estas somem)`
        const hint = el('p', { className: 'pxa-variant-hint', textContent: `1–${list.length} troca · 0 original · Enter escolhe` })
        const cancel = button('Cancelar', () => exit())
        const actions = el('footer', { className: 'pxa-variant-actions' }, original, regen, cancel, choose)
        const exit = () => ask('Fechar sem escolher?', () => finish({ kind: 'dispensado' }))

        // SAIR-01: toda saída pede confirmação, porque não dá para voltar a esta tela.
        const question = el('strong', { className: 'pxa-variant-confirm-text' })
        const confirmBtn = button('Confirmar', () => pending?.(), 'pxa-primary')
        const confirm = el(
          'div',
          { className: 'pxa-variant-confirm', hidden: true },
          question,
          el('p', { className: 'pxa-variant-hint', textContent: 'Não dá para voltar a esta tela.' }),
          el('footer', { className: 'pxa-variant-actions' }, confirmBtn, button('Voltar', () => back())),
        )
        let pending: (() => void) | null = null
        function ask(text: string, go: () => void) {
          pending = go
          question.textContent = text
          for (const node of [actions, hint]) node.hidden = true
          confirm.hidden = false
          confirmBtn.focus({ preventScroll: true })
        }
        function back() {
          pending = null
          question.textContent = ''
          confirm.hidden = true
          actions.hidden = hint.hidden = false
          choose.focus({ preventScroll: true })
        }

        function select(i: number | null) {
          active = i
          if (i === null) sheet.clear()
          else sheet.show(list[i]!.css)
          cards.forEach((c, j) => c.setAttribute('aria-pressed', String(j === i)))
          original.setAttribute('aria-pressed', String(i === null))
        }
        function pick() {
          if (active === null) return ask('Ficar com o original?', () => finish({ kind: 'nenhuma' }))
          const i = active
          ask(`Escolher ${variantLetter(i)} — "${list[i]!.label}"?`, () => finish({ kind: 'escolhida', index: i }, { label: list[i]!.label, annotationId: args.annotationId }))
        }
        select(args.recommended ?? 0)

        const nodes: Node[] = []
        if (args.requested > 1 && list.length !== args.requested) nodes.push(el('p', { className: 'pxa-variant-asked', textContent: `o dev pediu ${args.requested}` }))
        nodes.push(el('div', { className: 'pxa-variant-cards' }, ...cards), hint, actions, confirm)
        const onButton = (ev: KeyboardEvent) => ev.composedPath()[0] instanceof HTMLButtonElement
        return {
          nodes,
          focus: choose,
          close: exit,
          keys(ev) {
            if (pending) {
              // Confirmando: Esc volta, Enter confirma (num botão, é o clique dele), as teclas de troca ficam paradas.
              if (ev.key === 'Escape') return back
              if (ev.key === 'Enter') return onButton(ev) ? undefined : pending
              return VARIANT_KEY.test(ev.key) || ev.key === '0' ? () => {} : undefined
            }
            if (typing(ev)) return undefined
            if (ev.key === '0') return () => select(null)
            const k = Number(ev.key)
            if (VARIANT_KEY.test(ev.key) && k <= list.length) return () => select(k - 1)
            if (ev.key !== 'Enter') return undefined
            // Enter num botão de ação é o clique dele; no cartão ou fora, escolhe a atual (com confirmação).
            const t = ev.composedPath()[0]
            if (t instanceof HTMLButtonElement && !t.classList.contains('pxa-variant-card')) return undefined
            return pick
          },
        }
      },
      (kind) => ({ kind }),
      true,
    )
  }

  return {
    preview,
    variants,
    dismiss: () => {
      for (const item of queue.splice(0)) item.resolve({ kind: 'dispensado' })
      current?.end('dispensado')
    },
    isOpen: () => current !== null,
  }
}
