/** Cria um elemento com propriedades e filhos. Usado por toda a UI do PxA. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

/**
 * Atalhos de um modal na captura em `window`: a página não vê a tecla (Espaço não rola, Esc não fecha
 * o modal dela). `pick` escolhe a ação da tecla; sem ação, a tecla segue normal. Devolve o desligador.
 */
export function captureKeys(pick: (ev: KeyboardEvent) => (() => void) | undefined): () => void {
  const onKey = (ev: KeyboardEvent) => {
    const action = pick(ev)
    if (!action) return
    ev.preventDefault()
    ev.stopImmediatePropagation()
    action()
  }
  window.addEventListener('keydown', onKey, { capture: true })
  return () => window.removeEventListener('keydown', onKey, { capture: true })
}

/** Teclas que não saem de uma janela do PxA: digitar nos campos dela não chega aos atalhos da página. */
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'] as const

/**
 * Para na bolha as teclas vindas de dentro de `box`. Atalhos do `captureKeys` (captura em `window`) já
 * agiram antes; o resto fica longe dos atalhos da página.
 */
export function trapKeys(box: HTMLElement): void {
  for (const type of KEY_EVENTS) box.addEventListener(type, (e) => e.stopPropagation())
}

/**
 * Grupo de botões alternáveis (ferramenta, cor, quantidade): o clique roda a escolha do botão e só ele
 * fica com `aria-pressed="true"`. O estado inicial de `aria-pressed` é de quem cria os botões.
 */
export function toggleGroup(buttons: Array<[HTMLButtonElement, () => void]>, className = 'pxa-draw-group'): HTMLElement {
  for (const [b, pick] of buttons) {
    b.type = 'button'
    b.onclick = () => {
      pick()
      for (const [other] of buttons) other.setAttribute('aria-pressed', String(other === b))
    }
  }
  return el('div', { className }, ...buttons.map(([b]) => b))
}
