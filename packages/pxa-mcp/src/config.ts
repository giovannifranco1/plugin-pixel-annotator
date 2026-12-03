import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_PORT, isValidPort } from '../../../lib/bridge-protocol'

/** Porta escolhida pelo `/pxa:connect <porta>` (PORTA-03), em `config.json` ao lado do `token.json`. */
export function createConfigStore(dir = process.env.PXA_CONFIG_DIR ?? join(homedir(), '.config', 'pxa')) {
  const file = join(dir, 'config.json')
  return {
    async loadPort(): Promise<number | null> {
      try {
        const data: unknown = JSON.parse(await readFile(file, 'utf8'))
        const port = typeof data === 'object' && data !== null ? (data as { port?: unknown }).port : undefined
        return isValidPort(port) ? port : null
      } catch {
        return null
      }
    },
    async savePort(port: number): Promise<void> {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      await writeFile(file, JSON.stringify({ port }), { mode: 0o600 })
      await chmod(file, 0o600) // writeFile keeps the mode of an existing file
    },
  }
}

export type ConfigStore = ReturnType<typeof createConfigStore>

/** `PXA_PORT` (cadastro do servidor) vence a porta salva, que vence a padrão. */
export function resolvePort(
  env: string | undefined,
  saved: number | null,
): { port: number; from: 'env' | 'saved' | 'default'; invalidEnv?: string } {
  const fallback = saved !== null ? { port: saved, from: 'saved' as const } : { port: DEFAULT_PORT, from: 'default' as const }
  if (!env) return fallback
  const n = Number(env)
  return isValidPort(n) ? { port: n, from: 'env' } : { ...fallback, invalidEnv: env }
}
