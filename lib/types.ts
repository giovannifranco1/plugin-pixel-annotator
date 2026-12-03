export type Breakpoint = 'base' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
export type ScreenCategory = 'mobile' | 'tablet' | 'desktop'
export type Orientation = 'retrato' | 'paisagem'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface ViewportInfo {
  width: number // innerWidth
  height: number // innerHeight
  breakpoint: Breakpoint
  category: ScreenCategory
  dpr: number
  orientation: Orientation
}

export interface ComponentInfo {
  framework: 'react' | 'vue2' | 'vue3'
  name: string
  chain: string[] // até 5 ancestrais, do mais próximo ao mais distante
  file?: string
  line?: number
}

export interface Annotation {
  id: string
  number: number // sequencial, nunca reutilizado
  note: string
  createdAt: string // ISO
  updatedAt: string // ISO
  url: string // location.href
  path: string // pathname + search + hash
  pathname: string // usado na comparação de rota (PAIN-06)
  selector: string
  viewport: ViewportInfo
  rect: Rect
  scroll: { x: number; y: number }
  outerHtml: string
  outerHtmlTruncated: boolean
  css: Array<[property: string, value: string]>
  component: ComponentInfo | null
  shot: Blob | null // PNG; null se o print falhou
  shotPartial: boolean
  errors?: PageError[] // só com ≥1 erro (ERRO-03)
  drawing?: Drawing // DESE-03; `shot` continua sendo o original
  importedFrom?: ImportedFrom // IMPO-03
  resolution?: { summary: string; at: string } // RESO-01; ausente = aberta
  variantCount?: VariantCount // GERA-01: > 1 = "Gerar variantes" ligado (o Claude propõe as Variantes padrão do Perfil); ausente ou 1 = desligado
  variantRounds?: VariantRound[] // HIST-01; só com ≥1 Rodada
  followUps?: FollowUp[] // AJUS-02; só com ≥1 ajuste
  sentAt?: string // AJUS-07: a nota original foi pro Claude (ISO); daí em diante não se edita
}

/** Ajuste pedido depois de Resolvida (AJUS-02): o comentário novo do dev e o resumo do que o Claude tinha feito. */
export interface FollowUp {
  note: string
  at: string // ISO
  after?: string // `resolution.summary` na hora de reabrir
  sentAt?: string // AJUS-07: foi pro Claude (ISO); daí em diante não se edita, só se põe outro ajuste por cima
}

/** AJUS-07: o texto pendente (último ajuste, ou a nota se não houver ajuste) já foi pro Claude. */
export const isSent = (a: { sentAt?: string; followUps?: ReadonlyArray<{ sentAt?: string }> }): boolean => !!(a.followUps?.length ? a.followUps.at(-1)!.sentAt : a.sentAt)

/** AJUS-09: a anotação já foi pro Claude alguma vez (Resolvida, mandada ou com ajuste): ganha o balão de ajuste. */
export const wentToClaude = (a: Pick<Annotation, 'resolution' | 'sentAt' | 'followUps'>): boolean => !!(a.resolution || a.sentAt || a.followUps?.length)

/** AJUS-09: o último ajuste, se ainda não foi pro Claude (é ele que o balão e o Editar mexem). */
export const pendingFollowUp = (a: Pick<Annotation, 'sentAt' | 'followUps'>): FollowUp | undefined => (a.followUps?.length && !isSent(a) ? a.followUps.at(-1) : undefined)

/** GERA-01: a anotação pede variantes ao Claude (o `variantCount` dela passa de 1). */
export const wantsVariants = (a: { variantCount?: number }): boolean => (a.variantCount ?? 1) > 1

/** Quantas variantes o dev pede ao Claude por anotação (QTDE-01). */
export type VariantCount = 1 | 2 | 3 | 4
export const VARIANT_COUNTS: readonly VariantCount[] = [1, 2, 3, 4]
export const isVariantCount = (v: unknown): v is VariantCount => VARIANT_COUNTS.includes(v as VariantCount)
/** Variantes padrão (GERA-01): quantas gerar quando a anotação pede; 1 não é opção (seria o mesmo que desligado). */
export const DEFAULT_VARIANT_COUNTS: readonly VariantCount[] = [2, 3, 4]
/** Teto de variantes por Rodada (VARI-01): o maior `VariantCount`. */
export const MAX_VARIANTS = VARIANT_COUNTS.length

/** Uma proposta do Claude: rótulo curto, porquê e o CSS (VARI-01). */
export interface Variant {
  label: string
  why: string
  css: string
}
/** Forma de uma `Variant` (três strings); limites de tamanho ficam com quem valida. */
export function isVariant(v: unknown): v is Variant {
  if (typeof v !== 'object' || v === null) return false
  const { label, why, css } = v as Record<string, unknown>
  return typeof label === 'string' && typeof why === 'string' && typeof css === 'string'
}

/** Desfecho de uma Rodada; `index` é a posição da escolhida em `variants` (0 = A). */
export type RoundOutcome =
  | { kind: 'escolhida'; index: number }
  | { kind: 'nenhuma' }
  /** REGE-01: o dev pediu outras variantes (nova rodada). */
  | { kind: 'regerar' }
  | { kind: 'sem resposta' | 'dispensado' | 'substituído' }

/** Um pedido de variantes do Claude para a anotação e o que o dev fez (HIST-01). */
export interface VariantRound {
  at: string // ISO
  requested: VariantCount // quantas o dev tinha pedido na hora
  variants: Variant[]
  outcome: RoundOutcome
}

export type PageErrorKind = 'console' | 'exception' | 'rejection' | 'network'

/** Entrada do Registro de erros (ERRO-02). Repetições idênticas somam em `count`. */
export interface PageError {
  kind: PageErrorKind
  message: string // até 500 caracteres
  at: string // ISO da última ocorrência
  count: number
  source?: string // arquivo:linha, sem query/fragmento
  method?: string // rede
  url?: string // rede, sem query/fragmento
  status?: number // rede; 0 = falha de rede (sem resposta)
}

export type DrawTool = 'brush' | 'arrow' | 'circle' | 'cross'

/** Traço do Desenho em coordenadas de pixel do print. */
export interface Stroke {
  tool: DrawTool
  color: string
  points: Array<[number, number]>
}

/** Desenho: camada de traços sobre o print; `composite` é o PNG do print com a camada (cache). */
export interface Drawing {
  strokes: Stroke[]
  block: number
  composite: Blob
}

/** Origem de uma Anotação vinda de um .zip de outro PxA (IMPO-03). */
export interface ImportedFrom {
  origin: string
  number: number
}
