import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CHANNEL_INSTRUCTIONS, createChannel } from './channel'
import { registerTools, type ToolDeps } from './tools'

export interface PxaServerDeps extends ToolDeps {
  version: string
  log: (m: string) => void
}

/** McpServer com as ferramentas do PxA e o canal do Claude Code (ENVI-05). */
export function createPxaServer({ version, log, ...deps }: PxaServerDeps) {
  const server = new McpServer(
    { name: 'pxa-mcp', version },
    { capabilities: { experimental: { 'claude/channel': {} } }, instructions: CHANNEL_INSTRUCTIONS },
  )
  registerTools(server, deps)
  const channel = createChannel({
    // Notificação fora do schema do SDK: o `Server` só confere capacidade dos métodos que conhece.
    notification: (n) => server.server.notification(n as never),
    registry: deps.registry,
    log,
  })
  return { server, channel }
}
