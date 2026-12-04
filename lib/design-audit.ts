import { deltaE, hex2, parseCssColor, toHex, type Rgba } from './color'
import { defineMessages } from './i18n'

type Subject = [one: string, many: string]
// IDIO-04: textos do Raio-X (relatório, cabeçalho e nota do Achado).
const m = defineMessages(
  {
    use: (v: string) => `use ${v}`,
    useEither: (lo: number, hi: number) => `use ${lo}px or ${hi}px`,
    colorTitle: 'Colors', colorSubjectOne: 'color', colorSubjectMany: 'colors', colorSimilar: 'similar',
    sizeTitle: 'Font sizes', sizeSubjectOne: 'font size', sizeSubjectMany: 'font sizes', sizeSimilar: 'similar',
    familyTitle: 'Families', familySubjectOne: 'family', familySubjectMany: 'families', familySimilar: 'similar',
    spacingTitle: 'Spacing', spacingSubjectOne: 'spacing value', spacingSubjectMany: 'spacing values', spacingSimilar: 'similar',
    findingOne: 'finding', findingMany: 'findings',
    noFindings: 'No findings',
    offScaleCount: (count: string, scale: number) => `${count} off the ${scale}px scale`,
    scaleNotice: (pct: number, scale: number) => `Only ${pct}% of spacing values follow the ${scale}px scale: the page may use another scale.`,
    offScale: (scale: number) => `off the ${scale}px scale`,
    similar: (word: string, to: string) => `${word} to ${to}`,
    defaultFont: (long: boolean, to: string) => `${long ? 'is the ' : ''}browser default font (the page uses ${to})`,
    elementOne: 'element', elementMany: 'elements',
  },
  {
    use: (v) => `usar ${v}`,
    useEither: (lo, hi) => `usar ${lo}px ou ${hi}px`,
    colorTitle: 'Cores', colorSubjectOne: 'cor', colorSubjectMany: 'cores', colorSimilar: 'parecida',
    sizeTitle: 'Tamanhos de fonte', sizeSubjectOne: 'tamanho de fonte', sizeSubjectMany: 'tamanhos de fonte', sizeSimilar: 'parecido',
    familyTitle: 'Famílias', familySubjectOne: 'família', familySubjectMany: 'famílias', familySimilar: 'parecida',
    spacingTitle: 'Espaçamentos', spacingSubjectOne: 'espaçamento', spacingSubjectMany: 'espaçamentos', spacingSimilar: 'parecido',
    findingOne: 'achado', findingMany: 'achados',
    noFindings: 'Nenhum achado',
    offScaleCount: (count, scale) => `${count} fora da escala de ${scale}px`,
    scaleNotice: (pct, scale) => `Só ${pct}% dos espaçamentos seguem a escala de ${scale}px: a página talvez use outra escala.`,
    offScale: (scale) => `fora da escala de ${scale}px`,
    similar: (word, to) => `${word} com ${to}`,
    defaultFont: (long, to) => `${long ? 'é a ' : ''}fonte padrão do navegador (a página usa ${to})`,
    elementOne: 'elemento', elementMany: 'elementos',
  },
)

export const SPACING_PROPS = [
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'row-gap', 'column-gap',
] as const
export type SpacingProp = (typeof SPACING_PROPS)[number]

/** Estilos computados crus de um elemento visível (DETE-01). */
export interface AuditSample {
  /** background-color */
  background: string
  /** color (só com texto próprio) e border-*-color (só com borda > 0) */
  colors: string[]
  /** Largura × altura do elemento: diz quanto da página uma cor de fundo pinta. */
  area: number
  /** Vazios quando o elemento não tem texto próprio. */
  fontSize: string
  fontFamily: string
  spacings: Array<{ prop: SpacingProp; value: string }>
}

export type AuditScale = 4 | 8
export type AuditFlag = 'off-scale' | 'similar' | 'default-font'
export type AuditKind = 'color' | 'font-size' | 'font-family' | 'spacing'

export interface AuditEntry {
  value: string
  /** Nº de elementos distintos que usam o valor. */
  count: number
  /** Índices das amostras (elementos) que usam o valor. */
  elements: number[]
  flags: AuditFlag[]
  /** Valor de referência do Achado: semente parecida ou família dominante. */
  similarTo?: string
  /** Usos da referência (`similarTo`), para dizer quão mais usada ela é. */
  similarCount?: number
  /** Cores: variantes imperceptíveis (ΔE < 1) somadas a esta linha. */
  variants?: string[]
  /** Espaçamentos: propriedades onde aparece (lados juntos viram o nome base). */
  props?: string[]
  /** O que usar no lugar (DETE-05). */
  suggestion?: string
}

export interface AuditReport {
  scale: AuditScale
  colors: AuditEntry[]
  fontSizes: AuditEntry[]
  families: AuditEntry[]
  spacings: AuditEntry[]
  /** Espaçamentos distintos fora da escala. */
  offScale: number
  /** Fração dos usos de espaçamento que estão na escala (1 sem espaçamentos). Abaixo de 0,5 a escala não serve à página. */
  scaleFit: number
}

/** ΔE76 em Lab: ~2,3 é o limiar perceptível; até 5 é "quase igual". */
const SIMILAR_DELTA_E = 5
/** Abaixo disso ninguém vê a diferença (arredondamento de oklch()/color-mix()): é a mesma cor. */
const SAME_COLOR_DELTA_E = 1
/** Tamanhos de fonte a até 1px são "quase iguais". */
const SIMILAR_FONT_PX = 1
/** Folga para valores subpixel (rem/em/zoom). */
const SCALE_TOLERANCE = 0.5
/** Valores fora dos múltiplos aceitos em cada escala: meios passos do Tailwind (px, 0.5, 1.5, 2.5, 3.5) e hairlines. */
const SCALE_EXTRAS: Record<AuditScale, number[]> = { 4: [1, 2, 6, 10, 14], 8: [1, 2, 4] }
/** Famílias que o navegador usa quando ninguém escolheu uma (corpo, botões, campos). */
const DEFAULT_FAMILIES = new Set([
  'times new roman', 'times', 'serif', 'sans-serif', 'system-ui', 'ui-sans-serif', '-apple-system', 'blinkmacsystemfont',
  'arial', 'helvetica', 'segoe ui', 'roboto',
])

const round2 = (n: number) => Math.round(n * 100) / 100

/** Cor visível → `#rrggbb` (opaca) ou `#rrggbbaa`. */
function hexOf(c: Rgba): string {
  const base = toHex(c.r, c.g, c.b)
  return c.a >= 1 ? base : `${base}${hex2(c.a * 255)}`
}

/** Cor computada → sRGB visível, ou `null` para transparente e formato desconhecido (DETE-08). */
function visibleColor(css: string): Rgba | null {
  const c = parseCssColor(css)
  return c && c.a > 0 ? c : null
}

/** Cor computada → `#rrggbb` (opaca) ou `#rrggbbaa`; `null` para transparente ou formato desconhecido (DETE-08). */
export function normalizeColor(css: string): string | null {
  const c = visibleColor(css)
  return c && hexOf(c)
}

/** Distância perceptual ΔE76 entre duas cores CSS (Infinity se alguma não for cor). */
export function colorDistance(a: string, b: string): number {
  const ca = parseCssColor(a)
  const cb = parseCssColor(b)
  return ca && cb ? deltaE(ca, cb) : Infinity
}

/** `auto`/`normal`/percentual → null; negativos contam pelo valor absoluto. */
export function parsePx(v: string): number | null {
  const m = /^(-?\d*\.?\d+)px$/.exec(v.trim())
  return m ? round2(Math.abs(parseFloat(m[1]!))) : null
}

const near = (a: number, b: number) => Math.abs(a - b) < SCALE_TOLERANCE

/** Na escala: múltiplo dela ou um dos meios passos aceitos, com folga de 0,5px (DETE-03). */
export function isOnScale(px: number, scale: AuditScale): boolean {
  return near(px, Math.round(px / scale) * scale) || SCALE_EXTRAS[scale].some((e) => near(px, e))
}

/** Valores aceitos logo abaixo e logo acima de `px` (sugestão da nota). */
export function scaleNeighbors(px: number, scale: AuditScale): [number, number] {
  const lo = Math.floor(px / scale) * scale
  const candidates = [lo, lo + scale, ...SCALE_EXTRAS[scale]]
  const below = Math.max(...candidates.filter((c) => c <= px))
  const above = Math.min(...candidates.filter((c) => c >= px))
  return [below, above]
}

const firstFamily = (family: string) => (family.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '')

type Groups = Map<string, Set<number>>

function add<T>(groups: Map<string, Set<T>>, key: string, item: T) {
  let set = groups.get(key)
  if (!set) groups.set(key, (set = new Set()))
  set.add(item)
}

/** Memo por varredura: a página tem poucos valores distintos repetidos em milhares de elementos. */
function memo<T>(fn: (v: string) => T): (v: string) => T {
  const cache = new Map<string, T>()
  return (v) => {
    if (!cache.has(v)) cache.set(v, fn(v))
    return cache.get(v)!
  }
}

const toEntries = (groups: Groups): AuditEntry[] =>
  [...groups].map(([value, set]) => ({ value, count: set.size, elements: [...set], flags: [] as AuditFlag[] }))

/** A entrada é um Achado (tem alguma marca). */
export const isFinding = (e: AuditEntry): boolean => e.flags.length > 0

const byUse = (a: AuditEntry, b: AuditEntry) => b.count - a.count || a.value.localeCompare(b.value)
/** Achados primeiro, depois os mais usados (DETE-09). */
const sortEntries = (entries: AuditEntry[]) => entries.sort((a, b) => Number(isFinding(b)) - Number(isFinding(a)) || byUse(a, b))

/** Quando um valor parecido é "perdido" e não token (DETE-03). */
const RARITY = {
  /** A referência tem ao menos 3× os usos do valor: sem referência clara não há o que corrigir. */
  ratio: 3,
  /** Até 2 usos sempre podem ser perdidos; acima disso, até 10% dos usos da referência… */
  floor: 2,
  share: 0.1,
  /** …e nunca mais de 5 (um valor usado 6+ vezes é escolha, não acidente). */
  cap: 5,
  /** Cor de fundo que pinta 10%+ da página é superfície, nunca perdida. */
  surface: 0.1,
}

/** Raro perto da referência: dois valores bem usados são tokens; dois raros não têm referência clara. */
const rareNear = (entry: AuditEntry, ref: AuditEntry) =>
  ref.count >= entry.count * RARITY.ratio && entry.count <= Math.min(RARITY.cap, Math.max(RARITY.floor, Math.floor(ref.count * RARITY.share)))

interface Similarity<K> {
  key(e: AuditEntry): K
  distance(a: K, b: K): number
  /** Até essa distância é "parecido". */
  near: number
  /** Abaixo dessa distância é o mesmo valor (diferença imperceptível): junta na semente. */
  same?: number
  /** Pode ser Achado? (ex: superfície grande nunca é cor perdida) */
  canStray?(e: AuditEntry): boolean
}

/**
 * Agrupamento por semente, em ordem de uso. Perto de uma semente e abaixo de `same`: é o mesmo valor e
 * junta nela (variante). Perto e raro: Achado "parecido". Perto mas bem usado, ou longe: vira semente
 * (é token). Devolve as entradas que sobraram.
 */
function markSimilar<K>(entries: AuditEntry[], sim: Similarity<K>): AuditEntry[] {
  const seeds: Array<{ entry: AuditEntry; key: K }> = []
  const folded = new Set<AuditEntry>()
  for (const entry of [...entries].sort(byUse)) {
    const k = sim.key(entry)
    const same = sim.same !== undefined ? seeds.find((s) => sim.distance(s.key, k) < sim.same!)?.entry : undefined
    if (same) {
      same.elements = [...new Set([...same.elements, ...entry.elements])]
      same.count = same.elements.length
      same.variants = [...(same.variants ?? []), entry.value]
      folded.add(entry)
      continue
    }
    const seed = seeds.find((s) => sim.distance(s.key, k) <= sim.near)?.entry
    if (seed && (sim.canStray?.(entry) ?? true) && rareNear(entry, seed)) {
      entry.flags.push('similar')
      entry.similarTo = seed.value
      entry.similarCount = seed.count
      entry.suggestion = m('use')(seed.value)
    } else {
      seeds.push({ entry, key: k })
    }
  }
  return entries.filter((e) => !folded.has(e))
}

/** Família padrão do navegador em poucos elementos, quando a página escolheu outra (botão/campo sem `font: inherit`). */
function markDefaultFonts(families: AuditEntry[]) {
  const dominant = [...families].sort(byUse)[0]
  if (!dominant || DEFAULT_FAMILIES.has(dominant.value.toLowerCase())) return
  for (const f of families) {
    if (f === dominant || !DEFAULT_FAMILIES.has(f.value.toLowerCase()) || !rareNear(f, dominant)) continue
    f.flags.push('default-font')
    f.similarTo = dominant.value
    f.suggestion = m('use')('font-family: inherit')
  }
}

/** Propriedades na ordem do CSS; os 4 lados juntos viram `margin`/`padding`, os 2 gaps viram `gap`. */
function collapseProps(props: Set<SpacingProp>): string[] {
  const out: string[] = []
  for (const base of ['margin', 'padding'] as const) {
    const sides = (['top', 'right', 'bottom', 'left'] as const).map((s) => `${base}-${s}` as SpacingProp)
    if (sides.every((p) => props.has(p))) out.push(base)
    else out.push(...sides.filter((p) => props.has(p)))
  }
  if (props.has('row-gap') && props.has('column-gap')) out.push('gap')
  else out.push(...(['row-gap', 'column-gap'] as const).filter((p) => props.has(p)))
  return out
}

/** Agrupa as amostras em Cores, Tamanhos de fonte, Famílias e Espaçamentos e marca os Achados (DETE-02/03). */
export function buildAuditReport(samples: readonly AuditSample[], scale: AuditScale): AuditReport {
  const colors: Groups = new Map()
  const sizes: Groups = new Map()
  const families: Groups = new Map()
  const spacings: Groups = new Map()
  const spacingProps = new Map<string, Set<SpacingProp>>()
  const backgroundArea = new Map<string, number>()
  const rgbaOf = new Map<string, Rgba>()
  const color = memo((css) => {
    const c = visibleColor(css)
    if (!c) return null
    const hex = hexOf(c)
    if (!rgbaOf.has(hex)) rgbaOf.set(hex, c)
    return hex
  })
  const px = memo(parsePx)
  let pageArea = 0
  samples.forEach((s, i) => {
    pageArea = Math.max(pageArea, s.area)
    const bg = color(s.background)
    if (bg) {
      add(colors, bg, i)
      backgroundArea.set(bg, (backgroundArea.get(bg) ?? 0) + s.area)
    }
    for (const c of s.colors) {
      const hex = color(c)
      if (hex) add(colors, hex, i)
    }
    const size = px(s.fontSize)
    if (size !== null) add(sizes, `${size}px`, i)
    const family = firstFamily(s.fontFamily)
    if (family) add(families, family, i)
    for (const { prop, value } of s.spacings) {
      const n = px(value)
      if (!n) continue // 0 não é inconsistência; auto/percentual não têm valor de escala
      add(spacings, `${n}px`, i)
      add(spacingProps, `${n}px`, prop)
    }
  })

  const alpha255 = (c: Rgba) => Math.round(c.a * 255)
  const colorEntries = markSimilar(toEntries(colors), {
    key: (e) => rgbaOf.get(e.value)!,
    distance: (a, b) => (alpha255(a) === alpha255(b) ? deltaE(a, b) : Infinity), // translúcida não compara com opaca
    near: SIMILAR_DELTA_E,
    same: SAME_COLOR_DELTA_E,
    canStray: (e) => (backgroundArea.get(e.value) ?? 0) < pageArea * RARITY.surface, // superfície grande (ex: fundo da página) não é cor perdida
  })
  const sizeEntries = markSimilar(toEntries(sizes), { key: (e) => parseFloat(e.value), distance: (a, b) => Math.abs(a - b), near: SIMILAR_FONT_PX })
  const familyEntries = toEntries(families)
  markDefaultFonts(familyEntries)
  const spacingEntries = toEntries(spacings)
  for (const e of spacingEntries) {
    e.props = collapseProps(spacingProps.get(e.value)!)
    const px = parseFloat(e.value)
    if (isOnScale(px, scale)) continue
    const [lo, hi] = scaleNeighbors(px, scale)
    e.flags.push('off-scale')
    e.suggestion = lo > 0 && lo !== hi ? m('useEither')(lo, hi) : m('use')(`${hi}px`)
  }
  return {
    scale,
    colors: sortEntries(colorEntries),
    fontSizes: sortEntries(sizeEntries),
    families: sortEntries(familyEntries),
    spacings: sortEntries(spacingEntries),
    offScale: spacingEntries.filter(isFinding).length,
    scaleFit: fit(spacingEntries),
  }
}

/** Fração dos usos (elementos × valor) que estão na escala. */
function fit(spacings: AuditEntry[]): number {
  const total = spacings.reduce((n, e) => n + e.count, 0)
  return total ? spacings.reduce((n, e) => n + (isFinding(e) ? 0 : e.count), 0) / total : 1
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** Uma linha por tipo de seção: título no relatório, palavras na nota e no cabeçalho (lidos no idioma atual). */
interface KindInfo { readonly title: string; readonly subject: Subject; readonly similar: string; entries(r: AuditReport): AuditEntry[] }
const kind = (prefix: 'color' | 'size' | 'family' | 'spacing', entries: (r: AuditReport) => AuditEntry[]): KindInfo => ({
  get title() { return m(`${prefix}Title`) },
  get subject(): Subject { return [m(`${prefix}SubjectOne`), m(`${prefix}SubjectMany`)] },
  get similar() { return m(`${prefix}Similar`) },
  entries,
})
export const AUDIT_KINDS: Record<AuditKind, KindInfo> = {
  color: kind('color', (r) => r.colors),
  'font-size': kind('size', (r) => r.fontSizes),
  'font-family': kind('family', (r) => r.families),
  spacing: kind('spacing', (r) => r.spacings),
}

/** Seções na ordem do relatório. */
export const KIND_LIST = Object.keys(AUDIT_KINDS) as AuditKind[]

/** Cabeçalho do relatório (DETE-02): começa pelo número de Achados (DETE-09). */
export function auditHeadline(r: AuditReport): string {
  const count = (kind: AuditKind) => plural(AUDIT_KINDS[kind].entries(r).length, ...AUDIT_KINDS[kind].subject)
  const findings = KIND_LIST.reduce((n, kind) => n + AUDIT_KINDS[kind].entries(r).filter(isFinding).length, 0)
  return [
    findings ? plural(findings, m('findingOne'), m('findingMany')) : m('noFindings'),
    count('color'),
    count('font-size'),
    count('font-family'),
    m('offScaleCount')(plural(r.offScale, ...AUDIT_KINDS.spacing.subject), r.scale),
  ].join(' · ')
}

/** Abaixo disso a escala não serve à página: avisar em vez de confiar nos Achados de espaçamento. */
const SCALE_FIT_MIN = 0.5

/** Aviso de escala que não serve à página, ou `null`. */
export function scaleNotice(r: AuditReport): string | null {
  if (r.scaleFit >= SCALE_FIT_MIN) return null
  return m('scaleNotice')(Math.round(r.scaleFit * 100), r.scale)
}

/** Motivo de cada marca: curto na etiqueta do relatório, completo na nota. */
function reason(kind: AuditKind, flag: AuditFlag, e: AuditEntry, scale: number, long: boolean): string {
  if (flag === 'off-scale') return m('offScale')(scale)
  if (flag === 'similar') return `${m('similar')(AUDIT_KINDS[kind].similar, e.similarTo ?? '')}${long ? '' : ` (${e.similarCount}×)`}`
  return m('defaultFont')(long, e.similarTo ?? '')
}

/** Etiquetas da linha do relatório. */
export const flagTexts = (kind: AuditKind, e: AuditEntry, scale: number): string[] => e.flags.map((f) => reason(kind, f, e, scale, false))

/** Nota pré-preenchida do Achado: o que é, onde, por quê e o que usar (DETE-05). */
export function findingNote(kind: AuditKind, e: AuditEntry, scale: number): string {
  const where = e.props?.length ? ` (${e.props.join(', ')})` : ''
  const why = e.flags.map((f) => reason(kind, f, e, scale, true)).join('; ')
  const fix = e.suggestion ? `: ${e.suggestion}` : ''
  return `[Raio-X] ${AUDIT_KINDS[kind].subject[0]} ${e.value}${where} ${why}${fix} (${plural(e.count, m('elementOne'), m('elementMany'))})`
}
