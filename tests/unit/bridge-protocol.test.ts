// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { isExtensionOrigin, isSiteAllowed, normalizeOrigin, parseMessage, toBridgeAnnotation, BRIDGE_VERSION, DEFAULT_PORT, CLOSE_REPLACED, CLOSE_DENIED } from '@/lib/bridge-protocol'
import { annotation } from './fixtures/annotations'

describe('bridge-protocol', () => {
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

  test('constantes do protocolo', () => {
    expect([BRIDGE_VERSION, DEFAULT_PORT, CLOSE_REPLACED, CLOSE_DENIED]).toEqual([1, 7357, 4001, 4003])
  })
})
