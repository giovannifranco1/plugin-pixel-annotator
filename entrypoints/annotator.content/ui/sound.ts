export interface Note {
  freq: number
  ms: number
  wave: 'square' | 'triangle'
}

/** Volume baixo e fixo (SOM-03). */
export const VOLUME = 0.04

const N = (freq: number, ms: number, wave: Note['wave'] = 'square'): Note => ({ freq, ms, wave })

/** Sons 8-bit como dados (SOM-02/03): nenhuma sequência passa de 800ms. */
export const SOUNDS = {
  blip: [N(988, 45), N(1319, 45)],
  fanfare: [N(523, 90), N(659, 90), N(784, 90), N(1047, 330, 'triangle')],
  jingle: [N(784, 80), N(988, 80), N(1175, 80), N(1568, 80), N(1175, 80), N(1568, 300, 'triangle')],
  /** Quest complete: anotação virou Resolvida (RESO-02). */
  quest: [N(659, 70), N(784, 70), N(988, 70), N(1319, 200, 'triangle')],
} satisfies Record<string, Note[]>
export type SoundName = keyof typeof SOUNDS

export const soundDuration = (name: SoundName) => SOUNDS[name].reduce((ms, n) => ms + n.ms, 0)

type AudioFactory = () => AudioContext | undefined
const defaultFactory: AudioFactory = () => {
  const Ctor = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  return Ctor ? new Ctor() : undefined
}

/** SOM-05: com o contexto "running", o relógio de áudio tem que andar; parado por mais que isso, a saída travou. */
const STALL_CHECK_MS = 2000

export interface SoundOptions {
  /** Relógio de parede (ms); injetável nos testes. */
  now?: () => number
  /** SOM-05: a página já teve gesto do dev? Antes disso o contexto nasceria bloqueado pelo autoplay. */
  activated?: () => boolean
}

const defaultActivated = () => (globalThis.navigator as { userActivation?: { hasBeenActive: boolean } } | undefined)?.userActivation?.hasBeenActive ?? true

/**
 * Sintetiza com Web Audio, sem arquivos (SOM-03). Navegador ou CSP bloqueando: silêncio, nunca erro (SOM-04).
 * SOM-05: o contexto não é eterno. Trocar a saída de áudio, o Mac dormir ou a aba congelar pode fechar,
 * interromper ou travar o relógio dele; antes o som sumia até recarregar a página. Agora, fechado, travado ou
 * com `resume()` recusado, ele é descartado e o próximo som cria outro. Antes do primeiro gesto do dev nada é
 * criado (o "quest" de uma Resolvida logo depois do reload nasceria bloqueado).
 */
export function createSound(factory: AudioFactory = defaultFactory, opts: SoundOptions = {}) {
  const now = opts.now ?? (() => performance.now())
  const activated = opts.activated ?? defaultActivated
  let ctx: AudioContext | undefined
  let failed = false
  let busyUntil = 0 // um som depois do outro, sem sobrepor
  let seen: { wall: number; audio: number } | undefined // última vez que o contexto estava "running"

  function drop(old: AudioContext) {
    if (ctx !== old) return
    ctx = undefined
    seen = undefined
    busyUntil = 0
    void old.close?.().catch(() => {})
  }

  function stalled(c: AudioContext): boolean {
    if (c.state !== 'running' || !seen) return false
    const wall = now() - seen.wall
    return wall > STALL_CHECK_MS && (c.currentTime - seen.audio) * 1000 < wall / 2
  }

  /** Contexto pronto para tocar, ou undefined (sem gesto ainda, ou Web Audio indisponível). */
  function context(): AudioContext | undefined {
    if (ctx && (ctx.state === 'closed' || stalled(ctx))) drop(ctx)
    if (!ctx) {
      if (!activated()) return undefined
      ctx = factory()
      if (!ctx) {
        failed = true
        return undefined
      }
    }
    const c = ctx
    if (c.state !== 'running') void c.resume().catch(() => drop(c)) // suspended ou interrupted
    seen = c.state === 'running' ? { wall: now(), audio: c.currentTime } : undefined
    return c
  }

  return {
    play(name: SoundName): void {
      if (failed) return
      try {
        const ctx = context()
        if (!ctx) return
        let t = Math.max(ctx.currentTime, busyUntil)
        for (const note of SOUNDS[name]) {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          const end = t + note.ms / 1000
          osc.type = note.wave
          osc.frequency.setValueAtTime(note.freq, t)
          gain.gain.setValueAtTime(VOLUME, t)
          gain.gain.linearRampToValueAtTime(0, end) // sem estalo no fim da nota
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(t)
          osc.stop(end)
          t = end
        }
        busyUntil = t
      } catch {
        // SOM-04: silencioso
      }
    },
  }
}
