import { afterEach, describe, expect, test, vi } from 'vitest'
import { ORPHAN_CHECK_MS, watchOrphan } from '@/entrypoints/annotator.content/orphan'

afterEach(() => vi.useRealTimers())

describe('vigia de script órfão (VIVA-02)', () => {
  test('enquanto a extensão está viva não faz nada; quando o runtime some, avisa uma vez e para de olhar', () => {
    vi.useFakeTimers()
    let alive = true
    const onOrphan = vi.fn()
    watchOrphan(() => alive, onOrphan)
    vi.advanceTimersByTime(ORPHAN_CHECK_MS * 3)
    expect(onOrphan).not.toHaveBeenCalled()
    alive = false
    vi.advanceTimersByTime(ORPHAN_CHECK_MS)
    expect(onOrphan).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(ORPHAN_CHECK_MS * 5)
    expect(onOrphan).toHaveBeenCalledTimes(1)
  })

  test('ler o runtime pode lançar num contexto invalidado: conta como órfão', () => {
    vi.useFakeTimers()
    const onOrphan = vi.fn()
    watchOrphan(() => { throw new Error('Extension context invalidated.') }, onOrphan)
    vi.advanceTimersByTime(ORPHAN_CHECK_MS)
    expect(onOrphan).toHaveBeenCalledTimes(1)
  })

  test('o desfazer para o vigia', () => {
    vi.useFakeTimers()
    const onOrphan = vi.fn()
    const stop = watchOrphan(() => false, onOrphan)
    stop()
    vi.advanceTimersByTime(ORPHAN_CHECK_MS * 2)
    expect(onOrphan).not.toHaveBeenCalled()
  })
})
