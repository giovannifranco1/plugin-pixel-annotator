import type { BridgeAnnotation, TabState } from '../../../lib/bridge-protocol'

type TabData = Omit<TabState, 't'>
export type AnnotationStatus = 'aberta' | 'resolvida'
/** `tabId`: the tab whose copy won (newest usedAt); `tabIds`: every tab that has the annotation. */
export type RegistryItem = { origin: string; annotation: BridgeAnnotation; tabId: number; tabIds: number[] }

export const statusOf = (a: BridgeAnnotation): AnnotationStatus => (a.resolution ? 'resolvida' : 'aberta')

/** The most recently used tab (first one wins a tie). */
function newest(all: Iterable<TabData>): TabData | undefined {
  let best: TabData | undefined
  for (const t of all) if (!best || t.usedAt > best.usedAt) best = t
  return best
}

/** In-memory tab/annotation state. Resolved on read so removing a tab falls back to older copies. */
export function createRegistry() {
  const tabs = new Map<number, TabData>()

  function items(): RegistryItem[] {
    const byKey = new Map<string, RegistryItem & { usedAt: number }>()
    for (const tab of tabs.values()) {
      for (const annotation of tab.annotations) {
        const key = `${tab.origin}\u0000${annotation.id}`
        const cur = byKey.get(key)
        if (!cur) {
          byKey.set(key, { origin: tab.origin, annotation, tabId: tab.tabId, tabIds: [tab.tabId], usedAt: tab.usedAt })
          continue
        }
        cur.tabIds.push(tab.tabId)
        if (tab.usedAt >= cur.usedAt) Object.assign(cur, { annotation, tabId: tab.tabId, usedAt: tab.usedAt })
      }
    }
    return [...byKey.values()]
      .map(({ usedAt: _usedAt, ...item }) => item)
      .sort((x, y) => x.origin.localeCompare(y.origin) || x.annotation.number - y.annotation.number)
  }

  return {
    setTab(state: TabData): void {
      tabs.set(state.tabId, state)
    },
    removeTab(tabId: number): void {
      tabs.delete(tabId)
    },
    replaceAll(all: TabData[]): void {
      tabs.clear()
      for (const t of all) tabs.set(t.tabId, t)
    },
    clear(): void {
      tabs.clear()
    },
    list(filter?: { origin?: string; status?: AnnotationStatus }): RegistryItem[] {
      return items().filter(
        (i) => (!filter?.origin || i.origin === filter.origin) && (!filter?.status || statusOf(i.annotation) === filter.status),
      )
    },
    find(id: string, origin?: string): RegistryItem | { error: 'missing' | 'ambiguous'; origins?: string[] } {
      const hits = items().filter((i) => i.annotation.id === id && (!origin || i.origin === origin))
      if (hits.length === 0) return { error: 'missing' }
      if (hits.length > 1) return { error: 'ambiguous', origins: hits.map((h) => h.origin) }
      return hits[0] as RegistryItem
    },
    tabsOf(origin: string): number[] {
      return [...tabs.values()].filter((t) => t.origin === origin).map((t) => t.tabId)
    },
    mostRecentTab(origin?: string): number | undefined {
      return newest([...tabs.values()].filter((t) => !origin || t.origin === origin))?.tabId
    },
  }
}

export type Registry = ReturnType<typeof createRegistry>
