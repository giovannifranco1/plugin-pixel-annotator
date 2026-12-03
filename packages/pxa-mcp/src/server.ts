import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { CHANNEL_INSTRUCTIONS, createChannel } from './channel'
import { registerTools, type ToolDeps } from './tools'

export interface PxaServerDeps extends ToolDeps {
  version: string
  log: (m: string) => void
  inbox?: (text: string) => Promise<boolean>
}

/** Texto do `/pxa:connect`: uma ferramenta só, resposta sem enfeite (o dev só quer o código). */
export function connectPrompt(port?: string): string {
  const raw = port?.trim()
  // Número vai como número; texto estranho vai como está e o pxa_pair responde com a faixa válida.
  const call = raw ? `pxa_pair com port: ${/^\d+$/.test(raw) ? Number(raw) : JSON.stringify(raw)}` : 'pxa_pair'
  return `Chame a ferramenta ${call} agora e me mostre o código e o passo a passo que ela devolver, exatamente como vieram. ` +
    'Se ela devolver erro, mostre o erro. Não faça mais nada.'
}

/** McpServer com as ferramentas do PxA e a entrega do pedido: caixa de entrada da sessão (INBX-01) ou canal (ENVI-05). */
export function createPxaServer({ version, log, inbox, ...deps }: PxaServerDeps) {
  const server = new McpServer(
    { name: 'pxa-mcp', version },
    { capabilities: { experimental: { 'claude/channel': {} } }, instructions: CHANNEL_INSTRUCTIONS },
  )
  registerTools(server, deps)
  // CONE-06: no Claude Code vira o comando `/pxa:connect` (prompts MCP aparecem como `/servidor:prompt`).
  server.registerPrompt(
    'connect',
    {
      title: 'Conectar o PxA',
      description: 'Gera o código de pareamento (PXA-XXXX) para conectar a extensão PxA a esta sessão. Opcional: a porta (ex.: 7400).',
      argsSchema: { port: z.string().optional().describe('Porta nova para o servidor (ex.: 7400); sem ela, a atual.') },
    },
    ({ port }) => ({ messages: [{ role: 'user', content: { type: 'text', text: connectPrompt(port) } }] }),
  )
  const channel = createChannel({
    // Notificação fora do schema do SDK: o `Server` só confere capacidade dos métodos que conhece.
    notification: (n) => server.server.notification(n as never),
    registry: deps.registry,
    log,
    inbox,
  })
  return { server, channel }
}
