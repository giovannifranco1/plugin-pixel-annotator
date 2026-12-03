import type { AnnotationStore } from '@/lib/store'
import { SCAN_TIMEOUT_MS } from './scanner'

/** Teto do loading: sem sinal do Claude nesse tempo, o botão volta (mesmo prazo do scanner). */
export const SENDING_TIMEOUT_MS = SCAN_TIMEOUT_MS
/** ENVI-07: chave no sessionStorage da aba (só ids e prazos). */
export const SENDING_KEY = 'pxa:sending'

type SessionLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStorage(): SessionLike | undefined {
  try {
    return sessionStorage
  } catch {
    return undefined // sem sessionStorage: o estado fica só na memória
  }
}

/**
 * ENVI-06: anotações mandadas pro Claude que ainda não voltaram. O botão do item vira loading desabilitado
 * (três pontos pulando) até a anotação ser Resolvida, o Claude largar (`parado`), a rodada de variantes
 * terminar sem escolha, o dev desligar o PxA ou passar o prazo.
 * ENVI-07: o estado vai para o sessionStorage da aba. O Claude edita o código, o dev server recarrega a página e o
 * PxA religa (VOLT-01): sem isso a seta voltava no meio do trabalho. Volta com o prazo que restava.
 */
export function createSending(store: Pick<AnnotationStore, 'get' | 'subscribe'>, storage: SessionLike | undefined = defaultStorage()) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const until = new Map<string, number>()
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const fn of listeners) fn()
  }

  function save() {
    try {
      if (until.size === 0) storage?.removeItem(SENDING_KEY)
      else storage?.setItem(SENDING_KEY, JSON.stringify(Object.fromEntries(until)))
    } catch { /* storage cheio ou bloqueado: segue só na memória */ }
  }

  function track(id: string, deadline: number) {
    clearTimeout(timers.get(id))
    until.set(id, deadline)
    timers.set(id, setTimeout(() => stop(id), Math.max(0, deadline - Date.now())))
  }

  function stop(id: string) {
    const t = timers.get(id)
    if (t === undefined) return
    clearTimeout(t)
    timers.delete(id)
    until.delete(id)
    save()
    emit()
  }

  // ENVI-07: o que estava com o Claude antes do reload, se ainda vale (no prazo, existe e não foi Resolvida).
  try {
    const saved: unknown = JSON.parse(storage?.getItem(SENDING_KEY) ?? '{}')
    if (saved && typeof saved === 'object') {
      for (const [id, deadline] of Object.entries(saved)) {
        const a = store.get(id)
        if (typeof deadline === 'number' && deadline > Date.now() && a && !a.resolution) track(id, deadline)
      }
    }
  } catch { /* JSON inválido: começa vazio */ }
  save()

  store.subscribe(() => {
    for (const id of [...timers.keys()]) {
      const a = store.get(id)
      if (!a || a.resolution) stop(id)
    }
  })

  return {
    has: (id: string) => timers.has(id),
    /** Liga (ou renova o prazo). Só avisa o Painel quando entra id novo: renovar não muda nada na tela. */
    start(ids: readonly string[]) {
      if (!ids.length) return
      const fresh = ids.filter((id) => !timers.has(id))
      for (const id of ids) track(id, Date.now() + SENDING_TIMEOUT_MS)
      save()
      if (fresh.length) emit()
    },
    stop,
    stopAll() {
      if (timers.size === 0) return
      for (const t of timers.values()) clearTimeout(t)
      timers.clear()
      until.clear()
      save()
      emit()
    },
    onChange(fn: () => void) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}

export type Sending = ReturnType<typeof createSending>
