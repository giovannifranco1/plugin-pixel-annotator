import { describe, expect, test, vi } from 'vitest'
import { createSound, SOUNDS, soundDuration, VOLUME } from '@/entrypoints/annotator.content/ui/sound'

function fakeAudio() {
  const oscs: Array<{ type: string; freq: number[] }> = []
  const gains: number[] = []
  const ctx = {
    currentTime: 0,
    state: 'running' as string,
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    destination: {},
    createOscillator() {
      const o = { type: '', freq: [] as number[], frequency: { setValueAtTime: (v: number) => o.freq.push(v) }, connect: () => {}, start: () => {}, stop: () => {} }
      oscs.push(o)
      return o
    },
    createGain() {
      return { gain: { setValueAtTime: (v: number) => gains.push(v), linearRampToValueAtTime: () => {} }, connect: () => {} }
    },
  }
  return { ctx, oscs, gains }
}

describe('som', () => {
  test('SOM-03 toda sequência dura ≤ 800ms e usa onda quadrada ou triangular', () => {
    for (const name of Object.keys(SOUNDS) as Array<keyof typeof SOUNDS>) {
      expect(soundDuration(name)).toBeLessThanOrEqual(800)
      expect(soundDuration(name)).toBeGreaterThan(0)
      for (const n of SOUNDS[name]) expect(['square', 'triangle']).toContain(n.wave)
    }
  })

  test('SOM-02 blip, fanfarra e jingle tocam suas notas com volume baixo fixo', () => {
    const { ctx, oscs, gains } = fakeAudio()
    const factory = vi.fn(() => ctx as never)
    const s = createSound(factory)
    s.play('blip')
    s.play('jingle')
    expect(factory).toHaveBeenCalledTimes(1) // contexto reaproveitado
    expect(oscs).toHaveLength(SOUNDS.blip.length + SOUNDS.jingle.length)
    expect(oscs[0]!.freq[0]).toBe(SOUNDS.blip[0]!.freq)
    expect(Math.max(...gains)).toBe(VOLUME)
    expect(VOLUME).toBeLessThanOrEqual(0.05)
  })

  test('SOM-04 Web Audio bloqueado ou ausente é silencioso', () => {
    expect(() => createSound(() => { throw new Error('CSP') }).play('fanfare')).not.toThrow()
    expect(() => createSound(() => undefined).play('blip')).not.toThrow()
    const { ctx } = fakeAudio()
    ctx.createOscillator = () => { throw new Error('quebrado') }
    expect(() => createSound(() => ctx as never).play('blip')).not.toThrow()
  })

  test('RESO-02 quest: 4 notas curtas ascendentes no mesmo volume', () => {
    const { ctx, oscs, gains } = fakeAudio()
    createSound(() => ctx as never).play('quest')
    expect(SOUNDS.quest).toHaveLength(4)
    const freqs = SOUNDS.quest.map((n) => n.freq)
    expect(freqs).toEqual([...freqs].sort((x, y) => x - y))
    expect(new Set(freqs).size).toBe(4)
    expect(oscs).toHaveLength(4)
    expect(Math.max(...gains)).toBe(VOLUME)
  })

  test('SOM-05 contexto fechado ou interrompido (troca de saída de áudio, Mac dormiu) é recriado no próximo som', () => {
    const first = fakeAudio()
    const second = fakeAudio()
    const factory = vi.fn().mockReturnValueOnce(first.ctx).mockReturnValueOnce(second.ctx)
    const s = createSound(factory)
    s.play('blip')
    first.ctx.state = 'closed'
    s.play('blip')
    expect(factory).toHaveBeenCalledTimes(2)
    expect(second.oscs).toHaveLength(SOUNDS.blip.length)
    const third = fakeAudio()
    factory.mockReturnValueOnce(third.ctx)
    second.ctx.state = 'interrupted'
    s.play('blip')
    expect(second.ctx.resume).toHaveBeenCalled() // tenta acordar primeiro
    expect(second.oscs).toHaveLength(SOUNDS.blip.length * 2)
  })

  test('SOM-05 relógio de áudio parado (contexto "running" mas mudo) é recriado', () => {
    let wall = 0
    const first = fakeAudio()
    const second = fakeAudio()
    const factory = vi.fn().mockReturnValueOnce(first.ctx).mockReturnValueOnce(second.ctx)
    const s = createSound(factory, { now: () => wall })
    s.play('blip')
    wall = 10_000 // 10 s depois, o currentTime não andou: a saída de áudio travou
    s.play('blip')
    expect(first.ctx.close).toHaveBeenCalled()
    expect(second.oscs).toHaveLength(SOUNDS.blip.length)
    wall = 20_000
    second.ctx.currentTime = 10 // andando normal: reaproveita
    s.play('blip')
    expect(factory).toHaveBeenCalledTimes(2)
  })

  test('SOM-05 resume recusado descarta o contexto; o próximo som cria outro', async () => {
    const first = fakeAudio()
    const second = fakeAudio()
    first.ctx.state = 'suspended'
    first.ctx.resume.mockRejectedValueOnce(new Error('sem gesto'))
    const factory = vi.fn().mockReturnValueOnce(first.ctx).mockReturnValueOnce(second.ctx)
    const s = createSound(factory)
    s.play('quest')
    await vi.waitFor(() => expect(first.ctx.close).toHaveBeenCalled())
    s.play('blip')
    expect(factory).toHaveBeenCalledTimes(2)
    expect(second.oscs).toHaveLength(SOUNDS.blip.length)
  })

  test('SOM-05 antes do primeiro gesto do dev não cria contexto (nasceria bloqueado pelo autoplay)', () => {
    const { ctx } = fakeAudio()
    let active = false
    const factory = vi.fn(() => ctx as never)
    const s = createSound(factory, { activated: () => active })
    s.play('quest') // o Claude resolveu logo depois do reload, sem clique na página
    expect(factory).not.toHaveBeenCalled()
    active = true
    s.play('blip')
    expect(factory).toHaveBeenCalledTimes(1)
  })
})
