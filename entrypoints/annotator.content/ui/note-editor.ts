import type { UiHost } from './host'
import { el, toggleGroup } from './dom'
import { VARIANT_COUNTS, type PageError, type VariantCount } from '@/lib/types'
import { errorCountLabel, errorText } from '@/lib/error-log'

export interface EditorOptions {
  anchor: DOMRect
  initial?: string
  /** Erros de console/rede do momento (ERRO-04); a Promise é o pedido ao probe em andamento. */
  errors?: readonly PageError[] | Promise<readonly PageError[]>
  /** Quantas variantes pedir ao Claude (QTDE-01): mostra o seletor [1]–[4] começando nesse valor. */
  variants?: VariantCount
  /**
   * `errors` = os que sobraram, só quando a opção `errors` foi passada; `variants` = a quantidade
   * marcada, só quando a opção `variants` foi passada.
   */
  onSave(note: string, errors?: PageError[], variants?: VariantCount): void
  onCancel(): void
}

/** Lista de erros removíveis do editor. Some quando não sobra nenhum. */
function createErrorList(form: HTMLElement, before: Node) {
  let list: PageError[] = []
  const box = el('div', { className: 'pxa-errors' })
  function render() {
    if (list.length === 0) return box.remove()
    box.replaceChildren(
      el('span', { className: 'pxa-errors-title', textContent: errorCountLabel(list.length) }),
      el('ul', {}, ...list.map((e, i) => {
        const remove = el('button', { type: 'button', className: 'pxa-icon', textContent: '✕', title: 'Remover erro', onclick: () => { list = list.filter((_, j) => j !== i); render() } })
        remove.setAttribute('aria-label', `Remover erro ${i + 1}`)
        return el('li', {}, el('span', { textContent: errorText(e), title: errorText(e) }), remove)
      })),
    )
    if (!box.isConnected) form.insertBefore(box, before)
  }
  return {
    set(errors: readonly PageError[]) { list = [...errors]; render() },
    get: () => list,
  }
}

/** Seletor segmentado **Variantes [1][2][3][4]** (QTDE-01): botões pixel com `aria-pressed`. */
function createVariantCount(initial: VariantCount) {
  let value = initial
  const segmented = toggleGroup(
    VARIANT_COUNTS.map((n) => {
      const b = el('button', { textContent: String(n), title: `Pedir ${n} ${n === 1 ? 'variante' : 'variantes'} ao Claude` })
      b.setAttribute('aria-pressed', String(n === initial))
      return [b, () => { value = n }]
    }),
    'pxa-segmented',
  )
  const group = el('div', { className: 'pxa-variant-count' }, el('span', { textContent: 'Variantes' }), segmented)
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', 'Variantes')
  return { node: group, get: () => value }
}

/** Altura aproximada do editor, para abrir acima do elemento quando não cabe embaixo. */
const EDITOR_H = 130
const VARIANTS_ROW_H = 34

/** Campo de nota junto ao elemento. Enter salva, Shift+Enter quebra linha, Esc cancela (ANOT-05/06, PAIN-03). */
export function openNoteEditor(ui: UiHost, opts: EditorOptions): { close(): void } {
  const ta = el('textarea', { value: opts.initial ?? '', rows: 3, placeholder: 'O que ajustar aqui?' })
  ta.setAttribute('aria-label', 'Nota da anotação')
  const cancel = el('button', { type: 'button', textContent: 'Cancelar' })
  const hint = el('span', { className: 'pxa-hint', textContent: 'Enter salva · Esc cancela' })
  const count = opts.variants === undefined ? null : createVariantCount(opts.variants)
  const form = el(
    'form',
    { className: 'pxa-editor' },
    ta,
    ...(count ? [count.node] : []),
    hint,
    cancel,
    el('button', { type: 'submit', textContent: 'Salvar' }),
  )

  const vw = window.innerWidth
  const vh = window.innerHeight
  const below = opts.anchor.bottom + 8
  const height = EDITOR_H + (count ? VARIANTS_ROW_H : 0)
  const top = below + height > vh ? Math.max(8, opts.anchor.top - height - 8) : below
  const left = Math.max(8, Math.min(opts.anchor.left, vw - 336))
  Object.assign(form.style, { left: `${left}px`, top: `${top}px` })
  ui.layer.append(form)

  let closed = false
  let saving = false
  const errors = createErrorList(form, hint)
  // O probe responde em até 300ms; quem salvar antes disso espera a lista chegar (não perde os erros).
  let pending: Promise<void> | null = null
  if (opts.errors instanceof Promise) pending = opts.errors.then((list) => { if (!closed) errors.set(list) }, () => undefined)
  else if (opts.errors) errors.set(opts.errors)

  const close = () => {
    closed = true
    form.remove()
  }
  const submit = () => {
    const note = ta.value.trim()
    if (!note || saving) return // ANOT-06
    const finish = () => {
      if (closed) return // cancelado enquanto esperava o probe
      close()
      opts.onSave(note, opts.errors === undefined ? undefined : errors.get(), count?.get())
    }
    if (!pending) return finish()
    saving = true
    void pending.then(finish)
  }
  const doCancel = () => {
    close()
    opts.onCancel()
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    submit()
  })
  cancel.addEventListener('click', doCancel)
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation() // atalhos da página não disparam enquanto digita
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      doCancel()
    }
  })
  queueMicrotask(() => { if (!closed) ta.focus() })
  return { close }
}
