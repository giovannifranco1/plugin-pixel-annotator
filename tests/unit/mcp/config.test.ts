// @vitest-environment node
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createConfigStore, resolvePort } from '../../../packages/pxa-mcp/src/config'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'pxa-config-'))
  dirs.push(d)
  return d
}

describe('porta salva (PORTA-03)', () => {
  it('PORTA-03 savePort grava em config.json (0600) e loadPort lê de volta', async () => {
    const dir = tmp()
    const store = createConfigStore(join(dir, 'pxa'))
    await expect(store.loadPort()).resolves.toBeNull()
    await store.savePort(7400)
    await expect(store.loadPort()).resolves.toBe(7400)
    expect(statSync(join(dir, 'pxa', 'config.json')).mode & 0o777).toBe(0o600)
  })

  it('PORTA-03 arquivo corrompido ou porta fora da faixa conta como sem porta salva', async () => {
    const dir = tmp()
    const store = createConfigStore(dir)
    writeFileSync(join(dir, 'config.json'), '{nada')
    await expect(store.loadPort()).resolves.toBeNull()
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ port: 80 }))
    await expect(store.loadPort()).resolves.toBeNull()
  })

  it('PORTA-03 PXA_PORT vence a porta salva, que vence a padrão; PXA_PORT inválida é ignorada', () => {
    expect(resolvePort(undefined, null)).toEqual({ port: 7357, from: 'default' })
    expect(resolvePort(undefined, 7400)).toEqual({ port: 7400, from: 'saved' })
    expect(resolvePort('7500', 7400)).toEqual({ port: 7500, from: 'env' })
    expect(resolvePort('abc', 7400)).toEqual({ port: 7400, from: 'saved', invalidEnv: 'abc' })
  })
})
