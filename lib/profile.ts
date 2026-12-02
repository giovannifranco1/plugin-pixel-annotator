import { DEFAULT_PORT, isRecord, isValidPort, normalizeOrigin } from '@/lib/bridge-protocol'
import { isVariantCount, type VariantCount } from '@/lib/types'

/** Chave do Perfil em `storage.local`: é do dev, não do site. */
export const PROFILE_KEY = 'pxa:profile'

/** `1.2.0`: só números separados por ponto. */
const VERSION = /^\d+(\.\d+)*$/

export const THEME_IDS = ['padrao', 'noite'] as const
export type ThemeId = (typeof THEME_IDS)[number]

/** Preferências da Diversão que persistem entre sessões, abas e origens. */
export interface Profile {
  version: 1
  theme: ThemeId
  sound: boolean
  /** Última versão cujo Changelog o dev viu (NOVI-08..10). Ausente: instalação nova. */
  lastSeenVersion?: string
  /** Porta do servidor MCP local (CONE-01). */
  bridgePort: number
  /**
   * O que o Claude pode fazer nas abas (CONF-03). `preview`: Pré-visualizar CSS (SEGC-03);
   * `variants`: Variantes padrão, a quantidade que o Claude propõe (QTDE-02, VARV-01).
   */
  claude: { highlight: boolean; resolve: boolean; preview: boolean; variants: VariantCount }
  /** Origens liberadas para a ponte, normalizadas; vazio = todas (SITE-01). */
  sites: string[]
  /** O que a captura guarda por anotação (CAPT-01/02). */
  capture: { shot: boolean; css: boolean; errors: boolean; errorWindowMs: ErrorWindowMs }
  /** Mandar pro Claude (ENVI-01): copiar o pedido ou mandar pelo canal do Claude Code. */
  sendMode: SendMode
}

export const SEND_MODES = ['copy', 'channel'] as const
export type SendMode = (typeof SEND_MODES)[number]

export const ERROR_WINDOWS = [30_000, 60_000, 300_000] as const
export type ErrorWindowMs = (typeof ERROR_WINDOWS)[number]

export function defaultProfile(): Profile {
  return {
    version: 1,
    theme: 'padrao',
    sound: false,
    bridgePort: DEFAULT_PORT,
    claude: { highlight: true, resolve: true, preview: true, variants: 1 },
    sites: [],
    capture: { shot: true, css: true, errors: true, errorWindowMs: 60_000 },
    sendMode: 'copy',
  }
}

/**
 * Perfil corrompido ou de versão antiga: cada campo inválido volta ao padrão, o resto fica.
 * Campos da 1ª versão (XP, conquistas) e temas removidos (Game Boy, NES, CRT) são descartados.
 */
export function normalizeProfile(raw: unknown): Profile {
  const p = defaultProfile()
  if (!isRecord(raw)) return p
  if (THEME_IDS.includes(raw.theme as ThemeId)) p.theme = raw.theme as ThemeId
  if (typeof raw.sound === 'boolean') p.sound = raw.sound
  if (typeof raw.lastSeenVersion === 'string' && VERSION.test(raw.lastSeenVersion)) p.lastSeenVersion = raw.lastSeenVersion // NOVI-13
  if (isValidPort(raw.bridgePort)) p.bridgePort = raw.bridgePort
  if (isRecord(raw.claude)) {
    if (typeof raw.claude.highlight === 'boolean') p.claude.highlight = raw.claude.highlight
    if (typeof raw.claude.resolve === 'boolean') p.claude.resolve = raw.claude.resolve
    if (typeof raw.claude.preview === 'boolean') p.claude.preview = raw.claude.preview
    if (isVariantCount(raw.claude.variants)) p.claude.variants = raw.claude.variants
  }
  if (Array.isArray(raw.sites)) {
    const seen = new Set<string>()
    for (const site of raw.sites) {
      const origin = typeof site === 'string' ? normalizeOrigin(site) : null
      if (origin) seen.add(origin)
    }
    p.sites = [...seen]
  }
  if (isRecord(raw.capture)) {
    const c = raw.capture
    if (typeof c.shot === 'boolean') p.capture.shot = c.shot
    if (typeof c.css === 'boolean') p.capture.css = c.css
    if (typeof c.errors === 'boolean') p.capture.errors = c.errors
    if (ERROR_WINDOWS.includes(c.errorWindowMs as ErrorWindowMs)) p.capture.errorWindowMs = c.errorWindowMs as ErrorWindowMs
  }
  if (SEND_MODES.includes(raw.sendMode as SendMode)) p.sendMode = raw.sendMode as SendMode
  return p
}
