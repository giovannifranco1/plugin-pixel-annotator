// Guarda do CSS das Prévias/Variantes (SEGC-01/04). Compartilhado com o servidor Node: sem `browser`,
// DOM ou globais do WXT.

/** Teto do CSS de cada variante, em bytes UTF-8 (SEGC-01). */
export const CSS_MAX_BYTES = 20 * 1024
/** Rótulo da variante (VARI-01). */
export const LABEL_MAX = 40
/** Porquê da variante (VARI-01). */
export const WHY_MAX = 300
/** Texto do Misturar… (VARI-05). */
export const MIX_MAX = 500
/** Mensagem do `preview_css` e texto do Ajustar… (PREV-01). */
export const MESSAGE_MAX = 500

/** `pxa`: o CSS cita a UI do PxA (`pxa-root`, `data-pxa…`) e poderia escondê-la. */
export type CssRefusal = 'import' | 'url' | 'size' | 'pxa'
export type CssCheck = { ok: true } | { ok: false; reason: CssRefusal }

/** Funções cujo argumento string é um endereço a carregar. */
const URL_FUNCTIONS: ReadonlySet<string> = new Set(['url', 'src', 'image-set', '-webkit-image-set'])
const HEX = /[0-9a-f]/i
const SPACE = /[ \t\n\r\f]/

const isNameChar = (ch: string) => /[\w-]/.test(ch) || ch.charCodeAt(0) >= 0x80

/**
 * Lê o escape CSS em `css[i]` (`\`): até 6 dígitos hex + um espaço opcional, ou o caractere seguinte
 * literal. Devolve o caractere e o índice depois do escape.
 */
function readEscape(css: string, i: number): [string, number] {
  let j = i + 1
  if (j >= css.length) return ['�', j]
  if (!HEX.test(css[j]!)) return [css[j]!, j + 1]
  let hex = ''
  while (j < css.length && hex.length < 6 && HEX.test(css[j]!)) hex += css[j++]
  if (j < css.length && SPACE.test(css[j]!)) j++
  const cp = parseInt(hex, 16)
  const valid = cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
  return [valid ? String.fromCodePoint(cp) : '�', j]
}

const startsEscape = (css: string, i: number) => css[i] === '\\' && i + 1 < css.length && css[i + 1] !== '\n'

/** String CSS a partir da aspa em `css[i]`; termina na aspa, na quebra de linha (string ruim) ou no fim. */
function readString(css: string, i: number): [string, number] {
  const quote = css[i]
  let j = i + 1
  let out = ''
  while (j < css.length) {
    const ch = css[j]!
    if (ch === quote) return [out, j + 1]
    if (ch === '\n') return [out, j]
    if (ch === '\\') {
      if (css[j + 1] === '\n') { j += 2; continue } // continuação de linha
      const [c, next] = readEscape(css, j)
      out += c
      j = next
      continue
    }
    out += ch
    j++
  }
  return [out, j]
}

/**
 * Tokenização mínima, fiel ao que o navegador lê: comentários somem, strings e identificadores saem
 * decodificados (escapes), e os endereços de `url()`/`src()`/`image-set()` são coletados.
 */
function scan(css: string): { skeleton: string; strings: string[]; urls: string[] } {
  const out: string[] = []
  const strings: string[] = []
  const urls: string[] = []
  const fns: string[] = [] // pilha de funções abertas
  let ident = '' // identificador imediatamente antes da posição atual
  let i = 0
  while (i < css.length) {
    const ch = css[i]!
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      i = end < 0 ? css.length : end + 2
      out.push(' ')
      ident = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      const [text, next] = readString(css, i)
      strings.push(text)
      if (URL_FUNCTIONS.has(fns.at(-1) ?? '')) urls.push(text)
      out.push('\u0000')
      i = next
      ident = ''
      continue
    }
    if (isNameChar(ch) || startsEscape(css, i)) {
      let name = ''
      while (i < css.length) {
        if (startsEscape(css, i)) {
          const [c, next] = readEscape(css, i)
          name += c
          i = next
        } else if (isNameChar(css[i]!)) {
          name += css[i++]
        } else break
      }
      out.push(name)
      ident = name.toLowerCase()
      continue
    }
    if (ch === '(') {
      if (ident === 'url') {
        let j = i + 1
        while (j < css.length && SPACE.test(css[j]!)) j++
        if (css[j] !== '"' && css[j] !== "'") {
          // url sem aspas: vai até o `)`, sem comentários dentro
          let text = ''
          while (j < css.length && css[j] !== ')') {
            if (startsEscape(css, j)) {
              const [c, next] = readEscape(css, j)
              text += c
              j = next
            } else text += css[j++]
          }
          urls.push(text.trim())
          out.push(`(${text})`)
          i = j + 1
          ident = ''
          continue
        }
      }
      fns.push(ident)
    } else if (ch === ')') {
      fns.pop()
    }
    out.push(ch)
    i++
    ident = ''
  }
  return { skeleton: out.join(''), strings, urls }
}

/** CSS que a Prévia pode aplicar: sem `@import`, `url()` só `data:`, até 20 KB, sem mirar a UI do PxA. */
export function checkPreviewCss(css: string): CssCheck {
  if (new TextEncoder().encode(css).length > CSS_MAX_BYTES) return { ok: false, reason: 'size' }
  const { skeleton, strings, urls } = scan(css)
  if (/@import/i.test(skeleton)) return { ok: false, reason: 'import' }
  if (urls.some((u) => !/^data:/i.test(u.trim()))) return { ok: false, reason: 'url' }
  if (/pxa-root|data-pxa/i.test([skeleton, ...strings].join('\n'))) return { ok: false, reason: 'pxa' }
  return { ok: true }
}
