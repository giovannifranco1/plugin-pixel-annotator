// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { isExtensionOrigin, isSiteAllowed, normalizeOrigin, parseMessage, toBridgeAnnotation, BRIDGE_VERSION, DEFAULT_PORT, CLOSE_REPLACED, CLOSE_DENIED, VARIANTS_TIMEOUT_MS, CLAUDE_STATES, isClaudeState, type PreviewAnswer, type Req, type VariantsAnswer } from '@/lib/bridge-protocol'
import { annotation } from './fixtures/annotations'

describe('bridge-protocol', () => {
  test('SCAN-04 estados do set_status: aguardando, parado e trabalhando (servidor e aba usam a mesma lista)', () => {
    expect([...CLAUDE_STATES]).toEqual(['aguardando', 'parado', 'trabalhando'])
    for (const s of CLAUDE_STATES) expect(isClaudeState(s)).toBe(true)
    for (const s of ['pensando', '', undefined, 1, null]) expect(isClaudeState(s)).toBe(false)
  })

  test('CONE-05 isExtensionOrigin aceita chrome-extension e moz-extension e recusa http, https, null e vazio', () => {
    expect(isExtensionOrigin('chrome-extension://abcdefghijklmnop')).toBe(true)
    expect(isExtensionOrigin('moz-extension://1234-abcd-5678')).toBe(true)
    for (const o of ['http://localhost:3000', 'https://example.com', 'null', '', undefined, 'chrome-extension://abc/evil']) {
      expect(isExtensionOrigin(o)).toBe(false)
    }
  })

  test('SITE-02 normalizeOrigin reduz URL à origem, aceita porta, recusa ftp, texto solto e vazio', () => {
    expect(normalizeOrigin('http://localhost:3000/x?y=1#z')).toBe('http://localhost:3000')
    expect(normalizeOrigin('https://example.com/a')).toBe('https://example.com')
    expect(normalizeOrigin('ftp://example.com')).toBeNull()
    expect(normalizeOrigin('texto solto')).toBeNull()
    expect(normalizeOrigin('')).toBeNull()
  })

  test('SITE-01 isSiteAllowed: lista vazia libera tudo; com itens só as origens da lista', () => {
    expect(isSiteAllowed('http://a.com', [])).toBe(true)
    expect(isSiteAllowed('http://a.com', ['http://a.com'])).toBe(true)
    expect(isSiteAllowed('http://b.com', ['http://a.com'])).toBe(false)
  })

  test('LER-01 toBridgeAnnotation tira shot/drawing e marca hasShot/hasDrawing', () => {
    const drawing = { strokes: [], block: 4, composite: new Blob(['x']) }
    const a = toBridgeAnnotation(annotation(1, { drawing }))
    expect(a).not.toHaveProperty('shot')
    expect(a).not.toHaveProperty('drawing')
    expect(a).toMatchObject({ id: annotation(1).id, hasShot: true, hasDrawing: true })
    expect(toBridgeAnnotation(annotation(2, { shot: null }))).toMatchObject({ hasShot: false, hasDrawing: false })
  })

  test('parseMessage recusa JSON inválido e tipo desconhecido', () => {
    expect(parseMessage('{nope')).toBeNull()
    expect(parseMessage('{"t":"xyz"}')).toBeNull()
    expect(parseMessage('null')).toBeNull()
    expect(parseMessage('{"t":"ping"}')).toEqual({ t: 'ping' })
    expect(parseMessage('{"t":"pair","code":"PXA-ABCD"}')).toEqual({ t: 'pair', code: 'PXA-ABCD' })
  })

  test('PREV-02 preview e variants esperam até 10 minutos', () => {
    expect(VARIANTS_TIMEOUT_MS).toBe(10 * 60_000)
  })

  test('PREV-02 pedidos preview/variants e as respostas possíveis', () => {
    const preview = { css: '.a{color:red}', message: 'Assim?', id: 'a1' }
    const variants = { id: 'a1', variants: [{ label: 'A', why: 'w', css: '.a{color:red}' }] }
    const reqs: Req[] = [
      { t: 'req', id: 'r1', op: 'preview', tabId: 1, args: preview },
      { t: 'req', id: 'r2', op: 'variants', tabId: 1, args: variants },
    ]
    expect(reqs.map((r) => r.op)).toEqual(['preview', 'variants'])
    const previewAnswers: PreviewAnswer[] = ['manter', 'desfazer', { ajustar: 'mais escuro' }, 'sem resposta', 'dispensado', 'substituído']
    const variantAnswers: VariantsAnswer[] = [
      { kind: 'escolhida', index: 1 },
      { kind: 'nenhuma' },
      { kind: 'misturar', text: 'cor do A' },
      { kind: 'sem resposta' },
      { kind: 'dispensado' },
      { kind: 'substituído' },
    ]
    expect(previewAnswers).toHaveLength(6)
    expect(variantAnswers).toHaveLength(6)
  })

  test('QTDE-03 a anotação da ponte leva a quantidade pedida; HIST-05 as rodadas ficam na aba (vão no markdown do get)', () => {
    const variantRounds = [{ at: '2026-12-02T10:00:00.000Z', requested: 2 as const, variants: [{ label: 'A', why: 'w', css: 'x' }], outcome: { kind: 'nenhuma' as const } }]
    const sent = toBridgeAnnotation(annotation(1, { variantCount: 2, variantRounds }))
    expect(sent).toMatchObject({ variantCount: 2 })
    expect(sent).not.toHaveProperty('variantRounds')
    expect(JSON.stringify(sent)).not.toContain('"variants"')
  })

  test('constantes do protocolo', () => {
    expect([BRIDGE_VERSION, DEFAULT_PORT, CLOSE_REPLACED, CLOSE_DENIED]).toEqual([1, 7357, 4001, 4003])
  })

  test('ENVI-04 mensagem send (extensão → servidor) com origem e ids é reconhecida', () => {
    const m = { t: 'send', origin: 'http://localhost:3000', ids: ['a1', 'a2'] }
    expect(parseMessage(JSON.stringify(m))).toEqual(m)
  })
})
