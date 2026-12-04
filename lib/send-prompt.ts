// Pedido "Mandar pro Claude" (ENVI-03/04). Puro: usado pela aba (Copiar pedido) e pelo servidor (Canal).
import { defineMessages } from './i18n'

const m = defineMessages(
  {
    one: (origin: string, n: number) => `Fetch annotation #${n} from ${origin} in PxA and resolve it.`,
    many: (origin: string, list: string) => `Fetch the open annotations from ${origin} in PxA (${list}) and resolve them one by one.`,
  },
  {
    one: (origin, n) => `Pega no PxA a anotação #${n} de ${origin} e resolve.`,
    many: (origin, list) => `Pega no PxA as anotações abertas de ${origin} (${list}) e resolve uma por uma.`,
  },
)

/**
 * Pedido para colar no Claude Code: uma anotação no singular; várias, em ordem, "uma por uma". Segue o idioma
 * da interface (IDIO-04); o servidor fixa o português na partida (`packages/pxa-mcp/src/index.ts`).
 */
export function copyPrompt(origin: string, numbers: readonly number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b)
  if (sorted.length === 1) return m('one')(origin, sorted[0]!)
  return m('many')(origin, sorted.map((n) => `#${n}`).join(', '))
}
