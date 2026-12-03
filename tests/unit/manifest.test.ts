import { describe, expect, test } from 'vitest'
import { buildManifest, parseManifest, SCHEMA_VERSION } from '@/lib/manifest'
import { originalShotName } from '@/lib/export-names'
import { annotation } from './fixtures/annotations'
import type { VariantRound } from '@/lib/types'

const meta = { origin: 'http://localhost:3000', exportedAt: new Date('2026-11-14T15:00:00Z') }
const drawing = { strokes: [{ tool: 'arrow' as const, color: '#ff3e7f', points: [[0, 0], [10, 10]] as Array<[number, number]> }], block: 4, composite: new Blob(['x']) }

const ROUND: VariantRound = {
  at: '2026-12-02T10:00:00.000Z',
  requested: 2,
  variants: [{ label: 'Mais ar', why: 'padding maior', css: '.b { padding: 16px }' }, { label: 'Compacto', why: 'menos', css: '.b { padding: 4px }' }],
  outcome: { kind: 'escolhida', index: 1 },
}

describe('manifest', () => {
  test('IMPO-01 manifesto com versão, origem, data e anotações sem Blob (print por nome em shots/)', () => {
    const m = buildManifest([annotation(1), annotation(2, { shot: null })], meta)
    expect(m).toMatchObject({ schemaVersion: SCHEMA_VERSION, generator: 'PixelAnnotator', origin: 'http://localhost:3000', exportedAt: '2026-11-14T15:00:00.000Z' })
    expect(m.annotations[0]!.shot).toBe('shots/01.png')
    expect(m.annotations[1]!.shot).toBeNull()
    expect(JSON.stringify(m)).not.toContain('{}') // nenhum Blob virou objeto vazio
    expect(m.annotations[0]).toMatchObject({ id: 'id-1', number: 1, note: 'botões saindo pra fora do card', selector: '[data-testid="cliente-card"] > div.card-footer' })
  })

  test('IMPO-01 com Desenho: shot aponta o original e drawing aponta o composto', () => {
    const [a] = buildManifest([annotation(4, { drawing })], meta).annotations
    expect(a!.shot).toBe(originalShotName(4))
    expect(a!.shot).toBe('shots/04-original.png')
    expect(a!.drawing).toEqual({ strokes: drawing.strokes, block: 4, file: 'shots/04.png' })
  })

  test('IMPO-01 ida e volta pelo JSON preserva os campos', () => {
    const errors = [{ kind: 'network' as const, message: 'GET http://x/a → 404', at: '2026-11-14T15:00:00.000Z', count: 1, method: 'GET', url: 'http://x/a', status: 404 }]
    const m = buildManifest([annotation(1, { errors, importedFrom: { origin: 'https://a.com', number: 5 } })], meta)
    const parsed = parseManifest(JSON.stringify(m))
    expect(parsed).toEqual({ ok: true, manifest: m })
  })

  test('RESO-04 pxa.json leva resolution e um pxa.json sem resolution continua válido; schemaVersion 1', () => {
    const resolution = { summary: 'feito', at: '2026-12-02T10:00:00.000Z' }
    const m = buildManifest([annotation(1, { resolution }), annotation(2)], meta)
    expect(m.schemaVersion).toBe(1)
    expect(m.annotations[0]!.resolution).toEqual(resolution)
    expect('resolution' in m.annotations[1]!).toBe(false)
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
    const bad = JSON.parse(JSON.stringify(m))
    bad.annotations[0].resolution = { summary: 5 }
    const parsed = parseManifest(JSON.stringify(bad))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect('resolution' in parsed.manifest.annotations[0]!).toBe(false)
      expect(parsed.manifest.annotations[0]!.id).toBe('id-1')
    }
  })

  test('HIST-04 pxa.json leva variantCount e variantRounds; ida e volta preserva; schemaVersion 1', () => {
    const m = buildManifest([annotation(1, { variantCount: 3, variantRounds: [ROUND] }), annotation(2)], meta)
    expect(m.schemaVersion).toBe(1)
    expect(m.annotations[0]).toMatchObject({ variantCount: 3, variantRounds: [ROUND] })
    expect('variantRounds' in m.annotations[1]!).toBe(false)
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
  })

  test('AJUS-02 followUps vão no pxa.json e voltam; os inválidos somem sem derrubar a anotação', () => {
    const asks = [{ note: 'mais largo', at: '2026-12-03T10:00:00.000Z', after: 'centralizei' }]
    const m = buildManifest([annotation(1, { followUps: asks })], meta)
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
    const bad = JSON.parse(JSON.stringify(m))
    bad.annotations[0].followUps = [{ note: 1 }, asks[0], 'x']
    const parsed = parseManifest(JSON.stringify(bad))
    expect(parsed.ok && parsed.manifest.annotations[0]!.followUps).toEqual(asks)
  })

  test('AJUS-07 sentAt (o que já foi pro Claude) vai e volta; inválido some sem derrubar nada', () => {
    const asks = [{ note: 'mais largo', at: '2026-12-03T10:00:00.000Z', sentAt: '2026-12-03T10:00:01.000Z' }]
    const m = buildManifest([annotation(1, { sentAt: '2026-12-03T09:00:00.000Z', followUps: asks })], meta)
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
    const bad = JSON.parse(JSON.stringify(m))
    bad.annotations[0].sentAt = 5
    const parsed = parseManifest(JSON.stringify(bad))
    expect(parsed.ok && 'sentAt' in parsed.manifest.annotations[0]!).toBe(false)
    expect(parsed.ok && parsed.manifest.annotations[0]!.followUps).toEqual(asks)
  })

  test('REGE-01 Rodada com desfecho regerar sobrevive à ida e volta', () => {
    const m = buildManifest([annotation(1, { variantRounds: [{ ...ROUND, outcome: { kind: 'regerar' } }] })], meta)
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
  })

  test('HIST-04 Rodada inválida é descartada sem derrubar a anotação nem as válidas', () => {
    const bad = JSON.parse(JSON.stringify(buildManifest([annotation(1, { variantRounds: [ROUND] })], meta)))
    const invalid = [
      { ...ROUND, at: 5 },
      { ...ROUND, requested: 7 },
      { ...ROUND, variants: [] },
      { ...ROUND, variants: [{ label: 'x', why: 'y' }] },
      { ...ROUND, outcome: { kind: 'escolhida', index: 2 } },
      { ...ROUND, outcome: { kind: 'misturar' } },
      { ...ROUND, outcome: { kind: 'talvez' } },
      'lixo',
    ]
    bad.annotations[0].variantRounds = [invalid[0], ROUND, ...invalid.slice(1)]
    const parsed = parseManifest(JSON.stringify(bad))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(parsed.manifest.annotations[0]!.variantRounds).toEqual([ROUND])
    bad.annotations[0].variantRounds = invalid
    const none = parseManifest(JSON.stringify(bad))
    if (none.ok) expect('variantRounds' in none.manifest.annotations[0]!).toBe(false)
    else throw new Error(none.error)
    bad.annotations[0].variantRounds = 'x'
    const notArray = parseManifest(JSON.stringify(bad))
    if (notArray.ok) expect('variantRounds' in notArray.manifest.annotations[0]!).toBe(false)
    else throw new Error(notArray.error)
  })

  test('QTDE-04 variantCount fora de 1–4 é descartado (vale 1); ausente continua válido', () => {
    for (const variantCount of [0, 5, 2.5, '3', null]) {
      const bad = JSON.parse(JSON.stringify(buildManifest([annotation(1)], meta)))
      bad.annotations[0].variantCount = variantCount
      const parsed = parseManifest(JSON.stringify(bad))
      if (!parsed.ok) throw new Error(parsed.error)
      expect('variantCount' in parsed.manifest.annotations[0]!).toBe(false)
    }
    for (const variantCount of [1, 2, 3, 4] as const) {
      const m = buildManifest([annotation(1, { variantCount })], meta)
      expect(parseManifest(JSON.stringify(m))).toEqual({ ok: true, manifest: m })
    }
  })

  test('IMPO-02 JSON inválido', () => {
    expect(parseManifest('{nada')).toEqual({ ok: false, error: 'pxa.json inválido.' })
  })

  test('IMPO-02 schemaVersion desconhecida', () => {
    const m = { ...buildManifest([], meta), schemaVersion: 99 }
    expect(parseManifest(JSON.stringify(m))).toEqual({ ok: false, error: 'pxa.json com versão 99 desconhecida.' })
  })

  test('IMPO-02 forma inválida (anotação sem seletor, lista ausente)', () => {
    const m = buildManifest([annotation(1)], meta)
    const broken = { ...m, annotations: [{ ...m.annotations[0], selector: 3 }] }
    expect(parseManifest(JSON.stringify(broken))).toEqual({ ok: false, error: 'pxa.json inválido.' })
    expect(parseManifest(JSON.stringify({ schemaVersion: 1 }))).toEqual({ ok: false, error: 'pxa.json inválido.' })
    expect(parseManifest('null')).toEqual({ ok: false, error: 'pxa.json inválido.' })
  })
})
