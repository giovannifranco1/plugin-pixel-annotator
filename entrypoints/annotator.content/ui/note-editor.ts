import type { UiHost } from './host'
import { el } from './dom'
import { pixelIcon, SPARKLE } from './icons'
import type { PageError } from '@/lib/types'
import { errorCountLabel, errorText } from '@/lib/error-log'
import { defineMessages } from '@/lib/i18n'

const m = defineMessages({
  removeErrorTitle: 'Remove error',
  removeError: (n: number) => `Remove error ${n}`,
  placeholder: 'What should change here?',
  noteLabel: 'Annotation note',
  cancel: 'Cancel',
  hint: 'Enter saves · Esc cancels',
  genOnTitle: 'Generates variants when sent to Claude — click to turn off',
  genOffTitle: 'Generate variants when sent to Claude',
  gen: 'Generate variants',
  save: 'Save',
}, {
  removeErrorTitle: 'Remover erro',
  removeError: (n) => `Remover erro ${n}`,
  placeholder: 'O que ajustar aqui?',
  noteLabel: 'Nota da anotação',
  cancel: 'Cancelar',
  hint: 'Enter salva · Esc cancela',
  genOnTitle: 'Gera variantes ao mandar pro Claude — clique para desligar',
  genOffTitle: 'Gerar variantes ao mandar pro Claude',
  gen: 'Gerar variantes',
  save: 'Salvar',
})

export interface EditorOptions {
  anchor: DOMRect
  initial?: string
  /** AJUS-01: texto de apoio no campo vazio (padrão "O que ajustar aqui?"). */
  placeholder?: string
  /** Erros de console/rede do momento (ERRO-04); a Promise é o pedido ao probe em andamento. */
  errors?: readonly PageError[] | Promise<readonly PageError[]>
  /** GERA-03: com a opção, o brilho no canto do campo liga/desliga "Gerar variantes" (só no modo Claude MCP). */
  variants?: { on: boolean }
  /** `errors` = os que sobraram, só quando a opção `errors` foi passada; `variants` só quando a opção `variants` foi passada. */
  onSave(note: string, errors?: PageError[], variants?: boolean): void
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
        const remove = el('button', { type: 'button', className: 'pxa-icon', textContent: '✕', title: m('removeErrorTitle'), onclick: () => { list = list.filter((_, j) => j !== i); render() } })
        remove.setAttribute('aria-label', m('removeError')(i + 1))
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

/** Altura aproximada do editor, para abrir acima do elemento quando não cabe embaixo. */
const EDITOR_H = 130

/** Campo de nota junto ao elemento. Enter salva, Shift+Enter quebra linha, Esc cancela (ANOT-05/06, PAIN-03). */
export function openNoteEditor(ui: UiHost, opts: EditorOptions): { close(): void } {
  const ta = el('textarea', { value: opts.initial ?? '', rows: 3, placeholder: opts.placeholder ?? m('placeholder') })
  ta.setAttribute('aria-label', m('noteLabel'))
  const cancel = el('button', { type: 'button', textContent: m('cancel') })
  const hint = el('span', { className: 'pxa-hint', textContent: m('hint') })
  // GERA-03: brilho no canto superior direito do campo; ligado (rosa), a anotação salva pedindo variantes.
  let wants = opts.variants?.on ?? false
  const gen = opts.variants ? el('button', { type: 'button', className: 'pxa-icon pxa-note-gen' }, pixelIcon(SPARKLE)) : null
  const paintGen = () => {
    if (!gen) return
    gen.setAttribute('aria-pressed', String(wants))
    gen.title = wants ? m('genOnTitle') : m('genOffTitle')
  }
  if (gen) {
    gen.setAttribute('aria-label', m('gen'))
    gen.addEventListener('click', () => { wants = !wants; paintGen(); ta.focus() })
    paintGen()
  }
  const form = el(
    'form',
    { className: 'pxa-editor' },
    el('div', { className: gen ? 'pxa-note-field pxa-note-field--gen' : 'pxa-note-field' }, ta, ...(gen ? [gen] : [])),
    hint,
    cancel,
    el('button', { type: 'submit', textContent: m('save') }),
  )

  const vw = window.innerWidth
  const vh = window.innerHeight
  const below = opts.anchor.bottom + 8
  const top = below + EDITOR_H > vh ? Math.max(8, opts.anchor.top - EDITOR_H - 8) : below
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
      const kept = opts.errors === undefined ? undefined : errors.get()
      if (opts.variants) opts.onSave(note, kept, wants)
      else opts.onSave(note, kept)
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
