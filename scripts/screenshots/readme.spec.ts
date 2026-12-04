import { chromium, test, type BrowserContext, type Page, type Worker } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { annotate, BASE, expect, callTool, editor, freePort, listAnnotations, openOptions, pairIn, setProfileLocale, panel, pxa, startMcp, toast, type McpClient } from '../../tests/e2e/harness'

const EXT = path.resolve('.output/chrome-mv3-e2e')
const MEDIA = path.resolve('media')

/** Prints em inglês, o idioma padrão (IDIO-01); a sessão Claude MCP pareia em português (o `pairIn` do harness) e troca depois. */
async function open(width: number, height: number, scale = 2, locale: 'en' | 'pt' = 'en'): Promise<{ context: BrowserContext; page: Page; sw: Worker }> {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    deviceScaleFactor: scale,
    viewport: { width, height },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  })
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  await setProfileLocale(sw, locale)
  const page = await context.newPage()
  await page.goto(`${BASE}/demo.html`)
  await page.locator('.feature-card').first().waitFor()
  await page.bringToFront()
  const tabId = await sw.evaluate(async () => {
    const chrome = (globalThis as any).chrome
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    return tab.id as number
  })
  await sw.evaluate((id) => (globalThis as any).__pxaToggle(id), tabId)
  await panel(page).waitFor()
  return { context, page, sw }
}

/**
 * Sessão no modo Claude MCP: Servidor PxA numa porta livre e numa pasta temporária (nunca a 7357 nem o
 * `~/.config/pxa` do dev), pareado pela página de opções, com o Modo do Painel em Claude MCP.
 */
async function openClaude(width = 1440, height = 760) {
  const port = await freePort()
  const configDir = await mkdtemp(path.join(tmpdir(), 'pxa-shots-'))
  const mcp = await startMcp(port, configDir)
  const { context, page, sw } = await open(width, height, 2, 'pt')
  const options = await openOptions(context, sw)
  await pairIn(options, mcp, port)
  await options.getByLabel('Variantes padrão').selectOption('3') // o print de variantes mostra 3, sem "o dev pediu 4"
  await options.waitForTimeout(300)
  await options.close()
  await setProfileLocale(sw, 'en') // o PxA aberto remonta em inglês (IDIO-03)
  await page.bringToFront()
  await expect(pxa(page).getByRole('combobox', { name: 'Mode' })).toBeVisible()
  await pxa(page).getByRole('combobox', { name: 'Mode' }).selectOption({ label: 'Claude MCP' })
  await pxa(page).locator('header .pxa-conx-dot').waitFor()
  const close = async () => {
    await context.close()
    await mcp.close().catch(() => {})
    await rm(configDir, { recursive: true, force: true })
  }
  return { context, page, mcp, close }
}

/** Id (lido pelo Servidor PxA) da anotação de número `n`. */
async function idOf(mcp: McpClient, n: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const found = (await listAnnotations(mcp))?.find((a) => a.number === n)
    if (found) return found.id as string
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`anotação #${n} não chegou ao servidor`)
}

async function generateVariants(page: Page, n: number) {
  await pxa(page).getByRole('button', { name: `Actions for annotation ${n}`, exact: true }).click()
  await pxa(page).getByRole('menuitemcheckbox', { name: 'Generate variants' }).click()
}

/** Sem toast nem destaque de hover no print. */
async function settle(page: Page) {
  await pxa(page).locator('.pxa-panel header').hover()
  await toast(page).waitFor({ state: 'detached', timeout: 8_000 }).catch(() => {})
  await page.waitForTimeout(250)
}

/** Rodapé de botões do n-ésimo card de recurso. */
const footer = (n: number) => `.feature-card >> nth=${n} >> .card-footer`

test('hero: anotações em desktop, tablet e mobile com hover', async () => {
  // 1440px: a página demo (1040px) cabe inteira ao lado do painel
  const { context, page } = await open(1440, 760)
  await annotate(page, footer(0), 'buttons overflowing the card')
  await annotate(page, '.btn', 'CTA needs more contrast')
  await page.setViewportSize({ width: 820, height: 760 })
  await annotate(page, 'h1', 'title wrapping badly on tablet')
  await page.setViewportSize({ width: 390, height: 760 })
  await annotate(page, '.stat >> nth=0', 'number overflowing the card on mobile')
  await page.setViewportSize({ width: 1440, height: 760 })
  await toast(page).waitFor({ state: 'detached', timeout: 8_000 }).catch(() => {})
  await page.locator('.stat >> nth=1').hover()
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${MEDIA}/hero.png` })
  await context.close()
})

test('editor: nota sobre o elemento clicado', async () => {
  const { context, page } = await open(1440, 760)
  await page.locator(footer(1)).click()
  await editor(page).fill('buttons too tight: give them room')
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${MEDIA}/editor.png` })
  await context.close()
})

test('mobile: painel recolhido em 390px', async () => {
  const { context, page } = await open(390, 760, 3)
  await annotate(page, footer(0), 'buttons overflowing the card')
  await annotate(page, 'h1', 'title too big on mobile')
  // Mouse sobre a barra do PxA: nenhum elemento da página fica destacado no print.
  await panel(page).hover()
  await toast(page).waitFor({ state: 'detached', timeout: 8_000 }).catch(() => {})
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${MEDIA}/mobile.png` })
  await context.close()
})

test('claude: Resolvida com balão, item com o Claude e item pedindo variantes', async () => {
  const { page, mcp, close } = await openClaude()
  await annotate(page, '.btn', 'CTA needs more contrast')
  await annotate(page, footer(0), 'buttons overflowing the card')
  await annotate(page, 'h1', 'stronger title highlight')
  await generateVariants(page, 3)
  await callTool(mcp, 'resolve_annotation', { id: await idOf(mcp, 1), summary: 'darkened the button pink' })
  await pxa(page).getByRole('button', { name: 'Send annotation 2 to Claude', exact: true }).click()
  await pxa(page).locator('.pxa-dots').waitFor()
  await settle(page)
  await page.screenshot({ path: `${MEDIA}/claude.png` })
  await close()
})

test('variantes: Seletor com 3 versões do rodapé do card', async () => {
  const { page, mcp, close } = await openClaude()
  await annotate(page, footer(1), 'buttons have no hierarchy: which is the main action?')
  await generateVariants(page, 1)
  const target = '.feature-card:nth-child(2) .card-footer'
  const pending = callTool(mcp, 'propose_variants', {
    id: await idOf(mcp, 1),
    variants: [
      { label: 'Highlighted example', why: 'See example converts the most: it becomes the primary button.', css: `${target} button:first-child { background: #7c5cff; border-color: #7c5cff; color: #fff }` },
      { label: 'Purple outline', why: 'Keeps both equal, just in the card color.', css: `${target} button { border-color: #7c5cff; color: #7c5cff }` },
      { label: 'Docs as a link', why: 'Takes weight off the secondary one.', css: `${target} button:last-child { border-color: transparent; background: none; color: #7c5cff; text-decoration: underline }` },
    ],
  }).catch(() => undefined) // fica aberto até o print; fechar o navegador encerra a chamada
  await pxa(page).locator('.pxa-variants').waitFor()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${MEDIA}/variants.png` })
  await close()
  await pending
})

test('prévia: CSS ao vivo com OK, Cancelar e Ajustar…', async () => {
  const { page, mcp, close } = await openClaude()
  await annotate(page, '.btn', 'CTA needs more contrast')
  const pending = callTool(mcp, 'preview_css', {
    id: await idOf(mcp, 1),
    css: '.btn { background: #d81b60; box-shadow: 0 4px 0 #8c0f3d }',
    message: 'Darker pink, with a solid shadow underneath. Look good?',
  }).catch(() => undefined)
  await pxa(page).locator('.pxa-variants').waitFor()
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${MEDIA}/preview.png` })
  await close()
  await pending
})
