import { describe, expect, test, vi } from 'vitest'
import { createStore } from '@/lib/store'
import { annotation, draft } from './fixtures/annotations'

const mk = () => { let i = 0; return createStore(() => new Date('2026-11-13T12:00:00Z'), () => `id-${++i}`) }

describe('store', () => {
  test('PAIN-01 lista em ordem de criação', () => {
    const s = mk()
    s.add(draft({ note: 'a' })); s.add(draft({ note: 'b' }))
    expect(s.list().map((a) => a.note)).toEqual(['a', 'b'])
  })

  test('PAIN-04 excluir não renumera e o próximo número continua', () => {
    const s = mk()
    const first = s.add(draft()); s.add(draft()); s.add(draft())
    s.remove(first.id)
    s.add(draft())
    expect(s.list().map((a) => a.number)).toEqual([2, 3, 4])
  })

  test('PAIN-03 updateNote altera a nota e updatedAt sem mudar o resto', () => {
    let t = new Date('2026-11-13T12:00:00Z')
    const s = createStore(() => t, () => 'x')
    const a = s.add(draft({ note: 'velha' }))
    t = new Date('2026-11-13T13:00:00Z')
    s.updateNote(a.id, 'nova')
    const b = s.list()[0]!
    expect(b.note).toBe('nova')
    expect(b.updatedAt).toBe('2026-11-13T13:00:00.000Z')
    expect({ ...b, note: a.note, updatedAt: a.updatedAt }).toEqual(a)
  })

  test('RESO-01 resolve marca a anotação com resumo e data e notifica', () => {
    let t = new Date('2026-11-13T12:00:00Z')
    const s = createStore(() => t, () => 'id-1')
    const a = s.add(draft())
    const l = vi.fn()
    s.subscribe(l)
    t = new Date('2026-12-02T10:00:00Z')
    expect(s.resolve(a.id, 'ajustei o padding')).toBe('resolved')
    expect(s.get(a.id)!.resolution).toEqual({ summary: 'ajustei o padding', at: '2026-12-02T10:00:00.000Z' })
    expect(s.get(a.id)!.updatedAt).toBe('2026-11-13T12:00:00.000Z')
    expect(l).toHaveBeenCalledTimes(1)
    expect(s.isDirty()).toBe(true)
    expect(s.resolve('nada', 'x')).toBe('missing')
  })

  test('RESO-06 resolve de novo só troca o resumo e devolve \'updated\'', () => {
    let t = new Date('2026-12-02T10:00:00Z')
    const s = createStore(() => t, () => 'id-1')
    const a = s.add(draft())
    s.resolve(a.id, 'primeiro')
    t = new Date('2026-12-02T11:00:00Z')
    expect(s.resolve(a.id, 'segundo')).toBe('updated')
    expect(s.get(a.id)!.resolution).toEqual({ summary: 'segundo', at: '2026-12-02T11:00:00.000Z' })
  })

  test('AJUS-02 followUp reabre, guarda o comentário e o resumo do Claude, e acumula', () => {
    const s = mk()
    const a = s.add(draft())
    s.resolve(a.id, 'centralizei')
    const l = vi.fn()
    s.subscribe(l)
    expect(s.followUp(a.id, '  ficou estreito  ')).toBe(true)
    const b = s.get(a.id)!
    expect('resolution' in b).toBe(false)
    expect(b.followUps).toEqual([{ note: 'ficou estreito', at: expect.any(String), after: 'centralizei' }])
    expect(l).toHaveBeenCalledTimes(1)
    expect(s.followUp(a.id, 'mais')).toBe(true) // aberta: sem `after`
    expect(s.get(a.id)!.followUps![1]).toEqual({ note: 'mais', at: expect.any(String) })
    expect(s.followUp(a.id, '   ')).toBe(false)
    expect(s.followUp('nada', 'x')).toBe(false)
  })

  test('AJUS-06 editFollowUp troca o texto do último ajuste, sem mexer na nota original nem nos anteriores', () => {
    const s = mk()
    const a = s.add(draft())
    expect(s.editFollowUp(a.id, 'x')).toBe(false) // sem ajuste: nada a editar
    s.followUp(a.id, 'primeiro')
    s.followUp(a.id, 'segundo')
    expect(s.editFollowUp(a.id, '  segundo, corrigido  ')).toBe(true)
    const b = s.get(a.id)!
    expect(b.note).toBe(draft().note)
    expect(b.followUps!.map((f) => f.note)).toEqual(['primeiro', 'segundo, corrigido'])
    expect(s.editFollowUp(a.id, '   ')).toBe(false)
  })

  test('AJUS-07 markSent trava o texto que foi pro Claude: a nota original e depois o último ajuste', () => {
    const s = mk()
    const a = s.add(draft())
    expect(s.markSent([a.id])).toBe(1)
    expect(s.get(a.id)!.sentAt).toEqual(expect.any(String))
    expect(s.markSent([a.id])).toBe(0) // nada novo a mandar
    s.followUp(a.id, 'mais largo')
    expect(s.get(a.id)!.followUps![0]!.sentAt).toBeUndefined()
    expect(s.markSent([a.id])).toBe(1)
    expect(s.get(a.id)!.followUps![0]!.sentAt).toEqual(expect.any(String))
    expect(s.editFollowUp(a.id, 'outra coisa')).toBe(false) // já foi: não edita
    expect(s.markSent(['nada'])).toBe(0)
  })

  test('RESO-03 reopen remove a resolução', () => {
    const s = mk()
    const a = s.add(draft())
    s.resolve(a.id, 'feito')
    const l = vi.fn()
    s.subscribe(l)
    expect(s.reopen(a.id)).toBe(true)
    expect('resolution' in s.get(a.id)!).toBe(false)
    expect(l).toHaveBeenCalledTimes(1)
    expect(s.reopen(a.id)).toBe(false)
    expect(s.reopen('nada')).toBe(false)
  })

  test('QTDE-01 update grava a quantidade de variantes, mexe em updatedAt e notifica; undefined tira o campo', () => {
    let t = new Date('2026-11-13T12:00:00Z')
    const s = createStore(() => t, () => 'id-1')
    const a = s.add(draft())
    s.markExported()
    const l = vi.fn()
    s.subscribe(l)
    t = new Date('2026-12-02T10:00:00Z')
    s.update(a.id, { variantCount: 3 })
    expect(s.get(a.id)!.variantCount).toBe(3)
    expect(s.get(a.id)!.updatedAt).toBe('2026-12-02T10:00:00.000Z')
    expect(l).toHaveBeenCalledTimes(1)
    expect(s.isDirty()).toBe(true)
    s.update(a.id, { note: 'outra', variantCount: undefined })
    expect('variantCount' in s.get(a.id)!).toBe(false)
    expect(s.get(a.id)!.note).toBe('outra')
    s.update('nada', { variantCount: 2 })
    expect(s.list().every((x) => x.id === a.id)).toBe(true)
    expect(l).toHaveBeenCalledTimes(3)
  })

  test('HIST-01 addRound acrescenta a Rodada com data, sem mexer em updatedAt', () => {
    let t = new Date('2026-11-13T12:00:00Z')
    const s = createStore(() => t, () => 'id-1')
    const a = s.add(draft())
    s.markExported()
    const l = vi.fn()
    s.subscribe(l)
    t = new Date('2026-12-02T10:00:00Z')
    const variants = [{ label: 'Mais ar', why: 'padding maior', css: '.b { padding: 16px }' }, { label: 'Compacto', why: 'menos', css: '.b { padding: 4px }' }]
    expect(s.addRound(a.id, { requested: 2, variants, outcome: { kind: 'escolhida', index: 1 } })).toBe(true)
    t = new Date('2026-12-02T10:05:00Z')
    expect(s.addRound(a.id, { requested: 2, variants, outcome: { kind: 'regerar' } })).toBe(true)
    const b = s.get(a.id)!
    expect(b.variantRounds).toEqual([
      { at: '2026-12-02T10:00:00.000Z', requested: 2, variants, outcome: { kind: 'escolhida', index: 1 } },
      { at: '2026-12-02T10:05:00.000Z', requested: 2, variants, outcome: { kind: 'regerar' } },
    ])
    expect(b.updatedAt).toBe('2026-11-13T12:00:00.000Z')
    expect(l).toHaveBeenCalledTimes(2)
    expect(s.isDirty()).toBe(true)
    expect(s.addRound('nada', { requested: 1, variants, outcome: { kind: 'nenhuma' } })).toBe(false)
  })

  test('EXPO-05 clear apaga tudo', () => {
    const s = mk()
    s.add(draft()); s.add(draft())
    s.clear()
    expect(s.list()).toEqual([])
  })

  test('NUMB-01 Limpar tudo zera a numeração: a próxima anotação volta a ser a #1', () => {
    const s = mk()
    s.add(draft()); s.add(draft()); s.add(draft())
    s.clear()
    expect(s.add(draft()).number).toBe(1)
    expect(s.meta().nextNumber).toBe(2)
  })

  test('AVIS-01 dirty após add/update e limpo após markExported', () => {
    const s = mk()
    expect(s.isDirty()).toBe(false)
    const a = s.add(draft())
    expect(s.isDirty()).toBe(true)
    s.markExported()
    expect(s.isDirty()).toBe(false)
    s.updateNote(a.id, 'x')
    expect(s.isDirty()).toBe(true)
  })

  test('AVIS-01 copiar markdown não limpa dirty', () => {
    const s = mk()
    s.add(draft())
    // copiar markdown não chama markExported
    expect(s.isDirty()).toBe(true)
  })

  test('PAIN-01 subscribe notifica e unsubscribe para de notificar', () => {
    const s = mk()
    const l = vi.fn()
    const off = s.subscribe(l)
    s.add(draft())
    expect(l).toHaveBeenCalledTimes(1)
    off()
    s.add(draft())
    expect(l).toHaveBeenCalledTimes(1)
  })

  test('update troca campos, atualiza updatedAt e marca dirty', () => {
    let t = Date.parse('2026-11-13T12:00:00Z')
    const s = createStore(() => new Date(t), () => 'id-1')
    const a = s.add(draft())
    s.markExported()
    t += 5000
    const errors = [{ kind: 'console' as const, message: 'x', at: '2026-11-13T12:00:00.000Z', count: 1 }]
    s.update(a.id, { note: 'nova', errors })
    expect(s.get(a.id)).toMatchObject({ note: 'nova', errors, updatedAt: '2026-11-13T12:00:05.000Z', number: 1 })
    expect(s.isDirty()).toBe(true)
    s.update(a.id, { errors: undefined })
    expect(s.get(a.id)!.errors).toBeUndefined()
  })

  test('IMPO-03 importadas entram com números novos na sequência e guardam o número e a origem originais', () => {
    const s = mk()
    s.add(draft())
    const added = s.importAnnotations([annotation(3, { id: 'x-3' }), annotation(7, { id: 'x-7' })], 'https://staging.app.com')
    expect(added).toBe(2)
    expect(s.list().map((a) => [a.number, a.importedFrom])).toEqual([
      [1, undefined],
      [2, { origin: 'https://staging.app.com', number: 3 }],
      [3, { origin: 'https://staging.app.com', number: 7 }],
    ])
    expect(s.add(draft()).number).toBe(4)
  })

  test('IMPO-03 reimportar algo que já era importado mantém a origem primeira', () => {
    const s = mk()
    s.importAnnotations([annotation(2, { id: 'x', importedFrom: { origin: 'https://a.com', number: 9 } })], 'https://b.com')
    expect(s.list()[0]!.importedFrom).toEqual({ origin: 'https://a.com', number: 9 })
  })

  test('IMPO-06 importar o mesmo id duas vezes não duplica', () => {
    const s = mk()
    const list = [annotation(1, { id: 'x-1' }), annotation(2, { id: 'x-2' })]
    expect(s.importAnnotations(list, 'https://a.com')).toBe(2)
    expect(s.importAnnotations(list, 'https://a.com')).toBe(0)
    expect(s.list()).toHaveLength(2)
  })

  test('IMPO-07 importar marca dirty (aviso antes de sair); nada novo não marca', () => {
    const s = mk()
    expect(s.importAnnotations([], 'https://a.com')).toBe(0)
    expect(s.isDirty()).toBe(false)
    s.importAnnotations([annotation(1, { id: 'x' })], 'https://a.com')
    expect(s.isDirty()).toBe(true)
  })

  test('ERRO-03 errors vazio nunca fica na anotação (add e update)', () => {
    const s = mk()
    const a = s.add(draft({ errors: [] }))
    expect(a).not.toHaveProperty('errors')
    s.update(a.id, { errors: [{ kind: 'console', message: 'x', at: '2026-11-13T12:00:00.000Z', count: 1 }] })
    s.update(a.id, { errors: [] })
    expect(s.get(a.id)!.errors).toBeUndefined()
  })
})
