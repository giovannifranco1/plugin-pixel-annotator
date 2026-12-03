import type { PortLike } from '@/lib/messages'

/** Ponta de uma porta falsa: o que uma ponta posta chega à outra; `disconnect` avisa só a outra ponta (como no Chrome). */
export interface FakePort extends PortLike {
  posted: unknown[]
  disconnected: boolean
}

export function portPair(name = 'pxa-bridge'): [FakePort, FakePort] {
  const make = (): FakePort & { msgFns: Array<(m: unknown) => void>; endFns: Array<() => void>; peer?: FakePort & { msgFns: Array<(m: unknown) => void>; endFns: Array<() => void> } } => {
    const end = {
      name,
      posted: [] as unknown[],
      disconnected: false,
      msgFns: [] as Array<(m: unknown) => void>,
      endFns: [] as Array<() => void>,
      peer: undefined as any,
      postMessage(m: unknown) {
        if (end.disconnected) throw new Error('Attempting to use a disconnected port object')
        end.posted.push(m)
        for (const fn of end.peer.msgFns) fn(JSON.parse(JSON.stringify(m)))
      },
      disconnect() {
        if (end.disconnected) return
        end.disconnected = end.peer.disconnected = true
        for (const fn of end.peer.endFns) fn()
      },
      onMessage: { addListener: (fn: (m: unknown) => void) => void end.msgFns.push(fn) },
      onDisconnect: { addListener: (fn: () => void) => void end.endFns.push(fn) },
    }
    return end
  }
  const a = make()
  const b = make()
  a.peer = b
  b.peer = a
  return [a, b]
}
