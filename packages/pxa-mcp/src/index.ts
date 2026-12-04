import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import pkg from '../package.json' with { type: 'json' }
import { createBridge } from './bridge'
import { createConfigStore, resolvePort } from './config'
import { inboxFromEnv, postToInbox } from './inbox'
import { createPairing, createTokenStore } from './pairing'
import { createRegistry } from './registry'
import { createPxaServer } from './server'
import { setLocale } from '../../../lib/i18n'

// IDIO-08: o servidor não sabe o idioma da extensão. Os textos ao Claude (instruções, pedido, get_annotation)
// ficam em português, como antes da 1.6.0; o Claude entende os dois.
setLocale('pt')

// stdout is the MCP stdio channel: every log goes to stderr.
const log = (m: string) => process.stderr.write(`[pxa-mcp] ${m}\n`)

async function main(): Promise<void> {
  const config = createConfigStore()
  const resolved = resolvePort(process.env.PXA_PORT, await config.loadPort())
  if (resolved.invalidEnv) log(`PXA_PORT inválida (${resolved.invalidEnv}); usando ${resolved.port}`)
  const port = resolved.port
  const pairing = createPairing(createTokenStore())
  const registry = createRegistry()
  // O canal nasce com o McpServer, depois da ponte: o `onSend` só roda após o `start`, já com `channel` pronto.
  const bridge = createBridge({ port, pairing, registry, log, onSend: (origin, ids) => void channel.notify(origin, ids) })
  // A sessão do Claude Code que abriu este servidor exporta a caixa de entrada dela (INBX-01).
  const target = inboxFromEnv(process.env)
  const inbox = target ? (text: string) => postToInbox(target, text) : undefined
  const { server, channel } = createPxaServer({
    bridge,
    registry,
    pairing,
    port: () => bridge.port(),
    // PORTA-01/03: troca agora e grava para as próximas sessões (PXA_PORT no cadastro continua vencendo).
    movePort: async (next) => {
      const moved = await bridge.moveTo(next)
      if (moved.ok) await config.savePort(next).catch((e: unknown) => log(`não consegui gravar a porta: ${String(e)}`))
      return moved
    },
    version: pkg.version,
    log,
    inbox,
  })

  // Not awaited: the MCP handshake must not wait for the port. A busy port is not fatal (the bridge
  // retries every 5 s); other listen errors are logged and tools report "sem conexão".
  void bridge.start().catch((e: unknown) => log(`não foi possível abrir a porta ${port}: ${String(e)}`))

  let closing = false
  const shutdown = async () => {
    if (closing) return
    closing = true
    await bridge.stop().catch(() => {})
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
  // Claude Code closed stdin: the HTTP server would otherwise keep the process alive.
  process.stdin.on('end', () => void shutdown())

  await server.connect(new StdioServerTransport())
  log(`pronto (v${pkg.version}, porta ${port})`)
}

if (process.argv.includes('--version')) {
  console.log(pkg.version)
  process.exit(0)
} else {
  main().catch((e: unknown) => {
    log(`erro fatal: ${String(e)}`)
    process.exit(1)
  })
}
