import type { AnnotationStore } from './store'
import { NOT_FOUND_ELEMENT } from './bridge-protocol'

export interface Resolvable {
  selector: string
  pathname: string
}

/**
 * Regra de resolução do elemento (spec): nó original se ainda conectado; senão, na mesma rota,
 * busca pelo seletor e aceita somente exatamente 1 correspondência; caso contrário, não encontrado.
 */
export function resolveElement(target: Resolvable, ref: WeakRef<Element> | undefined, currentPathname: string, root: ParentNode): Element | null {
  const original = ref?.deref()
  if (original?.isConnected) return original
  if (target.pathname !== currentPathname) return null
  try {
    const found = root.querySelectorAll(target.selector)
    return found.length === 1 ? (found[0] ?? null) : null
  } catch {
    return null
  }
}

/** Resolve a anotação `id` na rota atual e memoriza o nó achado pelo seletor. */
export function resolveAnnotation(store: AnnotationStore, id: string, pathname: string = location.pathname, root: ParentNode = document): Element | null {
  const a = store.get(id)
  if (!a) return null
  const ref = store.refOf(id)
  const el = resolveElement(a, ref, pathname, root)
  if (el && el !== ref?.deref()) store.rememberRef(id, el)
  return el
}

/** Onde está a Anotação nesta página: o elemento, outra rota ou não encontrado (IMPO-05, APRE-04). */
export function locate(store: AnnotationStore, id: string, pathname: string = location.pathname, root: ParentNode = document): Element | 'other-route' | 'missing' {
  const a = store.get(id)
  if (a && a.pathname !== pathname) return 'other-route' // mesma regra dos Marcadores (PAIN-06)
  return resolveAnnotation(store, id, pathname, root) ?? 'missing'
}

/** Alvo de um pedido do Claude (Destaque, Prévia, Variantes): uma anotação ou um seletor CSS. */
export type TargetRef = { id: string } | { selector: string }
/** Código da ponte quando o alvo falha: anotação inexistente, elemento ausente ou seletor inválido. */
export type TargetMiss = 'not-found' | typeof NOT_FOUND_ELEMENT | 'bad-selector'

/**
 * Elemento do alvo: a anotação via `locate` (memoriza o nó achado pelo seletor) ou o seletor, fora da
 * UI do PxA (`data-pxa-ignore`).
 */
export function findTarget(store: AnnotationStore, t: TargetRef, root: ParentNode = document): Element | TargetMiss {
  if ('id' in t) {
    if (!store.get(t.id)) return 'not-found'
    const where = locate(store, t.id, location.pathname, root)
    return where instanceof Element ? where : NOT_FOUND_ELEMENT
  }
  let found: Element | null
  try {
    found = root.querySelector(t.selector)
  } catch {
    return 'bad-selector'
  }
  return found && !found.closest('[data-pxa-ignore]') ? found : NOT_FOUND_ELEMENT
}
