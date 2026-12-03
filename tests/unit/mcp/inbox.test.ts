// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { inboxFromEnv, postToInbox } from '../../../packages/pxa-mcp/src/inbox'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const c of cleanups.splice(0)) c()
})

/** Socket Unix no lugar da caixa de entrada da sessão: guarda as linhas recebidas por conexão. */
async function fakeSession(opts: { halfOpen?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pxa-inbox-'))
  const path = join(dir, 's.sock')
  const received: string[][] = []
  const server = net.createServer({ allowHalfOpen: opts.halfOpen ?? false }, (s) => {
    let buf = ''
    const lines: string[] = []
    received.push(lines)
    s.on('data', (d) => {
      buf += d
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        lines.push(buf.slice(0, i))
        buf = buf.slice(i + 1)
      }
    })
  })
  await new Promise<void>((r) => server.listen(path, r))
  cleanups.push(() => {
    server.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { path, received }
}

describe('caixa de entrada da sessão (INBX-01)', () => {
  it('INBX-01 inboxFromEnv lê o socket e o token que o Claude Code exporta; tira o prefixo uds:', () => {
    expect(inboxFromEnv({})).toBeNull()
    expect(inboxFromEnv({ CLAUDE_CODE_MESSAGING_SOCKET: '  ' })).toBeNull()
    expect(inboxFromEnv({ CLAUDE_CODE_MESSAGING_SOCKET: '/tmp/cc-socks/1.sock' })).toEqual({ socket: '/tmp/cc-socks/1.sock' })
    expect(inboxFromEnv({ CLAUDE_CODE_MESSAGING_SOCKET: 'uds:/tmp/cc-socks/1.sock', CLAUDE_CODE_MESSAGING_TOKEN: 'tok' }))
      .toEqual({ socket: '/tmp/cc-socks/1.sock', token: 'tok' })
  })

  it('INBX-01 postToInbox manda a linha de auth e a mensagem de usuário em JSON por linha', async () => {
    const { path, received } = await fakeSession()
    await expect(postToInbox({ socket: path, token: 'tok' }, 'Pega no PxA a #1\n"aspas"')).resolves.toBe(true)
    await vi.waitFor(() => expect(received[0]).toHaveLength(2)) // a escrita termina antes de a sessão ler
    expect(received[0]!.map((l) => JSON.parse(l))).toEqual([
      { type: 'auth', token: 'tok' },
      { type: 'user', message: { role: 'user', content: 'Pega no PxA a #1\n"aspas"' } },
    ])
  })

  it('INBX-01 sem token não manda a linha de auth (opcional no macOS e no Linux)', async () => {
    const { path, received } = await fakeSession()
    await expect(postToInbox({ socket: path }, 'oi')).resolves.toBe(true)
    await vi.waitFor(() => expect(received[0]!.map((l) => JSON.parse(l).type)).toEqual(['user']))
  })

  it('INBX-02 socket que não existe devolve false (sem exceção)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pxa-inbox-'))
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
    await expect(postToInbox({ socket: join(dir, 'nada.sock') }, 'oi')).resolves.toBe(false)
  })

  it('INBX-02 a sessão não responde nada: entregue quando a escrita termina, sem esperar ela fechar', async () => {
    const { path, received } = await fakeSession({ halfOpen: true }) // recebe, mas nunca fecha do lado dela
    await expect(postToInbox({ socket: path }, 'oi', 50)).resolves.toBe(true)
    await vi.waitFor(() => expect(received[0]).toHaveLength(1))
  })
})
