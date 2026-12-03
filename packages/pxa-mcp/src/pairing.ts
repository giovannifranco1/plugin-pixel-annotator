import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isRecord } from '../../../lib/bridge-protocol'

export interface StoredToken {
  token: string
  origin: string
  pairedAt: number
}

/** Um token por Origin de extensão (um por navegador/perfil pareado, CONE-12). */
export interface TokenStore {
  load(): Promise<StoredToken[]>
  save(tokens: StoredToken[]): Promise<void>
}

/** Navegadores pareados guardados ao mesmo tempo; o pareamento mais antigo sai primeiro. */
export const MAX_PAIRED = 5

/** Validade do código de pareamento. */
const CODE_TTL_MS = 5 * 60_000
/** Tentativas erradas antes de travar o código. */
const MAX_ATTEMPTS = 5

export interface PairingOptions {
  now?: () => number
}

export type RedeemResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'used' | 'locked' }

// 32 symbols (no 0/O/1/I), so `byte % 32` is unbiased.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

interface ActiveCode {
  code: string
  expiresAt: number
  attempts: number
  used: boolean
}

/**
 * Pairing codes and the persisted token. `redeem` and `verify` are async because they touch
 * the TokenStore (loaded once, then cached in memory; `redeem` writes through).
 */
export function createPairing(store: TokenStore, opts: PairingOptions = {}) {
  const now = opts.now ?? Date.now

  let active: ActiveCode | null = null
  let cached: StoredToken[] | undefined

  async function current(): Promise<StoredToken[]> {
    if (cached === undefined) cached = await store.load()
    return cached
  }

  const sameToken = (a: string, b: string): boolean => {
    const x = Buffer.from(a)
    const y = Buffer.from(b)
    return x.length === y.length && timingSafeEqual(x, y)
  }

  return {
    newCode(): { code: string; expiresAt: number } {
      const bytes = randomBytes(4)
      let suffix = ''
      for (let i = 0; i < 4; i++) suffix += ALPHABET[(bytes[i] ?? 0) % ALPHABET.length]
      active = { code: `PXA-${suffix}`, expiresAt: now() + CODE_TTL_MS, attempts: 0, used: false }
      return { code: active.code, expiresAt: active.expiresAt }
    },

    async redeem(code: string, origin: string): Promise<RedeemResult> {
      const a = active
      if (!a) return { ok: false, reason: 'invalid' }
      if (a.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'locked' }
      if (code.trim().toUpperCase() !== a.code) {
        a.attempts++
        return { ok: false, reason: 'invalid' }
      }
      if (a.used) return { ok: false, reason: 'used' }
      if (now() > a.expiresAt) return { ok: false, reason: 'expired' }
      a.used = true
      const stored: StoredToken = { token: randomBytes(32).toString('hex'), origin, pairedAt: now() }
      // Mesma Origin: o novo substitui o anterior. Outra Origin: os dois continuam pareados.
      const next = [...(await current()).filter((t) => t.origin !== origin), stored]
        .sort((x, y) => x.pairedAt - y.pairedAt)
        .slice(-MAX_PAIRED)
      await store.save(next)
      cached = next
      return { ok: true, token: stored.token }
    },

    async verify(token: string, origin: string): Promise<'ok' | 'token' | 'origin'> {
      const match = (await current()).find((t) => sameToken(token, t.token))
      if (!match) return 'token'
      return origin === match.origin ? 'ok' : 'origin'
    },
  }
}

export type Pairing = ReturnType<typeof createPairing>

export function createTokenStore(
  dir = process.env.PXA_CONFIG_DIR ?? join(homedir(), '.config', 'pxa'),
): TokenStore {
  const file = join(dir, 'token.json')
  return {
    async load() {
      try {
        const data: unknown = JSON.parse(await readFile(file, 'utf8'))
        return isRecord(data) && Array.isArray(data.tokens) ? data.tokens.filter(isStoredToken) : []
      } catch {
        return []
      }
    },
    async save(tokens) {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      await writeFile(file, JSON.stringify({ tokens }), { mode: 0o600 })
      await chmod(file, 0o600) // writeFile keeps the mode of an existing file
    },
  }
}

function isStoredToken(v: unknown): v is StoredToken {
  return isRecord(v) && typeof v.token === 'string' && typeof v.origin === 'string' && typeof v.pairedAt === 'number'
}
