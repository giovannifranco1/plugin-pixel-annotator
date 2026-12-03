import type { UiHost } from './host'
import { el } from './dom'

/** Botão no toast (ENVI-04: "Copiar pedido" quando a Ponte não está conectada). Fecha o toast ao clicar. */
export interface ToastAction {
  label: string
  run(): void
}

export function showToast(ui: UiHost, text: string, ms = 2500, action?: ToastAction): void {
  ui.root.querySelector('.pxa-toast')?.remove()
  const toast = el('div', { className: action ? 'pxa-toast pxa-toast--action' : 'pxa-toast' }, el('span', { textContent: text }))
  if (action) {
    toast.append(el('button', { type: 'button', textContent: action.label, onclick: () => { toast.remove(); action.run() } }))
  }
  toast.setAttribute('role', 'status')
  ui.layer.append(toast)
  setTimeout(() => toast.remove(), ms)
}
