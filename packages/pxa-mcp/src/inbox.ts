import net from 'node:net'

/**
 * Caixa de entrada da sessão do Claude Code (cross-session messaging, `code.claude.com/docs/en/cross-session-messaging.md`):
 * cada sessão escuta num socket Unix e exporta o caminho e o token para os processos filhos (o pxa-mcp é um deles).
 * Uma mensagem ali faz a sessão parada começar uma vez nova, sem flag. O formato (JSON por linha: auth opcional e
 * `{ type: 'user', message }`) não está na documentação; vem da dica que o próprio Claude Code imprime (2.1.334).
 */
export interface InboxTarget {
  socket: string
  token?: string
}

/** Sem resposta da sessão: conta como entregue quando a escrita termina; o prazo vale para conectar e escrever. */
export const INBOX_TIMEOUT_MS = 2000

export function inboxFromEnv(env: Record<string, string | undefined>): InboxTarget | null {
  const socket = env.CLAUDE_CODE_MESSAGING_SOCKET?.trim().replace(/^uds:/, '')
  if (!socket) return null
  const token = env.CLAUDE_CODE_MESSAGING_TOKEN?.trim()
  return token ? { socket, token } : { socket }
}

/** Manda `text` como mensagem de usuário. `true` se conectou e escreveu tudo; erro ou prazo estourado = `false`. */
export function postToInbox({ socket, token }: InboxTarget, text: string, timeoutMs = INBOX_TIMEOUT_MS): Promise<boolean> {
  return new Promise((resolve) => {
    const conn = net.createConnection(socket)
    const done = (ok: boolean) => {
      clearTimeout(timer)
      resolve(ok)
      if (!ok) conn.destroy()
    }
    const timer = setTimeout(() => done(false), timeoutMs)
    conn.once('error', () => done(false))
    conn.once('connect', () => {
      const lines = [
        ...(token ? [{ type: 'auth', token }] : []),
        { type: 'user', message: { role: 'user', content: text } },
      ]
      conn.end(lines.map((l) => `${JSON.stringify(l)}\n`).join(''), () => done(true))
    })
  })
}
