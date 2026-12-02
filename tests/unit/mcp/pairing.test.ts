// @vitest-environment node
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createPairing, createTokenStore } from '../../../packages/pxa-mcp/src/pairing'

const ORIGIN = 'chrome-extension://abcdefghijklmnop'
const ALPHABET = /^PXA-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/

async function setup(opts: { now?: () => number } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'pxa-'))
  const store = createTokenStore(dir)
  const pairing = createPairing(store, opts)
  return { dir, store, pairing }
}

describe('pairing', () => {
  it('CONE-03 código PXA-XXXX expira em 5 minutos e é de uso único', async () => {
    let t = 1_000
    const { pairing } = await setup({ now: () => t })
    const { code, expiresAt } = pairing.newCode()
    expect(code).toMatch(ALPHABET)
    expect(expiresAt).toBe(1_000 + 5 * 60_000)

    const ok = await pairing.redeem(code, ORIGIN)
    expect(ok.ok).toBe(true)
    expect(await pairing.redeem(code, ORIGIN)).toEqual({ ok: false, reason: 'used' })

    const second = pairing.newCode()
    t = second.expiresAt + 1
    expect(await pairing.redeem(second.code, ORIGIN)).toEqual({ ok: false, reason: 'expired' })

    expect(await pairing.redeem('PXA-ZZZZ', ORIGIN)).toMatchObject({ ok: false })
  })

  it('CONE-06 código errado 5 vezes trava o código', async () => {
    const { pairing } = await setup()
    const { code } = pairing.newCode()
    const wrong = code === 'PXA-AAAA' ? 'PXA-BBBB' : 'PXA-AAAA'
    for (let i = 0; i < 5; i++) {
      expect(await pairing.redeem(wrong, ORIGIN)).toEqual({ ok: false, reason: 'invalid' })
    }
    expect(await pairing.redeem(code, ORIGIN)).toEqual({ ok: false, reason: 'locked' })
    // a new code unlocks pairing
    const next = pairing.newCode()
    expect((await pairing.redeem(next.code, ORIGIN)).ok).toBe(true)
  })

  it('CONE-04 redeem grava token e Origin em token.json com permissão 0600', async () => {
    const { dir, pairing } = await setup({ now: () => 42 })
    const r = await pairing.redeem(pairing.newCode().code, ORIGIN)
    if (!r.ok) throw new Error('expected ok')
    expect(r.token).toMatch(/^[0-9a-f]{64}$/)
    const file = join(dir, 'token.json')
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ tokens: [{ token: r.token, origin: ORIGIN, pairedAt: 42 }] })
    expect((await stat(file)).mode & 0o777).toBe(0o600)
    expect((await stat(dir)).mode & 0o777).toBe(0o700)
  })

  it('CONE-05 verify recusa token errado e Origin diferente da registrada', async () => {
    const { dir, pairing } = await setup()
    expect(await pairing.verify('x', ORIGIN)).toBe('token')
    const r = await pairing.redeem(pairing.newCode().code, ORIGIN)
    if (!r.ok) throw new Error('expected ok')
    expect(await pairing.verify(r.token, ORIGIN)).toBe('ok')
    expect(await pairing.verify('0'.repeat(64), ORIGIN)).toBe('token')
    expect(await pairing.verify('curto', ORIGIN)).toBe('token')
    expect(await pairing.verify(r.token, 'chrome-extension://outra')).toBe('origin')
    // persisted: a fresh pairing over the same dir still verifies
    const again = createPairing(createTokenStore(dir))
    expect(await again.verify(r.token, ORIGIN)).toBe('ok')
  })

  it('CONE-04 novo pareamento da mesma Origin substitui o token anterior', async () => {
    const { pairing } = await setup()
    const a = await pairing.redeem(pairing.newCode().code, ORIGIN)
    const b = await pairing.redeem(pairing.newCode().code, ORIGIN)
    if (!a.ok || !b.ok) throw new Error('expected ok')
    expect(a.token).not.toBe(b.token)
    expect(await pairing.verify(a.token, ORIGIN)).toBe('token')
    expect(await pairing.verify(b.token, ORIGIN)).toBe('ok')
  })

  it('CONE-12 parear um segundo navegador mantém o primeiro pareado', async () => {
    const { dir, pairing } = await setup()
    const chrome = await pairing.redeem(pairing.newCode().code, ORIGIN)
    const firefox = await pairing.redeem(pairing.newCode().code, 'moz-extension://xyz')
    if (!chrome.ok || !firefox.ok) throw new Error('expected ok')
    expect(await pairing.verify(chrome.token, ORIGIN)).toBe('ok')
    expect(await pairing.verify(firefox.token, 'moz-extension://xyz')).toBe('ok')
    // token de um navegador não vale com a Origin do outro
    expect(await pairing.verify(chrome.token, 'moz-extension://xyz')).toBe('origin')
    const again = createPairing(createTokenStore(dir))
    expect(await again.verify(firefox.token, 'moz-extension://xyz')).toBe('ok')
  })

  it('CONE-12 guarda no máximo 5 navegadores, descartando o pareamento mais antigo', async () => {
    let t = 0
    const { pairing } = await setup({ now: () => ++t })
    const tokens: string[] = []
    for (let i = 0; i < 6; i++) {
      const r = await pairing.redeem(pairing.newCode().code, `moz-extension://perfil-${i}`)
      if (!r.ok) throw new Error('expected ok')
      tokens.push(r.token)
    }
    expect(await pairing.verify(tokens[0] as string, 'moz-extension://perfil-0')).toBe('token')
    expect(await pairing.verify(tokens[5] as string, 'moz-extension://perfil-5')).toBe('ok')
  })

  it('token.json corrompido conta como não pareado', async () => {
    const { dir, store, pairing } = await setup()
    await writeFile(join(dir, 'token.json'), '{not json')
    expect(await store.load()).toEqual([])
    expect(await pairing.verify('qualquer', ORIGIN)).toBe('token')
    expect(await createTokenStore(join(dir, 'inexistente')).load()).toEqual([])
  })
})
