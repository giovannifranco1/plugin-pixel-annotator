/** De quanto em quanto tempo o content script confere se a extensão ainda é a dele (VIVA-02). */
export const ORPHAN_CHECK_MS = 2000

/**
 * Recarregar ou atualizar a extensão com a aba aberta deixa este script órfão: o runtime some, nenhuma
 * mensagem sai nem chega, mas a UI e os listeners na página continuam. O vigia percebe e chama `onOrphan`
 * uma vez, para o script sair da página e a injeção nova assumir. Devolve o desfazer.
 */
export function watchOrphan(isAlive: () => boolean, onOrphan: () => void): () => void {
  const timer = setInterval(() => {
    let alive: boolean
    try {
      alive = isAlive()
    } catch {
      alive = false // Chrome lança "Extension context invalidated" em alguns acessos
    }
    if (alive) return
    clearInterval(timer)
    onOrphan()
  }, ORPHAN_CHECK_MS)
  return () => clearInterval(timer)
}
