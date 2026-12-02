import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import pkg from '../package.json' with { type: 'json' }
import { DEFAULT_PORT, isValidPort } from '../../../lib/bridge-protocol'
import { createBridge } from './bridge'
import { createPairing, createTokenStore } from './pairing'
import { createRegistry } from './registry'
import { createPxaServer } from './server'

// stdout is the MCP stdio channel: every log goes to stderr.
const log = (m: string) => process.stderr.write(`[pxa-mcp] ${m}\n`)

function portFromEnv(raw: string | undefined): number {
  if (!raw) return DEFAULT_PORT
  const n = Number(raw)
  if (isValidPort(n)) return n // mesma faixa da Porta em Configurações
  log(`PXA_PORT inválida (${raw}); usando ${DEFAULT_PORT}`)
  return DEFAULT_PORT
}

async function main(): Promise<void> {
  const port = portFromEnv(process.env.PXA_PORT)
  const pairing = createPairing(createTokenStore())
  const registry = createRegistry()
  // O canal nasce com o McpServer, depois da ponte: o `onSend` só roda após o `start`, já com `channel` pronto.
  const bridge = createBridge({ port, pairing, registry, log, onSend: (origin, ids) => void channel.notify(origin, ids) })
  const { server, channel } = createPxaServer({ bridge, registry, pairing, port, version: pkg.version, log })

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
