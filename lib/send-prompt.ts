// Pedido "Mandar pro Claude" (ENVI-03/04). Puro: usado pela aba (Copiar pedido) e pelo servidor (Canal).

/** Pedido em PT-BR para colar no Claude Code: uma anotação no singular; várias, em ordem, "uma por uma". */
export function copyPrompt(origin: string, numbers: readonly number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b)
  if (sorted.length === 1) return `Pega no PxA a anotação #${sorted[0]} de ${origin} e resolve.`
  return `Pega no PxA as anotações abertas de ${origin} (${sorted.map((n) => `#${n}`).join(', ')}) e resolve uma por uma.`
}
