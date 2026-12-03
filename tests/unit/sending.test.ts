import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createSending, SENDING_TIMEOUT_MS } from '@/entrypoints/annotator.content/ui/sending'
import { createStore } from '@/lib/store'
import { draft } from './fixtures/annotations'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('sending (ENVI-06)', () => {
  test('start marca e avisa; sai ao resolver, ao apagar, no stop, no stopAll e no prazo', () => {
    const store = createStore()
    const s = createSending(store)
    const fn = vi.fn()
    s.onChange(fn)
    const a = store.add(draft())
    const b = store.add(draft())
    const c = store.add(draft())
    s.start([a.id, b.id, c.id])
    expect(fn).toHaveBeenCalledTimes(1)
    expect([s.has(a.id), s.has(b.id), s.has(c.id)]).toEqual([true, true, true])
    store.resolve(a.id, 'feito')
    expect(s.has(a.id)).toBe(false)
    store.remove(b.id)
    expect(s.has(b.id)).toBe(false)
    vi.advanceTimersByTime(SENDING_TIMEOUT_MS)
    expect(s.has(c.id)).toBe(false)
    s.start([c.id])
    s.stop(c.id)
    expect(s.has(c.id)).toBe(false)
    s.start([c.id])
    s.stopAll()
    expect(s.has(c.id)).toBe(false)
  })

  test('ENVI-07 o reload do dev server (Claude editou o código) não devolve a seta: o estado volta do sessionStorage, com o prazo que restava', () => {
    const mem = new Map<string, string>()
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }
    const store = createStore()
    const a = store.add(draft())
    const b = store.add(draft())
    const c = store.add(draft())
    const before = createSending(store, storage)
    before.start([a.id, b.id, c.id])
    before.stop(c.id)
    vi.advanceTimersByTime(SENDING_TIMEOUT_MS - 1000)
    store.resolve(b.id, 'feito') // resolvida enquanto recarregava
    const after = createSending(store, storage) // página nova
    expect([after.has(a.id), after.has(b.id), after.has(c.id)]).toEqual([true, false, false])
    vi.advanceTimersByTime(1000) // o resto do prazo, não 10 min de novo
    expect(after.has(a.id)).toBe(false)
    expect(createSending(store, storage).has(a.id)).toBe(false)
  })
})
