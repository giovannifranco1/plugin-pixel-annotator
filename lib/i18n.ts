/**
 * Idioma da interface e do export (IDIO-01..). Inglês é o padrão; o dev troca para Português em Configurações.
 *
 * Cada módulo declara os próprios textos com `defineMessages(en, pt)`: o `pt` precisa ter as mesmas chaves (o
 * TypeScript cobra). A busca é preguiçosa: `m('chave')` lê o idioma atual na hora. Por isso nenhum texto pode ser
 * resolvido no topo do módulo (constante calculada no import): resolva dentro da função que monta a UI.
 *
 * Trocar o idioma não redesenha nada sozinho: o content script desmonta e monta o PxA de novo, e a página de
 * opções se recria (IDIO-03).
 */

export const LOCALES = ['en', 'pt'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'
/** Nome de cada idioma nele mesmo (o seletor mostra assim em qualquer idioma). */
export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', pt: 'Português' }

/** Tag BCP 47 de cada idioma (`lang` do HTML, números e datas). */
export const LOCALE_TAGS: Record<Locale, string> = { en: 'en-US', pt: 'pt-BR' }

export const isLocale = (v: unknown): v is Locale => LOCALES.includes(v as Locale)

let current: Locale = DEFAULT_LOCALE

export const getLocale = (): Locale => current

export function setLocale(locale: Locale): void {
  current = locale
}

/** Texto fixo ou função que monta o texto com valores (plural, número, nome). */
type Message = string | ((...args: never[]) => string)

/** Mesmas chaves e mesmas assinaturas do inglês. */
export type Translation<T extends Record<string, Message>> = { [K in keyof T]: T[K] extends string ? string : T[K] }

/**
 * Textos de um módulo nos dois idiomas. Devolve `m(key)`, que lê o idioma atual a cada chamada.
 * Ex.: `const m = defineMessages({ save: 'Save', items: (n: number) => \`${n} items\` }, { save: 'Salvar', items: (n) => \`${n} itens\` })`
 * e depois `m('save')`, `m('items')(3)`.
 */
export function defineMessages<T extends Record<string, Message>>(en: T, pt: Translation<NoInfer<T>>) {
  const table = { en, pt: pt as unknown as T } satisfies Record<Locale, T>
  return <K extends keyof T>(key: K): T[K] => table[current][key]
}

/** Número com o separador de milhar do idioma (`1,500` / `1.500`). */
export const formatNumber = (n: number): string => n.toLocaleString(LOCALE_TAGS[current])

const pad = (n: number) => String(n).padStart(2, '0')
/** IDIO-05: dia no formato do idioma: ISO no inglês (`2026-12-03`), `03/12/2026` no português. */
export function formatDay(d: Date): string {
  const [y, mo, day] = [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())]
  return current === 'en' ? `${y}-${mo}-${day}` : `${day}/${mo}/${y}`
}
