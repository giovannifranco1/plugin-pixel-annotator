import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { BrowserContext, Page, Worker } from '@playwright/test'
import {
  annotate,
  BASE,
  bridgeStatus,
  callTool,
  expect,
  freePort,
  itemAction,
  items,
  listAnnotations,
  markers,
  pair,
  pngSize,
  pxa,
  startMcp,
  test as harness,
  toolText,
  type McpClient,
} from './harness'

type Server = {
  port: number
  configDir: string
  mcp: McpClient
  /** Fecha o cliente atual (o servidor sai com o stdin fechado) e sobe outro na mesma porta e pasta. */
  restart: () => Promise<McpClient>
  stop: () => Promise<void>
}

// Cada teste tem a sua porta e a sua pasta de token: nada vaza do `~/.config/pxa` do dev.
const test = harness.extend<{ server: Server }>({
  server: async ({}, use) => {
    const port = await freePort()
    const configDir = await mkdtemp(path.join(tmpdir(), 'pxa-e2e-'))
    const clients = new Set<McpClient>()
    const start = async () => {
      const mcp = await startMcp(port, configDir)
      clients.add(mcp)
      return mcp
    }
    const server: Server = {
      port,
      configDir,
      mcp: await start(),
      async stop() {
        await server.mcp.close()
        clients.delete(server.mcp)
      },
      async restart() {
        await server.stop()
        server.mcp = await start()
        return server.mcp
      },
    }
    await use(server)
    await Promise.all([...clients].map((c) => c.close().catch(() => {})))
    await rm(configDir, { recursive: true, force: true })
  },
})

/** Pareia, abre a fixture, liga o PxA e anota o botão Salvar. */
async function pairedWithOne(
  { context, sw, page, toggle, server }: { context: BrowserContext; sw: Worker; page: Page; toggle: (p: Page) => Promise<void>; server: Server },
  note = 'botão desalinhado',
) {
  const options = await pair(context, sw, server.mcp, server.port)
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  await annotate(page, '#save', note)
  await expect.poll(async () => (await listAnnotations(server.mcp))?.length).toBe(1)
  const [annotation] = (await listAnnotations(server.mcp))!
  return { options, annotation: annotation! }
}

test('CONE-04 parear pela página de Configurações com o código do pxa_pair mostra Conectado', async ({ context, sw, server }) => {
  // CONE-10: antes de parear, a ferramenta explica como conectar.
  const before = await callTool(server.mcp, 'list_annotations')
  expect(before.isError).toBe(true)
  expect(toolText(before)).toContain('pxa_pair')

  const options = await pair(context, sw, server.mcp, server.port)
  // CONF-01: as cinco seções da tela de Configurações.
  for (const name of ['Conexão MCP', 'Claude pode…', 'Sites liberados', 'Captura', 'Perfil']) {
    await expect(options.getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expect(options.getByRole('button', { name: 'Desconectar', exact: true })).toBeVisible()
  await expect(options.getByLabel('Código')).toBeHidden()
  // Pareada, a ferramenta responde (sem abas ligadas: lista vazia).
  expect(await listAnnotations(server.mcp)).toEqual([])
})

test('LER-01/LER-02 anotar na fixture e ler pelo list_annotations e get_annotation (com imagem PNG)', async ({ context, sw, page, toggle, server }) => {
  const { annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  expect(annotation).toMatchObject({
    number: 1,
    note: 'botão desalinhado',
    origin: BASE,
    url: `${BASE}/index.html`,
    status: 'aberta',
    hasShot: true,
  })
  expect(annotation.selector).toContain('save')
  expect(annotation.tabIds).toHaveLength(1)

  const res = await callTool(server.mcp, 'get_annotation', { id: annotation.id })
  expect(res.isError).toBeFalsy()
  expect(toolText(res)).toContain('botão desalinhado')
  const image = res.content.find((c) => c.type === 'image')
  expect(image?.mimeType).toBe('image/png')
  const png = pngSize(Buffer.from(image!.data!, 'base64'))
  expect(png.valid).toBe(true)
  expect(png.width).toBeGreaterThan(0)
})

test('LER-03 excluir no Painel some do list_annotations', async ({ context, sw, page, toggle, server }) => {
  await pairedWithOne({ context, sw, page, toggle, server }, 'primeira')
  await annotate(page, '#card', 'segunda')
  await expect.poll(async () => (await listAnnotations(server.mcp))?.map((a) => a.note).sort()).toEqual(['primeira', 'segunda'])

  await itemAction(page, 1, 'Excluir')
  await expect(items(page)).toHaveCount(1)
  await expect.poll(async () => (await listAnnotations(server.mcp))?.map((a) => a.note), { timeout: 1_000 }).toEqual(['segunda'])
})

test('DEST-01/DEST-02 highlight mostra o balão e clicar É esse devolve sim', async ({ context, sw, page, toggle, server }) => {
  const { annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  const pending = callTool(server.mcp, 'highlight', { id: annotation.id, message: 'É este botão Salvar?' })

  const ask = pxa(page).locator('.pxa-ask')
  await expect(ask).toBeVisible()
  await expect(ask).toContainText('É este botão Salvar?')
  await ask.getByRole('button', { name: 'É esse', exact: true }).click()

  const res = await pending
  expect(res.isError).toBeFalsy()
  expect(toolText(res)).toMatch(/^sim/)
  await expect(ask).toHaveCount(0)
})

test('RESO-02/RESO-05 resolve_annotation risca o item; recarregar e religar continua riscado', async ({ context, sw, page, toggle, server }) => {
  const { annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  const res = await callTool(server.mcp, 'resolve_annotation', { id: annotation.id, summary: 'alinhei o botão' })
  expect(res.isError).toBeFalsy()

  const resolved = pxa(page).locator('li.pxa-item--resolved')
  await expect(resolved).toHaveCount(1)
  await expect(resolved).toContainText('alinhei o botão')
  await expect(pxa(page).locator('.pxa-marker--resolved')).toHaveCount(1)
  await expect.poll(async () => (await listAnnotations(server.mcp))?.[0]?.status).toBe('resolvida')

  await page.reload()
  await toggle(page)
  await expect(markers(page)).toHaveCount(1)
  await expect(pxa(page).locator('.pxa-marker--resolved')).toHaveCount(1)
  await expect(resolved).toHaveCount(1)
  await expect(resolved).toContainText('alinhei o botão')
})

test('CONE-07 matar e subir o servidor reconecta sem parear de novo', async ({ context, sw, page, toggle, server }) => {
  test.setTimeout(60_000)
  const { options } = await pairedWithOne({ context, sw, page, toggle, server })

  await server.stop()
  await expect(bridgeStatus(options)).toContainText('Desconectado')

  const mcp = await server.restart()
  // Sem pxa_pair: a extensão reconecta com o token salvo e reenvia o estado (LER-06).
  await expect.poll(async () => (await listAnnotations(mcp))?.length, { timeout: 40_000 }).toBe(1)
  await expect(bridgeStatus(options)).toHaveText('Conectado')
})

test('SITE-01 com outra origem nos Sites liberados, list_annotations fica vazio', async ({ context, sw, page, toggle, server }) => {
  const { options, annotation } = await pairedWithOne({ context, sw, page, toggle, server })

  await options.getByLabel('Origem').fill('http://example.com')
  await options.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(options.getByText('http://example.com', { exact: true })).toBeVisible()

  await expect.poll(async () => await listAnnotations(server.mcp)).toEqual([])
  const res = await callTool(server.mcp, 'get_annotation', { id: annotation.id })
  expect(res.isError).toBe(true)
})

test('CAPT-01 com Print desligado a anotação nova chega sem imagem', async ({ context, sw, page, toggle, server }) => {
  const options = await pair(context, sw, server.mcp, server.port)
  const shot = options.getByLabel('Print', { exact: true })
  await shot.uncheck()
  // A página de Configurações relê o Perfil gravado: a caixa só fica desmarcada se gravou.
  await options.reload()
  await expect(options.getByLabel('Print', { exact: true })).not.toBeChecked()

  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  await annotate(page, '#save', 'sem print')
  await expect.poll(async () => (await listAnnotations(server.mcp))?.length).toBe(1)
  const [annotation] = (await listAnnotations(server.mcp))!
  expect(annotation!.hasShot).toBe(false)

  const res = await callTool(server.mcp, 'get_annotation', { id: annotation!.id })
  expect(res.isError).toBeFalsy()
  expect(toolText(res)).toContain('sem print')
  expect(res.content.some((c) => c.type === 'image')).toBe(false)
})
