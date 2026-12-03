// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createRegistry } from '../../../packages/pxa-mcp/src/registry'
import type { BridgeAnnotation, TabState } from '../../../lib/bridge-protocol'

function ann(id: string, number: number, resolved = false, note = ''): BridgeAnnotation {
  return {
    id,
    number,
    note,
    ...(resolved ? { resolution: { summary: 'ok', at: '2026-01-01T00:00:00Z' } } : {}),
    hasShot: false,
    hasDrawing: false,
  } as unknown as BridgeAnnotation
}

function tab(tabId: number, origin: string, usedAt: number, annotations: BridgeAnnotation[]): Omit<TabState, 't'> {
  return { tabId, origin, url: `${origin}/p`, title: 't', usedAt, annotations }
}

const A = 'http://localhost:3000'
const B = 'https://example.com'

describe('registry', () => {
  it('LER-07 duas abas da mesma origem listam a anotação uma vez com as duas abas; vale o estado mais recente', () => {
    const r = createRegistry()
    r.setTab(tab(1, A, 100, [ann('a', 1, false, 'velha')]))
    r.setTab(tab(2, A, 200, [ann('a', 1, true, 'nova')]))
    const items = r.list()
    expect(items).toHaveLength(1)
    expect(items[0]?.tabIds.sort()).toEqual([1, 2])
    expect(items[0]?.annotation.note).toBe('nova')
    expect(r.mostRecentTab(A)).toBe(2)
    expect(r.tabsOf(A).sort()).toEqual([1, 2])
    r.removeTab(2)
    expect(r.list()[0]?.annotation.note).toBe('velha')
    expect(r.list()[0]?.tabIds).toEqual([1])
  })

  it('LER-07 find resolve por origem e detecta ambiguidade', () => {
    const r = createRegistry()
    r.setTab(tab(1, A, 1, [ann('x', 1)]))
    r.setTab(tab(2, B, 2, [ann('x', 1)]))
    expect(r.find('x')).toEqual({ error: 'ambiguous', origins: [A, B] })
    expect(r.find('x', B)).toMatchObject({ origin: B, tabIds: [2] })
    expect(r.find('nope')).toEqual({ error: 'missing' })
    expect(r.find('x', 'http://other')).toEqual({ error: 'missing' })
    expect(r.mostRecentTab()).toBe(2)
    expect(r.mostRecentTab(A)).toBe(1)
    expect(createRegistry().mostRecentTab()).toBeUndefined()
  })

  it('LER-04 removeTab tira as anotações que só existiam naquela aba', () => {
    const r = createRegistry()
    r.setTab(tab(1, A, 1, [ann('a', 1)]))
    r.setTab(tab(2, A, 2, [ann('b', 2)]))
    r.removeTab(2)
    expect(r.list().map((i) => i.annotation.id)).toEqual(['a'])
    expect(r.tabsOf(A)).toEqual([1])
  })

  it('LER-06 replaceAll substitui todo o estado', () => {
    const r = createRegistry()
    r.setTab(tab(1, A, 1, [ann('a', 1)]))
    r.replaceAll([tab(5, B, 9, [ann('z', 1)])])
    expect(r.list().map((i) => i.annotation.id)).toEqual(['z'])
    expect(r.tabsOf(A)).toEqual([])
    r.clear()
    expect(r.list()).toEqual([])
  })

  it('LER-01 filtros por origem e estado', () => {
    const r = createRegistry()
    r.setTab(tab(1, B, 1, [ann('b2', 2), ann('b1', 1, true)]))
    r.setTab(tab(2, A, 2, [ann('a1', 1)]))
    expect(r.list().map((i) => i.annotation.id)).toEqual(['a1', 'b1', 'b2'])
    expect(r.list({ origin: B }).map((i) => i.annotation.id)).toEqual(['b1', 'b2'])
    expect(r.list({ status: 'resolvida' }).map((i) => i.annotation.id)).toEqual(['b1'])
    expect(r.list({ status: 'aberta', origin: B }).map((i) => i.annotation.id)).toEqual(['b2'])
  })

  it('LER-07 tabId é a aba de maior usedAt só entre as abas que têm a anotação', () => {
    const r = createRegistry()
    r.setTab(tab(2, A, 300, [ann('a', 1)]))
    r.setTab(tab(1, A, 100, [ann('a', 1)]))
    r.setTab(tab(3, A, 900, []))
    expect(r.find('a')).toMatchObject({ tabId: 2, tabIds: [2, 1] })
    r.removeTab(2)
    expect(r.find('a')).toMatchObject({ tabId: 1, tabIds: [1] })
  })
})
