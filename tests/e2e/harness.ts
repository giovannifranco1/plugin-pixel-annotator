import { test as base, chromium, type BrowserContext, type Locator, type Page, type Worker } from '@playwright/test'
import path from 'node:path'
import { PORT } from './port'

// `wxt build --mode e2e` sai com sufixo do modo; o build de produção nunca recebe o host permission de E2E.
const EXT = path.resolve('.output/chrome-mv3-e2e')
export const BASE = `http://localhost:${PORT}`

type Fixtures = {
  context: BrowserContext
  sw: Worker
  toggle: (page: Page) => Promise<void>
}

export const test = base.extend<Fixtures>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
      acceptDownloads: true,
    })
    await use(context)
    await context.close()
  },
  sw: async ({ context }, use) => {
    let [sw] = context.serviceWorkers()
    if (!sw) sw = await context.waitForEvent('serviceworker')
    await setProfileLocale(sw)
    await use(sw)
  },
  toggle: async ({ sw }, use) => {
    await use(async (page) => {
      await page.bringToFront()
      const tabId = await activeTabId(sw)
      await sw.evaluate((id) => (globalThis as any).__pxaToggle(id), tabId)
    })
  },
})

export const expect = test.expect

/**
 * Os E2E foram escritos com a interface em português: grava `locale: 'pt'` no perfil antes da primeira página.
 * O inglês padrão tem testes próprios (idioma.spec.ts), que passam `en`.
 */
export async function setProfileLocale(sw: Worker, locale: 'pt' | 'en' = 'pt'): Promise<void> {
  await sw.evaluate(async (l) => {
    const chrome = (globalThis as any).chrome
    const key = 'pxa:profile'
    const cur = (await chrome.storage.local.get(key))[key] ?? {}
    await chrome.storage.local.set({ [key]: { ...cur, locale: l } })
  }, locale)
}

/** Raiz da UI do PxA. Locators do Playwright atravessam shadow root aberto. */
export const pxa = (page: Page) => page.locator('pxa-root')
export const panel = (page: Page) => pxa(page).locator('.pxa-panel')
export const items = (page: Page) => pxa(page).locator('li.pxa-item')
export const markers = (page: Page) => pxa(page).locator('.pxa-marker')
export const editor = (page: Page) => pxa(page).locator('.pxa-editor textarea')
export const toast = (page: Page) => pxa(page).locator('.pxa-toast')
/** ⋮ do cabeçalho (menu de ações). */
export const actionsButton = (page: Page) => pxa(page).getByRole('button', { name: 'Ações', exact: true })

/** Id da aba ativa, consultado no service worker. */
export function activeTabId(sw: Worker): Promise<number> {
  return sw.evaluate(async () => {
    const chrome = (globalThis as any).chrome
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    return tab.id as number
  })
}

/** Clica no elemento da página e salva uma nota no editor do PxA. */
export async function annotate(page: Page, selector: string, note: string) {
  const before = await items(page).count()
  await page.locator(selector).first().click()
  const ta = editor(page)
  await ta.fill(note)
  await ta.press('Enter')
  await expect(items(page)).toHaveCount(before + 1)
}

/**
 * Apaga as anotações salvas no site (PERS-01), como se fosse o navegador de outra pessoa.
 * Feche antes as páginas com o PxA ativo nessa origem: conexão aberta bloqueia a exclusão.
 */
export async function forgetSaved(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('pxa-annotator')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('banco ainda aberto em outra página'))
  }))
}

/** Abre o ⋮ da anotação n e clica num item do menu dela (Editar, Desenhar no print, Excluir). */
export async function itemAction(page: Page, n: number, label: string) {
  await pxa(page).getByRole('button', { name: `Ações da anotação ${n}`, exact: true }).click()
  await pxa(page).locator('.pxa-menu .pxa-menu-item').filter({ hasText: new RegExp(`^${label}$`) }).click()
}

/** Item do menu de ações do cabeçalho (abre o menu se estiver fechado). */
export async function menuItem(page: Page, name: string) {
  const menu = pxa(page).locator('.pxa-menu')
  if (!(await menu.isVisible())) await actionsButton(page).click()
  return menu.locator('.pxa-menu-item').filter({ hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
}

/** Clica em "Exportar .zip" (menu de ações) e devolve nome, caminho e arquivos do zip baixado. */
export async function exportZip(page: Page) {
  const { readFile } = await import('node:fs/promises')
  const { unzipSync, strFromU8 } = await import('fflate')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    menuItem(page, 'Exportar .zip').then((item) => item.click()),
  ])
  const zipPath = (await download.path())!
  const files = unzipSync(new Uint8Array(await readFile(zipPath)))
  return { name: download.suggestedFilename(), path: zipPath, files, md: strFromU8(files['feedback.md']!) }
}

/** Folhas construídas no `document` (a Prévia do Claude entra como uma delas, SEGC-02). */
export const previewSheets = (page: Page) => page.evaluate(() => document.adoptedStyleSheets.length)

/** Largura e altura de um PNG lidas do cabeçalho IHDR. */
export function pngSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const signature = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)
  return { valid: signature, width: view.getUint32(16), height: view.getUint32(20) }
}

// ── Ponte MCP ───────────────────────────────────────────────────────────────

/** Servidor PxA de produção (`npm run build:mcp`), que o `test:e2e` gera antes do Playwright. */
const MCP_ENTRY = path.resolve('packages/pxa-mcp/dist/index.mjs')

/** Porta livre em 127.0.0.1: abre um servidor na porta 0, lê a porta e fecha. */
export async function freePort(): Promise<number> {
  const net = await import('node:net')
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as import('node:net').AddressInfo
      srv.close(() => resolve(port))
    })
  })
}

/** Sobe o Servidor PxA por stdio, como o Claude Code faz, e devolve o cliente MCP conectado. */
export async function startMcp(port: number, configDir: string) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client = new Client({ name: 'pxa-e2e', version: '0.0.0' })
  // Sem a caixa de entrada da sessão que roda o teste (INBX-01): o envio tem de sair no canal, para o cliente de teste,
  // e nunca cair no Claude Code de quem rodou `npm run test:e2e`.
  const { CLAUDE_CODE_MESSAGING_SOCKET: _socket, CLAUDE_CODE_MESSAGING_TOKEN: _token, ...base } = process.env
  const env = { ...base, PXA_PORT: String(port), PXA_CONFIG_DIR: configDir } as Record<string, string>
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [MCP_ENTRY], env, stderr: 'ignore' }))
  return client
}

export type McpClient = Awaited<ReturnType<typeof startMcp>>
type ToolContent = { type: string; text?: string; data?: string; mimeType?: string }
export type ToolCall = { content: ToolContent[]; isError?: boolean; structuredContent?: Record<string, unknown> }

/** Chama uma ferramenta do Servidor PxA. */
export async function callTool(mcp: McpClient, name: string, args: Record<string, unknown> = {}): Promise<ToolCall> {
  return (await mcp.callTool({ name, arguments: args })) as ToolCall
}

/** Texto (primeiro bloco `text`) do resultado de uma ferramenta. */
export const toolText = (res: ToolCall) => res.content.find((c) => c.type === 'text')?.text ?? ''

/** Anotações do `list_annotations`; `null` quando a ferramenta responde erro (ex.: sem extensão conectada). */
export async function listAnnotations(mcp: McpClient): Promise<Array<Record<string, any>> | null> {
  const res = await callTool(mcp, 'list_annotations')
  if (res.isError) return null
  return (res.structuredContent?.annotations ?? []) as Array<Record<string, any>>
}

/** Abre a página de Configurações da extensão numa aba própria. */
export async function openOptions(context: BrowserContext, sw: Worker): Promise<Page> {
  const id = new URL(sw.url()).host
  const page = await context.newPage()
  await page.goto(`chrome-extension://${id}/options.html`)
  await expect(page.getByRole('heading', { name: 'Configurações do PxA' })).toBeVisible()
  return page
}

/** Status da ponte nas Configurações (região `role=status`), na página de opções ou na janela. */
export const bridgeStatus = (options: Page | Locator) => options.getByRole('status')

/** Janela "Configurações do PxA" aberta pelo ⋮ do Painel (JANE-01). */
export const settingsWindow = (page: Page) => pxa(page).locator('.pxa-settings')

/** Abre a janela de Configurações pelo menu ⋮ do Painel (PxA já ligado na página). */
export async function openSettingsWindow(page: Page): Promise<Locator> {
  await (await menuItem(page, 'Configurações')).click()
  const win = settingsWindow(page)
  await expect(win).toBeVisible()
  return win
}

/**
 * Pareia a extensão com o servidor (CONE-04) numa tela de Configurações (a página de opções ou a janela):
 * Porta, Testar até o background ler a Porta nova, código do `pxa_pair`, Parear, espera "Conectado".
 */
export async function pairIn(options: Page | Locator, mcp: McpClient, port: number): Promise<void> {
  const portInput = options.getByLabel('Porta')
  await portInput.fill(String(port))
  await portInput.blur()
  // O Testar só responde depois que o background leu a Porta nova do Perfil.
  await expect(async () => {
    await options.getByRole('button', { name: 'Testar', exact: true }).click()
    await expect(options.getByText(/^Servidor respondeu em \d+ ms$/)).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 10_000 })

  const code = toolText(await callTool(mcp, 'pxa_pair')).match(/PXA-[A-Z0-9]{4}/)?.[0]
  expect(code).toBeTruthy()
  await options.getByLabel('Código').fill(code!)
  await options.getByRole('button', { name: 'Parear', exact: true }).click()
  await expect(bridgeStatus(options)).toHaveText('Conectado')
}

/** Pareia pela página de opções (CONE-04) e devolve essa página, que fica aberta. */
export async function pair(context: BrowserContext, sw: Worker, mcp: McpClient, port: number): Promise<Page> {
  const options = await openOptions(context, sw)
  await pairIn(options, mcp, port)
  return options
}
