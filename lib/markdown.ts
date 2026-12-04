import type { Annotation } from './types'
import { CATEGORY_ICON } from './viewport'
import { compactCss } from './css-filter'
import { originalShotName, shotName } from './export-names'
import { OUTER_HTML_LIMIT } from './outer-html'
import { hostOf, pad, plural, variantLetter } from './format'
import { errorCountLabel, errorText } from './error-log'
import { wantsVariants, type Orientation, type PageError, type RoundOutcome, type VariantRound } from './types'
import { defineMessages, formatDay, formatNumber } from './i18n'

// IDIO-04: o feedback.md, o "Copiar markdown" e o get_annotation seguem o idioma da interface.
const m = defineMessages(
  {
    component: 'Component',
    file: 'File',
    print: 'Screenshot',
    printUnavailable: 'unavailable',
    printTooBig: 'not sent (too large)',
    printPartial: ' (partial screenshot)',
    printAttached: 'image attached',
    withDrawing: ' (with drawing)',
    withDrawingOriginal: (file: string) => ` (with drawing; original at ${file})`,
    consoleErrors: '**Console errors:**',
    resolved: (day: string, summary: string) => `**Resolved** (${day}): ${summary}`,
    outcomeChosen: (letter: string) => `chosen: ${letter}`,
    outcomeNone: 'kept the original',
    outcomeRegenerate: 'asked for others',
    outcomeNoAnswer: 'no answer',
    outcomeDismissed: 'dismissed',
    outcomeReplaced: 'replaced by another round',
    followUpsTitle: '**Follow-ups requested after sending** (the last one is the current request; the note above is the original request):',
    followUpAfter: (after: string) => `After "${after}": `,
    requested: (n: number) => `- **Requested variants:** ${n} (required: propose ${n} variants with propose_variants before touching the code; do not ask the dev, they pick in PxA)`,
    variants: (n: number) => plural(n, 'variant', 'variants'),
    devAsked: (n: number) => ` (the dev asked for ${n})`,
    round: (n: number) => `Round ${n}`,
    chosenSuffix: ' (chosen)',
    variantsHeading: '### Variants',
    compactRounds: (rounds: number, last: string) => `**Variants:** ${plural(rounds, 'round', 'rounds')} · last: ${last}`,
    chosenSummary: (letter: string, label: string) => `chosen ${letter} "${label}"`,
    htmlTruncated: (limit: string) => `**HTML** (truncated at ${limit} characters):`,
    importedFrom: 'Imported from',
    selector: 'Selector',
    note: '**Note:**',
    css: '**Relevant CSS:**',
    portrait: 'portrait',
    landscape: 'landscape',
    title: (origin: string) => `# PxA feedback — ${origin}`,
    generatedAt: 'Generated at',
    annotations: 'Annotations',
    forClaude:
      '- **For Claude Code:** each section below is a visual fix. Use the component/file and the selector to find the code, the screen (category + width) to know which breakpoint to fix, and the screenshot to check. Resolve all of them.',
    compactTitle: (origin: string, n: number) => `# PxA · ${origin} · ${plural(n, 'visual fix', 'visual fixes')}`,
    variantsRequested: (n: number) => `${n} variants requested`,
    followUpAsked: 'Follow-up requested',
  },
  {
    component: 'Componente',
    file: 'Arquivo',
    print: 'Print',
    printUnavailable: 'indisponível',
    printTooBig: 'não enviado (grande demais)',
    printPartial: ' (print parcial)',
    printAttached: 'imagem anexada',
    withDrawing: ' (com desenho)',
    withDrawingOriginal: (file) => ` (com desenho; original em ${file})`,
    consoleErrors: '**Erros no console:**',
    resolved: (day, summary) => `**Resolvida** (${day}): ${summary}`,
    outcomeChosen: (letter) => `escolhida: ${letter}`,
    outcomeNone: 'ficou com o original',
    outcomeRegenerate: 'pediu outras',
    outcomeNoAnswer: 'sem resposta',
    outcomeDismissed: 'dispensada',
    outcomeReplaced: 'substituída por outra rodada',
    followUpsTitle: '**Ajustes pedidos depois do envio** (o último é o pedido atual; a nota acima é o pedido original):',
    followUpAfter: (after) => `Depois de "${after}": `,
    requested: (n) => `- **Variantes pedidas:** ${n} (obrigatório: proponha ${n} variantes com propose_variants antes de mexer no código; não pergunte ao dev, ele escolhe no PxA)`,
    variants: (n) => plural(n, 'variante', 'variantes'),
    devAsked: (n) => ` (o dev pediu ${n})`,
    round: (n) => `Rodada ${n}`,
    chosenSuffix: ' (escolhida)',
    variantsHeading: '### Variantes',
    compactRounds: (rounds, last) => `**Variantes:** ${plural(rounds, 'rodada', 'rodadas')} · última: ${last}`,
    chosenSummary: (letter, label) => `escolhida ${letter} "${label}"`,
    htmlTruncated: (limit) => `**HTML** (truncado em ${limit} caracteres):`,
    importedFrom: 'Importada de',
    selector: 'Seletor',
    note: '**Nota:**',
    css: '**CSS relevante:**',
    portrait: 'retrato',
    landscape: 'paisagem',
    title: (origin) => `# Feedback PxA — ${origin}`,
    generatedAt: 'Gerado em',
    annotations: 'Anotações',
    forClaude:
      '- **Para o Claude Code:** cada seção abaixo é um ajuste visual. Use o componente/arquivo e o seletor para localizar o código, a tela (categoria + largura) para saber em qual breakpoint corrigir e o print para conferir. Resolva todos.',
    compactTitle: (origin, n) => `# PxA · ${origin} · ${plural(n, 'ajuste visual', 'ajustes visuais')}`,
    variantsRequested: (n) => `${n} variantes pedidas`,
    followUpAsked: 'Ajuste pedido',
  },
)

const orientationText = (o: Orientation): string => m(o === 'paisagem' ? 'landscape' : 'portrait')

export interface MarkdownMeta {
  origin: string
  generatedAt: Date
}

/** Data e hora curtas: `02/12/2026 10:00` em português, `2026-12-02 10:00` em inglês (sem ambiguidade de dia/mês). */
export function formatDateTime(d: Date): string {
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return `${formatDay(d)} ${time}`
}

function longestRun(text: string, ch: string): number {
  let max = 0
  let cur = 0
  for (const c of text) {
    cur = c === ch ? cur + 1 : 0
    max = Math.max(max, cur)
  }
  return max
}

/** Bloco cercado com cerca maior que qualquer sequência de crases do conteúdo. */
export function fenced(content: string, lang: string): string {
  const fence = '`'.repeat(Math.max(3, longestRun(content, '`') + 1))
  return `${fence}${lang}\n${content}\n${fence}`
}

export function inlineCode(text: string): string {
  const ticks = '`'.repeat(longestRun(text, '`') + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${ticks}${pad}${text}${pad}${ticks}`
}

function componentLines(a: Annotation): string[] {
  if (!a.component) return []
  const c = a.component
  const fw = c.framework === 'react' ? 'React' : 'Vue'
  const chain = [c.name, ...c.chain].map(inlineCode).join(' ← ')
  const lines = [`- **${m('component')}:** ${chain} (${fw})`]
  if (c.file) lines.push(`- **${m('file')}:** ${inlineCode(c.line ? `${c.file}:${c.line}` : c.file)}`)
  return lines
}

/**
 * Como a linha do print aparece: `file` aponta para `shots/NN.png` do .zip; `attached` é a resposta
 * MCP, com o print como imagem ao lado (LER-02); `too-big` quando nem reduzido o print coube.
 */
export type PrintMode = 'file' | 'attached' | 'too-big'
export interface SectionOptions {
  print?: PrintMode
}

function printLine(a: Annotation, mode: PrintMode): string {
  const label = `- **${m('print')}:**`
  if (!a.shot) return `${label} ${m('printUnavailable')}`
  if (mode === 'too-big') return `${label} ${m('printTooBig')}`
  const partial = a.shotPartial ? m('printPartial') : ''
  if (mode === 'attached') return `${label} ${m('printAttached')}${partial}${a.drawing ? m('withDrawing') : ''}`
  const drawn = a.drawing ? m('withDrawingOriginal')(inlineCode(originalShotName(a.number))) : ''
  return `${label} ![#${a.number}](${shotName(a.number)})${partial}${drawn}`
}

function errorLine(e: PageError): string {
  const d = new Date(e.at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return `${time} ${errorText(e)}`
}

/** Seção de erros de console/rede do momento da Anotação (ERRO-05); some sem erros. */
function errorLines(a: Annotation): string[] {
  if (!a.errors?.length) return []
  return [m('consoleErrors'), '', fenced(a.errors.map(errorLine).join('\n'), 'text'), '']
}


/** Linha "Resolvida" (RESO-04); `blank` acrescenta a linha em branco que separa do próximo bloco. */
function resolvedLine(a: Annotation, blank = false): string[] {
  if (!a.resolution) return []
  const day = a.resolution.at.slice(0, 10)
  return [m('resolved')(day, a.resolution.summary), ...(blank ? [''] : [])]
}

/** Desfecho de uma Rodada no idioma da interface (feedback.md, Painel). */
export function outcomeText(o: RoundOutcome): string {
  switch (o.kind) {
    case 'escolhida': return m('outcomeChosen')(variantLetter(o.index))
    case 'nenhuma': return m('outcomeNone')
    case 'regerar': return m('outcomeRegenerate')
    case 'sem resposta': return m('outcomeNoAnswer')
    case 'dispensado': return m('outcomeDismissed')
    case 'substituído': return m('outcomeReplaced')
  }
}

/** AJUS-02: ajustes que o dev pediu depois de Resolvida; o último é o que vale agora. */
function followUpLines(a: Annotation): string[] {
  if (!a.followUps?.length) return []
  return [
    m('followUpsTitle'),
    '',
    ...a.followUps.map((f, i) => `${i + 1}. ${f.after ? m('followUpAfter')(f.after) : ''}${f.note.split('\n').join('\n   ')}`),
    '',
  ]
}

/** Linha "Variantes pedidas" (QTDE-03): só quando o dev pediu mais de 1; GERA-04: diz que é obrigatório, sem perguntar. */
function requestedLine(a: Annotation): string[] {
  const n = a.variantCount ?? 1
  return n > 1 ? [m('requested')(n)] : []
}

function roundLines(r: VariantRound, n: number): string[] {
  const count = m('variants')(r.variants.length)
  const asked = r.requested !== r.variants.length ? m('devAsked')(r.requested) : ''
  const chosen = r.outcome.kind === 'escolhida' ? r.outcome.index : -1
  const lines = [`**${m('round')(n)}** · ${formatDateTime(new Date(r.at))} · ${count}${asked} · ${outcomeText(r.outcome)}`, '']
  r.variants.forEach((v, i) => {
    lines.push(`**${variantLetter(i)} — ${v.label}${i === chosen ? m('chosenSuffix') : ''}:** ${v.why}`, '', fenced(v.css, 'css'), '')
  })
  return lines
}

/** Seção "Variantes" (HIST-03/05): rodadas com o CSS de cada variante, e a escolhida. */
function variantLines(a: Annotation): string[] {
  if (!a.variantRounds?.length) return []
  return [m('variantsHeading'), '', ...a.variantRounds.flatMap((r, i) => roundLines(r, i + 1))]
}

/** Resumo de uma linha das rodadas para o "Copiar markdown". */
function compactRoundsLine(rounds: readonly VariantRound[] | undefined): string[] {
  const last = rounds?.at(-1)
  if (!rounds || !last) return []
  return [m('compactRounds')(rounds.length, roundSummary(last))]
}

/** Desfecho curto de uma Rodada, com o rótulo da escolhida: `escolhida B "Azul"` (HIST-02). */
export function roundSummary(r: VariantRound): string {
  const o = r.outcome
  return o.kind === 'escolhida' ? m('chosenSummary')(variantLetter(o.index), r.variants[o.index]?.label ?? '') : outcomeText(o)
}

/** Bloco de uma anotação no feedback.md; também é o texto do `get_annotation` (LER-02). */
export function section(a: Annotation, opts: SectionOptions = {}): string {
  const v = a.viewport
  const css = compactCss(a.css).map(([p, val]) => `${p}: ${val};`).join('\n')
  const htmlTitle = a.outerHtmlTruncated
    ? m('htmlTruncated')(formatNumber(OUTER_HTML_LIMIT))
    : '**HTML:**'
  return [
    `## #${a.number} · ${CATEGORY_ICON[v.category]} ${v.category} · ${v.width}px (${inlineCode(v.breakpoint)}) · ${inlineCode(a.path)}`,
    '',
    ...resolvedLine(a, true),
    ...(a.importedFrom ? [`- **${m('importedFrom')}:** ${inlineCode(hostOf(a.importedFrom.origin))} (#${a.importedFrom.number})`] : []),
    ...componentLines(a),
    `- **${m('selector')}:** ${inlineCode(a.selector)}`,
    `- **Viewport:** ${v.width}×${v.height} · DPR ${v.dpr} · ${orientationText(v.orientation)}`,
    printLine(a, opts.print ?? 'file'),
    ...requestedLine(a),
    '',
    m('note'),
    '',
    fenced(a.note, 'text'),
    '',
    ...followUpLines(a),
    ...errorLines(a),
    m('css'),
    '',
    fenced(css, 'css'),
    '',
    htmlTitle,
    '',
    fenced(a.outerHtml, 'html'),
    '',
    ...variantLines(a),
    '---',
  ].join('\n')
}

/** feedback.md completo do export .zip (EXPO-02). */
export function renderMarkdown(annotations: readonly Annotation[], meta: MarkdownMeta): string {
  const header = [
    m('title')(meta.origin),
    '',
    `- **${m('generatedAt')}:** ${formatDateTime(meta.generatedAt)}`,
    `- **${m('annotations')}:** ${annotations.length}`,
    m('forClaude'),
    '',
    '---',
    '',
    '',
  ].join('\n')
  return header + annotations.map((a) => section(a)).join('\n\n') + '\n'
}

/**
 * Versão compacta do "Copiar markdown" (EXPO-03): 2 linhas por anotação, só o que localiza o
 * problema (nota, tela, rota, componente/arquivo e seletor). CSS, HTML e prints ficam no .zip.
 */
export function renderCompactMarkdown(annotations: readonly Annotation[], meta: Pick<MarkdownMeta, 'origin'>): string {
  const lines = [m('compactTitle')(meta.origin, annotations.length), '']
  for (const a of annotations) {
    const v = a.viewport
    const where = [`${CATEGORY_ICON[v.category]} ${v.width}px ${inlineCode(v.breakpoint)}`, inlineCode(a.path)]
    if (a.component) {
      const file = a.component.file ? ` ${inlineCode(a.component.line ? `${a.component.file}:${a.component.line}` : a.component.file)}` : ''
      where.push(`${inlineCode(a.component.name)}${file}`)
    }
    where.push(inlineCode(a.selector))
    if (a.errors?.length) where.push(errorCountLabel(a.errors.length))
    if (wantsVariants(a)) where.push(m('variantsRequested')(a.variantCount ?? 1))
    lines.push(`- **#${a.number}** ${a.note.split('\n').join('\n  ')}`, `  ${where.join(' · ')}`)
    const last = a.followUps?.at(-1)
    if (last) lines.push(`  ${m('followUpAsked')}: ${last.note.split('\n').join('\n  ')}`) // AJUS-02
    for (const l of [...resolvedLine(a), ...compactRoundsLine(a.variantRounds)]) lines.push(`  ${l.split('\n').join('\n  ')}`)
  }
  return lines.join('\n') + '\n'
}
