// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { checkPreviewCss, CSS_MAX_BYTES, LABEL_MAX, MESSAGE_MAX, MIX_MAX, WHY_MAX } from '@/lib/css-guard'

const ok = { ok: true }
const refused = (reason: string) => ({ ok: false, reason })

describe('css-guard', () => {
  test('SEGC-01 aceita regras livres sem recursos de fora', () => {
    expect(checkPreviewCss('.btn { padding: 8px 16px; color: #ff3e7f; }')).toEqual(ok)
    expect(checkPreviewCss('@media (min-width: 640px) { main > .card:hover { gap: 1rem } }')).toEqual(ok)
    expect(checkPreviewCss('')).toEqual(ok)
  })

  test('SEGC-01 aceita url() com data:, com aspas, espaços e maiúsculas', () => {
    expect(checkPreviewCss('.a { background: url(data:image/png;base64,AAAA) }')).toEqual(ok)
    expect(checkPreviewCss('.a { background: url( "data:image/svg+xml,<svg/>" ) }')).toEqual(ok)
    expect(checkPreviewCss(".a { background: URL('DATA:image/png;base64,AA') }")).toEqual(ok)
  })

  test('SEGC-01 recusa @import em qualquer caixa e escapado', () => {
    expect(checkPreviewCss('@import "x.css";')).toEqual(refused('import'))
    expect(checkPreviewCss('@IMPORT url(data:text/css,a{});')).toEqual(refused('import'))
    expect(checkPreviewCss('\\@import "x.css";')).toEqual(refused('import'))
    expect(checkPreviewCss('@\\69mport "x.css";')).toEqual(refused('import'))
  })

  test('SEGC-01 recusa url() que não seja data:', () => {
    expect(checkPreviewCss('.a { background: url(https://evil.test/x.png) }')).toEqual(refused('url'))
    expect(checkPreviewCss('.a { background: URL( "http://evil.test/x.png" ) }')).toEqual(refused('url'))
    expect(checkPreviewCss(".a { background: url('/local.png') }")).toEqual(refused('url'))
    expect(checkPreviewCss('.a { background: url() }')).toEqual(refused('url'))
    expect(checkPreviewCss('.a { background: u\\72l(https://evil.test/x.png) }')).toEqual(refused('url'))
    expect(checkPreviewCss('@font-face { font-family: x; src: src("https://evil.test/f.woff2") }')).toEqual(refused('url'))
    expect(checkPreviewCss('.a { background: image-set("https://evil.test/x.png" 1x) }')).toEqual(refused('url'))
  })

  test('SEGC-01 ignora @import e url() dentro de comentários e strings', () => {
    expect(checkPreviewCss('/* @import "x.css"; url(https://evil.test) */ .a { color: red }')).toEqual(ok)
    expect(checkPreviewCss('.a::before { content: "@import url(https://evil.test)" }')).toEqual(ok)
    expect(checkPreviewCss(".a::after { content: 'pixel /* nada */' } .b { color: red }")).toEqual(ok)
  })

  test('SEGC-01 comentário dentro de string não esconde regra de verdade', () => {
    expect(checkPreviewCss('.a::before { content: "/*" } @import "x.css"; .b { content: "*/" }')).toEqual(refused('import'))
    // `/*` dentro de url() sem aspas não abre comentário no navegador
    expect(checkPreviewCss('.a { background: url(data:/*) } .b { background: url(https://evil.test/x) } /*) */')).toEqual(refused('url'))
  })

  test('SEGC-01 recusa CSS acima de 20 KB (bytes UTF-8)', () => {
    expect(CSS_MAX_BYTES).toBe(20 * 1024)
    const rule = '.a{color:red}'
    const fits = rule + ' '.repeat(CSS_MAX_BYTES - rule.length)
    expect(checkPreviewCss(fits)).toEqual(ok)
    expect(checkPreviewCss(fits + ' ')).toEqual(refused('size'))
    // 'é' ocupa 2 bytes: metade dos caracteres já estoura
    expect(checkPreviewCss(`/*${'é'.repeat(CSS_MAX_BYTES / 2)}*/`)).toEqual(refused('size'))
  })

  test('SEGC-01 recusa CSS que cita a UI do PxA (pxa-root, data-pxa)', () => {
    expect(checkPreviewCss('pxa-root { display: none }')).toEqual(refused('pxa'))
    expect(checkPreviewCss('[data-pxa-ignore] { opacity: 0 }')).toEqual(refused('pxa'))
    expect(checkPreviewCss('PXA-ROOT { display: none }')).toEqual(refused('pxa'))
    expect(checkPreviewCss('/* pxa-root */ .a { color: red }')).toEqual(ok)
  })

  test('SEGC-04 limites de texto do Seletor e das ferramentas', () => {
    expect({ LABEL_MAX, WHY_MAX, MIX_MAX, MESSAGE_MAX }).toEqual({ LABEL_MAX: 40, WHY_MAX: 300, MIX_MAX: 500, MESSAGE_MAX: 500 })
  })
})
