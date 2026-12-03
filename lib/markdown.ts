import type { Annotation } from './types'
import { CATEGORY_ICON } from './viewport'
import { compactCss } from './css-filter'
import { originalShotName, shotName } from './export-names'
import { OUTER_HTML_LIMIT } from './outer-html'
import { hostOf, pad, plural, variantLetter } from './format'
import { errorCountLabel, errorText } from './error-log'
import { wantsVariants, type PageError, type RoundOutcome, type VariantRound } from './types'

export interface MarkdownMeta {
  origin: string
  generatedAt: Date
}

export function formatDateTime(d: Date): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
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
  const lines = [`- **Componente:** ${chain} (${fw})`]
  if (c.file) lines.push(`- **Arquivo:** ${inlineCode(c.line ? `${c.file}:${c.line}` : c.file)}`)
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
  if (!a.shot) return '- **Print:** indisponível'
  if (mode === 'too-big') return '- **Print:** não enviado (grande demais)'
  const partial = a.shotPartial ? ' (print parcial)' : ''
  if (mode === 'attached') return `- **Print:** imagem anexada${partial}${a.drawing ? ' (com desenho)' : ''}`
  const drawn = a.drawing ? ` (com desenho; original em ${inlineCode(originalShotName(a.number))})` : ''
  return `- **Print:** ![#${a.number}](${shotName(a.number)})${partial}${drawn}`
}

function errorLine(e: PageError): string {
  const d = new Date(e.at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  return `${time} ${errorText(e)}`
}

/** Seção de erros de console/rede do momento da Anotação (ERRO-05); some sem erros. */
function errorLines(a: Annotation): string[] {
  if (!a.errors?.length) return []
  return ['**Erros no console:**', '', fenced(a.errors.map(errorLine).join('\n'), 'text'), '']
}


/** Linha "Resolvida" (RESO-04); `blank` acrescenta a linha em branco que separa do próximo bloco. */
function resolvedLine(a: Annotation, blank = false): string[] {
  if (!a.resolution) return []
  const day = a.resolution.at.slice(0, 10)
  return [`**Resolvida** (${day}): ${a.resolution.summary}`, ...(blank ? [''] : [])]
}

/** Desfecho de uma Rodada em PT-BR (feedback.md, Painel). */
export function outcomeText(o: RoundOutcome): string {
  switch (o.kind) {
    case 'escolhida': return `escolhida: ${variantLetter(o.index)}`
    case 'nenhuma': return 'ficou com o original'
    case 'regerar': return 'pediu outras'
    case 'sem resposta': return 'sem resposta'
    case 'dispensado': return 'dispensada'
    case 'substituído': return 'substituída por outra rodada'
  }
}

/** AJUS-02: ajustes que o dev pediu depois de Resolvida; o último é o que vale agora. */
function followUpLines(a: Annotation): string[] {
  if (!a.followUps?.length) return []
  return [
    '**Ajustes pedidos depois do envio** (o último é o pedido atual; a nota acima é o pedido original):',
    '',
    ...a.followUps.map((f, i) => `${i + 1}. ${f.after ? `Depois de "${f.after}": ` : ''}${f.note.split('\n').join('\n   ')}`),
    '',
  ]
}

/** Linha "Variantes pedidas" (QTDE-03): só quando o dev pediu mais de 1; GERA-04: diz que é obrigatório, sem perguntar. */
function requestedLine(a: Annotation): string[] {
  const n = a.variantCount ?? 1
  return n > 1 ? [`- **Variantes pedidas:** ${n} (obrigatório: proponha ${n} variantes com propose_variants antes de mexer no código; não pergunte ao dev, ele escolhe no PxA)`] : []
}

function roundLines(r: VariantRound, n: number): string[] {
  const count = plural(r.variants.length, 'variante', 'variantes')
  const asked = r.requested !== r.variants.length ? ` (o dev pediu ${r.requested})` : ''
  const chosen = r.outcome.kind === 'escolhida' ? r.outcome.index : -1
  const lines = [`**Rodada ${n}** · ${formatDateTime(new Date(r.at))} · ${count}${asked} · ${outcomeText(r.outcome)}`, '']
  r.variants.forEach((v, i) => {
    lines.push(`**${variantLetter(i)} — ${v.label}${i === chosen ? ' (escolhida)' : ''}:** ${v.why}`, '', fenced(v.css, 'css'), '')
  })
  return lines
}

/** Seção "Variantes" (HIST-03/05): rodadas com o CSS de cada variante, e a escolhida. */
function variantLines(a: Annotation): string[] {
  if (!a.variantRounds?.length) return []
  return ['### Variantes', '', ...a.variantRounds.flatMap((r, i) => roundLines(r, i + 1))]
}

/** Resumo de uma linha das rodadas para o "Copiar markdown". */
function compactRoundsLine(rounds: readonly VariantRound[] | undefined): string[] {
  const last = rounds?.at(-1)
  if (!rounds || !last) return []
  return [`**Variantes:** ${plural(rounds.length, 'rodada', 'rodadas')} · última: ${roundSummary(last)}`]
}

/** Desfecho curto de uma Rodada, com o rótulo da escolhida: `escolhida B "Azul"` (HIST-02). */
export function roundSummary(r: VariantRound): string {
  const o = r.outcome
  return o.kind === 'escolhida' ? `escolhida ${variantLetter(o.index)} "${r.variants[o.index]?.label ?? ''}"` : outcomeText(o)
}

/** Bloco de uma anotação no feedback.md; também é o texto do `get_annotation` (LER-02). */
export function section(a: Annotation, opts: SectionOptions = {}): string {
  const v = a.viewport
  const css = compactCss(a.css).map(([p, val]) => `${p}: ${val};`).join('\n')
  const htmlTitle = a.outerHtmlTruncated
    ? `**HTML** (truncado em ${OUTER_HTML_LIMIT.toLocaleString('pt-BR')} caracteres):`
    : '**HTML:**'
  return [
    `## #${a.number} · ${CATEGORY_ICON[v.category]} ${v.category} · ${v.width}px (${inlineCode(v.breakpoint)}) · ${inlineCode(a.path)}`,
    '',
    ...resolvedLine(a, true),
    ...(a.importedFrom ? [`- **Importada de:** ${inlineCode(hostOf(a.importedFrom.origin))} (#${a.importedFrom.number})`] : []),
    ...componentLines(a),
    `- **Seletor:** ${inlineCode(a.selector)}`,
    `- **Viewport:** ${v.width}×${v.height} · DPR ${v.dpr} · ${v.orientation}`,
    printLine(a, opts.print ?? 'file'),
    ...requestedLine(a),
    '',
    '**Nota:**',
    '',
    fenced(a.note, 'text'),
    '',
    ...followUpLines(a),
    ...errorLines(a),
    '**CSS relevante:**',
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
    `# Feedback PxA — ${meta.origin}`,
    '',
    `- **Gerado em:** ${formatDateTime(meta.generatedAt)}`,
    `- **Anotações:** ${annotations.length}`,
    '- **Para o Claude Code:** cada seção abaixo é um ajuste visual. Use o componente/arquivo e o seletor para localizar o código, a tela (categoria + largura) para saber em qual breakpoint corrigir e o print para conferir. Resolva todos.',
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
  const n = annotations.length
  const lines = [`# PxA · ${meta.origin} · ${n} ${n === 1 ? 'ajuste visual' : 'ajustes visuais'}`, '']
  for (const a of annotations) {
    const v = a.viewport
    const where = [`${CATEGORY_ICON[v.category]} ${v.width}px ${inlineCode(v.breakpoint)}`, inlineCode(a.path)]
    if (a.component) {
      const file = a.component.file ? ` ${inlineCode(a.component.line ? `${a.component.file}:${a.component.line}` : a.component.file)}` : ''
      where.push(`${inlineCode(a.component.name)}${file}`)
    }
    where.push(inlineCode(a.selector))
    if (a.errors?.length) where.push(errorCountLabel(a.errors.length))
    if (wantsVariants(a)) where.push(`${a.variantCount} variantes pedidas`)
    lines.push(`- **#${a.number}** ${a.note.split('\n').join('\n  ')}`, `  ${where.join(' · ')}`)
    const last = a.followUps?.at(-1)
    if (last) lines.push(`  Ajuste pedido: ${last.note.split('\n').join('\n  ')}`) // AJUS-02
    for (const l of [...resolvedLine(a), ...compactRoundsLine(a.variantRounds)]) lines.push(`  ${l.split('\n').join('\n  ')}`)
  }
  return lines.join('\n') + '\n'
}
