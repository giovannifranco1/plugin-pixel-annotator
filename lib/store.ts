import { isSent, type Annotation, type FollowUp, type VariantRound } from './types'
import type { StoreSnapshot } from './persist'

export type AnnotationDraft = Omit<Annotation, 'id' | 'number' | 'createdAt' | 'updatedAt'>
export type AnnotationPatch = Partial<Pick<Annotation, 'note' | 'errors' | 'drawing' | 'variantCount'>>
type Listener = () => void

/**
 * Estado das anotações da aba. `initial` vem do que foi salvo no site (PERS-01): o refresh não perde nada.
 * Numeração monotônica (PAIN-04). `dirty` = criação/edição após o último export .zip.
 */
export function createStore(
  now: () => Date = () => new Date(),
  uuid: () => string = () => crypto.randomUUID(),
  initial?: StoreSnapshot,
) {
  let items: Annotation[] = initial ? [...initial.items].sort((a, b) => a.number - b.number) : []
  let nextNumber = Math.max(initial?.meta.nextNumber ?? 1, (items.at(-1)?.number ?? 0) + 1)
  let dirty = initial?.meta.dirty ?? false
  const refs = new Map<string, WeakRef<Element>>()
  const listeners = new Set<Listener>()
  const emit = () => listeners.forEach((l) => l())

  /**
   * Troca campos editáveis (nota, erros, Desenho, quantidade de variantes); `undefined` remove o campo
   * opcional. `errors` vazio vira ausente: o campo só existe com ≥1 erro (ERRO-03).
   */
  function update(id: string, patch: AnnotationPatch): void {
    if (patch.errors?.length === 0) patch = { ...patch, errors: undefined }
    const removed = Object.keys(patch).filter((k) => patch[k as keyof AnnotationPatch] === undefined)
    items = items.map((a) => {
      if (a.id !== id) return a
      const next: Record<string, unknown> = { ...a, ...patch, updatedAt: now().toISOString() }
      for (const k of removed) delete next[k]
      return next as unknown as Annotation
    })
    dirty = true
    emit()
  }

  /** Marca como Resolvida (RESO-01); já Resolvida só troca o resumo (RESO-06). Não mexe em `updatedAt`. */
  function resolve(id: string, summary: string): 'resolved' | 'updated' | 'missing' {
    const found = items.find((a) => a.id === id)
    if (!found) return 'missing'
    const status = found.resolution ? 'updated' : 'resolved'
    items = items.map((a) => (a.id === id ? { ...a, resolution: { summary, at: now().toISOString() } } : a))
    dirty = true
    emit()
    return status
  }

  /** Grava uma Rodada de variantes (HIST-01). Ação do Claude: não mexe em `updatedAt`, como `resolve`. */
  function addRound(id: string, round: Omit<VariantRound, 'at'>): boolean {
    if (!items.some((a) => a.id === id)) return false
    const stamped: VariantRound = { at: now().toISOString(), ...round }
    items = items.map((a) => (a.id === id ? { ...a, variantRounds: [...(a.variantRounds ?? []), stamped] } : a))
    dirty = true
    emit()
    return true
  }

  /** Volta a anotação para aberta (RESO-03). `false` se não existe ou já está aberta. */
  function reopen(id: string): boolean {
    if (!items.find((a) => a.id === id)?.resolution) return false
    items = items.map((a) => {
      if (a.id !== id) return a
      const { resolution: _removed, ...rest } = a
      return rest
    })
    dirty = true
    emit()
    return true
  }

  /** AJUS-02: reabre a Resolvida com um comentário novo do dev; guarda o resumo do Claude como contexto. */
  function followUp(id: string, note: string): boolean {
    const a = items.find((x) => x.id === id)
    if (!a || !note.trim()) return false
    const at = now().toISOString()
    const entry: FollowUp = { note: note.trim(), at, ...(a.resolution && { after: a.resolution.summary }) }
    items = items.map((x) => {
      if (x.id !== id) return x
      const { resolution: _removed, ...rest } = x
      return { ...rest, followUps: [...(x.followUps ?? []), entry], updatedAt: at }
    })
    dirty = true
    emit()
    return true
  }

  /** AJUS-06: Editar numa anotação com ajuste mexe no último ajuste (o que vai pro Claude), não na nota original. */
  function editFollowUp(id: string, note: string): boolean {
    const a = items.find((x) => x.id === id)
    const last = a?.followUps?.at(-1)
    if (!a || !last || last.sentAt || !note.trim()) return false // AJUS-07: o que já foi pro Claude não muda
    const at = now().toISOString()
    items = items.map((x) => (x.id === id ? { ...x, followUps: [...a.followUps!.slice(0, -1), { ...last, note: note.trim() }], updatedAt: at } : x))
    dirty = true
    emit()
    return true
  }

  /**
   * AJUS-07: o texto pendente de cada anotação foi pro Claude (o último ajuste, ou a nota original se não houver
   * ajuste). Ação do envio, não do dev: não mexe em `updatedAt`; um emit só para o lote. Devolve quantas marcou.
   */
  function markSent(ids: readonly string[]): number {
    const want = new Set(ids)
    const at = now().toISOString()
    let marked = 0
    items = items.map((x) => {
      if (!want.has(x.id)) return x
      const last = x.followUps?.at(-1)
      if (isSent(x)) return x
      marked++
      return last ? { ...x, followUps: [...x.followUps!.slice(0, -1), { ...last, sentAt: at }] } : { ...x, sentAt: at }
    })
    if (marked) {
      dirty = true
      emit()
    }
    return marked
  }

  return {
    add({ errors, ...rest }: AnnotationDraft, element?: Element): Annotation {
      const ts = now().toISOString()
      const draft = errors?.length ? { ...rest, errors } : rest
      const a: Annotation = { ...draft, id: uuid(), number: nextNumber++, createdAt: ts, updatedAt: ts }
      items = [...items, a]
      if (element) refs.set(a.id, new WeakRef(element))
      dirty = true
      emit()
      return a
    },
    update,
    resolve,
    reopen,
    followUp,
    editFollowUp,
    markSent,
    addRound,
    updateNote: (id: string, note: string): void => update(id, { note }),
    /**
     * Anotações de um .zip de outro PxA (IMPO-03/06/07): `id` já presente é ignorado, o número é
     * novo na sequência da aba e `importedFrom` guarda o original. Devolve quantas entraram.
     */
    importAnnotations(list: readonly Annotation[], origin: string): number {
      const known = new Set(items.map((a) => a.id))
      const fresh: Annotation[] = []
      for (const a of list) {
        if (known.has(a.id)) continue
        known.add(a.id)
        fresh.push({ ...a, number: nextNumber++, importedFrom: a.importedFrom ?? { origin, number: a.number } })
      }
      if (fresh.length === 0) return 0
      items = [...items, ...fresh]
      dirty = true
      emit()
      return fresh.length
    },
    /** Não marca dirty: apagar não cria trabalho a perder. */
    remove(id: string): void {
      items = items.filter((a) => a.id !== id)
      refs.delete(id)
      emit()
    },
    clear(): void {
      items = []
      refs.clear()
      nextNumber = 1 // NUMB-01: Limpar tudo recomeça a numeração (excluir uma só continua sem renumerar, PAIN-04)
      dirty = false
      emit()
    },
    list: (): readonly Annotation[] => items,
    get: (id: string): Annotation | undefined => items.find((a) => a.id === id),
    refOf: (id: string): WeakRef<Element> | undefined => refs.get(id),
    /** Guarda o nó reencontrado pelo seletor para não buscar de novo a cada frame. */
    rememberRef(id: string, element: Element): void {
      if (items.some((a) => a.id === id)) refs.set(id, new WeakRef(element))
    },
    /** Só o export .zip chama isto; copiar markdown não leva os prints. */
    markExported(): void {
      dirty = false
      emit()
    },
    isDirty: (): boolean => dirty,
    /** O que precisa ser salvo além das anotações (PERS-01). */
    meta: () => ({ nextNumber, dirty }),
    subscribe(l: Listener): () => void {
      listeners.add(l)
      return () => listeners.delete(l)
    },
  }
}

export type AnnotationStore = ReturnType<typeof createStore>
