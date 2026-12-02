/**
 * Prévia de CSS ao vivo: uma folha construída por aba em `document.adoptedStyleSheets`.
 * Nada entra no DOM (sem `<style>`, sem atributo `style`) e não usa `@layer` (perde para o
 * CSS da página fora de camada). Spike: atribuição direta funciona no Chrome e no Firefox
 * sob qualquer CSP, sem truque de Xray.
 */

export interface KeptPreview {
  label: string
  annotationId?: string
  selector?: string
}

export interface PreviewSheet {
  /** Aplica (ou troca) o CSS; cria a folha na primeira vez. Descarta a Prévia mantida anterior. */
  show(css: string): void
  /** Tira a folha da página e esquece a Prévia mantida. */
  clear(): void
  /** Marca o CSS atual como Prévia mantida (continua aplicada). Sem folha ativa, não faz nada. */
  keep(info: KeptPreview): void
  /** Recoloca a folha no fim se a página reatribuiu `adoptedStyleSheets`. Barato: roda a cada frame. */
  ensure(): void
  kept(): KeptPreview | null
  active(): boolean
  /** Avisa quando a Prévia mantida muda (keep, clear ou show que a descarta); devolve a remoção. */
  onChange(listener: () => void): () => void
}

export function createPreviewSheet(doc: Document = document): PreviewSheet {
  let sheet: CSSStyleSheet | null = null
  let isActive = false
  let keptInfo: KeptPreview | null = null
  const listeners = new Set<() => void>()
  const setKept = (info: KeptPreview | null) => {
    if (keptInfo === null && info === null) return
    keptInfo = info
    listeners.forEach((l) => l())
  }

  const attached = () => sheet !== null && doc.adoptedStyleSheets.includes(sheet)
  const append = () => {
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet!]
  }

  return {
    show(css) {
      sheet ??= new CSSStyleSheet()
      sheet.replaceSync(css)
      isActive = true
      if (!attached()) append()
      setKept(null)
    },
    clear() {
      if (sheet && attached()) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet)
      isActive = false
      setKept(null)
    },
    keep(info) {
      if (!isActive) return
      setKept({ ...info })
    },
    ensure() {
      if (isActive && !attached()) append()
    },
    kept: () => (keptInfo ? { ...keptInfo } : null),
    active: () => isActive,
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
