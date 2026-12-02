import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { BrowserContext, Page, Worker } from '@playwright/test'
import {
  annotate,
  BASE,
  bridgeStatus,
  callTool,
  editor,
  expect,
  exportZip,
  freePort,
  itemAction,
  items,
  listAnnotations,
  markers,
  openOptions,
  openSettingsWindow,
  pair,
  pairIn,
  pngSize,
  previewSheets,
  toast,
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

test('JANE-01..07 Configurações em janela pelo ⋮: arrasta, pareia sem sair da página e grava no Perfil', async ({ context, sw, page, toggle, server }) => {
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  const pagesBefore = context.pages().length
  const win = await openSettingsWindow(page)
  expect(context.pages()).toHaveLength(pagesBefore) // JANE-01: sem aba nova
  for (const name of ['Conexão MCP', 'Claude pode…', 'Sites liberados', 'Captura', 'Perfil']) {
    await expect(win.getByRole('heading', { name, exact: true })).toBeVisible()
  }
  await expect(win).toHaveCSS('background-color', 'rgb(255, 250, 240)') // --pxa-paper do Padrão, não a página

  // JANE-02: arrasta pela barra do título.
  const before = (await win.boundingBox())!
  const head = (await win.locator('header').boundingBox())!
  await page.mouse.move(head.x + 40, head.y + head.height / 2)
  await page.mouse.down()
  await page.mouse.move(head.x + 240, head.y + head.height / 2 + 30, { steps: 5 })
  await page.mouse.up()
  const after = (await win.boundingBox())!
  expect(Math.round(after.x - before.x)).toBe(200)
  expect(Math.round(after.y - before.y)).toBe(30)

  // JANE-04/JANE-07: pareia digitando na janela; nada vira anotação e o status chega sem reabrir.
  await pairIn(win, server.mcp, server.port)
  await expect(win.getByRole('button', { name: 'Desconectar', exact: true })).toBeVisible()
  await expect(pxa(page).locator('.pxa-editor')).toHaveCount(0)
  await expect(items(page)).toHaveCount(0)
  expect(await listAnnotations(server.mcp)).toEqual([])

  // JANE-04: o servidor cai e a janela mostra o status novo sozinha.
  await server.stop()
  await expect(bridgeStatus(win)).toContainText('Desconectado')

  // JANE-03: a mudança grava no Perfil e a página de opções vê.
  await win.getByLabel('Print', { exact: true }).uncheck()
  await expect.poll(() => sw.evaluate(async () => (await (globalThis as any).chrome.storage.local.get('pxa:profile'))['pxa:profile']?.capture?.shot)).toBe(false)
  const options = await openOptions(context, sw)
  await expect(options.getByLabel('Print', { exact: true })).not.toBeChecked()

  // JANE-06: "Abrir numa aba" abre a página de opções (reserva). Com ela já aberta o navegador só a focaria.
  await options.close()
  await page.bringToFront()
  const [tab] = await Promise.all([context.waitForEvent('page'), win.getByRole('button', { name: 'Abrir numa aba', exact: true }).click()])
  await expect(tab.getByRole('heading', { name: 'Configurações do PxA' })).toBeVisible()

  // JANE-02: Esc fecha.
  await page.bringToFront()
  await win.getByLabel('Porta').focus()
  await page.keyboard.press('Escape')
  await expect(win).toBeHidden()
})

test('JANE-05/JANE-08/JANE-09 tema Noite na janela troca o Painel; cabe em 390px; desligar fecha', async ({ page, toggle }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  // No mobile o Painel nasce recolhido; o ⋮ continua no cabeçalho.
  const win = await openSettingsWindow(page)
  const box = (await win.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(box.y + box.height).toBeLessThanOrEqual(844)
  const close = win.getByRole('button', { name: 'Fechar configurações' })
  await expect(close).toBeInViewport()
  // Rolagem interna: o Perfil (última seção) chega rolando o corpo da janela.
  const body = win.locator('.pxa-settings-body')
  expect(await body.evaluate((b) => b.scrollHeight > b.clientHeight)).toBe(true)

  await win.getByLabel('Tema').selectOption('noite')
  await expect(win).toHaveCSS('background-color', 'rgb(27, 23, 38)')
  await expect(pxa(page).locator('.pxa-panel')).toHaveCSS('background-color', 'rgb(27, 23, 38)')
  await expect(page.locator('html')).not.toHaveAttribute('data-pxa-theme', /.*/)
  await expect(close).toBeInViewport()

  await toggle(page) // JANE-09
  await expect(win).toBeHidden()
})


// ── Variantes do Claude (fatia 2) ───────────────────────────────────────────

const VARIANTS = [
  { label: 'Fundo azul', why: 'Destaca a ação principal.', css: '#save { background-color: rgb(0, 0, 255) }' },
  { label: 'Fundo verde', why: 'Combina com o sucesso ao salvar.', css: '#save { background-color: rgb(0, 128, 0) }' },
  { label: 'Fundo vermelho', why: 'Chama atenção.', css: '#save { background-color: rgb(255, 0, 0) }' },
]
const ORIGINAL_BG = 'rgb(200, 200, 200)' // csp.css
const picker = (page: Page) => pxa(page).locator('.pxa-variants')
const saveBg = (page: Page) => page.locator('#save').evaluate((e) => getComputedStyle(e).backgroundColor)

/** Pareia, abre a fixture com CSP `style-src 'self'` e liga o PxA. */
async function pairedOnCsp({ context, sw, page, toggle, server }: { context: BrowserContext; sw: Worker; page: Page; toggle: (p: Page) => Promise<void>; server: Server }) {
  const options = await pair(context, sw, server.mcp, server.port)
  const response = await page.goto(`${BASE}/csp.html`)
  expect(response?.headers()['content-security-policy']).toBe("style-src 'self'")
  await toggle(page)
  expect(await saveBg(page)).toBe(ORIGINAL_BG)
  return options
}

/** Anota o botão Salvar (na fixture aberta) e devolve o id lido pelo Servidor PxA. */
async function annotateSave(page: Page, server: Server, note = 'botão sem destaque') {
  await annotate(page, '#save', note)
  await expect.poll(async () => (await listAnnotations(server.mcp))?.length).toBe(1)
  return (await listAnnotations(server.mcp))![0]!.id as string
}

test('VARV-01/QTDE-03/VARI-01..03/HIST-01..03/PREV-05 página com CSP: 3 variantes, alterna, escolhe B, Rodada no Painel e no export; reload tira a Prévia', async ({ context, sw, page, toggle, server }) => {
  test.setTimeout(60_000)
  const options = await pairedOnCsp({ context, sw, page, toggle, server })

  // VARV-01: o editor de nota não tem seletor; a quantidade vem de Configurações → Variantes padrão.
  await options.getByLabel('Variantes padrão').selectOption('3')
  await expect.poll(() => sw.evaluate(async () => (await (globalThis as any).chrome.storage.local.get('pxa:profile'))['pxa:profile']?.claude?.variants)).toBe(3)
  await page.bringToFront()
  await page.locator('#save').click()
  await editor(page).fill('botão sem destaque')
  await expect(pxa(page).getByRole('group', { name: 'Variantes' })).toHaveCount(0)
  await editor(page).press('Enter')
  await expect(items(page)).toHaveCount(1)
  await expect.poll(async () => (await listAnnotations(server.mcp))?.[0]?.variantCount).toBe(3)
  const id = (await listAnnotations(server.mcp))![0]!.id as string
  // QTDE-03: o get_annotation informa a quantidade pedida; VARV-01: o scanner diz quantas.
  expect(toolText(await callTool(server.mcp, 'get_annotation', { id }))).toContain('Variantes pedidas:** 3')
  await expect(items(page).first().locator('.pxa-item-working')).toContainText('Claude gerando 3 variantes…')

  // VARI-01: abre o Seletor com A aplicada ao vivo, sob CSP.
  const pending = callTool(server.mcp, 'propose_variants', { id, variants: VARIANTS })
  await expect(picker(page)).toBeVisible()
  await expect(picker(page).locator('.pxa-variant-card')).toHaveCount(3)
  await expect(picker(page)).not.toContainText('o dev pediu')
  await expect.poll(() => saveBg(page)).toBe('rgb(0, 0, 255)')
  expect(await previewSheets(page)).toBe(1) // SEGC-02: folha construída, nada no DOM
  expect(await page.evaluate(() => document.querySelectorAll('style, link[rel=stylesheet]:not([href="/csp.css"])').length)).toBe(0)

  // VARI-02: teclas trocam; 0 volta ao original.
  await page.keyboard.press('2')
  await expect.poll(() => saveBg(page)).toBe('rgb(0, 128, 0)')
  await page.keyboard.press('0')
  await expect.poll(() => saveBg(page)).toBe(ORIGINAL_BG)
  await page.keyboard.press('2')
  await expect.poll(() => saveBg(page)).toBe('rgb(0, 128, 0)')

  // VARI-03: Escolher devolve B com o CSS; a escolhida fica como Prévia.
  await picker(page).getByRole('button', { name: 'Escolher', exact: true }).click()
  const res = await pending
  expect(res.isError).toBeFalsy()
  expect(toolText(res)).toMatch(/^escolhida: B — "Fundo verde"/)
  expect(toolText(res)).toContain(VARIANTS[1]!.css)
  await expect(picker(page)).toBeHidden()
  expect(await saveBg(page)).toBe('rgb(0, 128, 0)')

  // HIST-01/HIST-02 e PREV-05: Rodada e selo Prévia no item do Painel.
  const item = items(page).first()
  await expect(item.locator('.pxa-item-variants-line')).toHaveText('Variantes: 1 rodada · última: escolhida B "Fundo verde"')
  await expect(item.locator('.pxa-preview-badge')).toHaveText('Prévia')

  // HIST-05: o get_annotation devolve a rodada ao Claude.
  expect(toolText(await callTool(server.mcp, 'get_annotation', { id }))).toContain('B — Fundo verde (escolhida)')

  // HIST-03: o feedback.md do zip leva a rodada com o CSS.
  const { md } = await exportZip(page)
  expect(md).toContain('### Variantes')
  expect(md).toContain('**B — Fundo verde (escolhida):** Combina com o sucesso ao salvar.')
  expect(md).toContain('```css\n#save { background-color: rgb(0, 128, 0) }\n```')

  // PREV-05: recarregar tira a Prévia (o código de verdade entra no reload).
  await page.reload()
  expect(await saveBg(page)).toBe(ORIGINAL_BG)
  expect(await previewSheets(page)).toBe(0)
})

test('PREV-01..05 preview_css por seletor: Desfazer volta ao original; Manter fica até Remover prévia no Painel', async ({ context, sw, page, toggle, server }) => {
  await pairedOnCsp({ context, sw, page, toggle, server })
  const css = '.page-title { color: rgb(0, 128, 0) }'
  const titleColor = () => page.locator('.page-title').evaluate((e) => getComputedStyle(e).color)

  // PREV-01/PREV-03: Desfazer tira o CSS.
  let pending = callTool(server.mcp, 'preview_css', { css, message: 'Título verde?', selector: '.page-title' })
  await expect(picker(page)).toBeVisible()
  await expect(picker(page)).toContainText('Título verde?')
  await expect.poll(titleColor).toBe('rgb(0, 128, 0)')
  await picker(page).getByRole('button', { name: 'Desfazer', exact: true }).click()
  expect(toolText(await pending)).toMatch(/^desfazer/)
  await expect.poll(titleColor).toBe('rgb(0, 0, 0)')
  expect(await previewSheets(page)).toBe(0)

  // PREV-05: Manter deixa a Prévia, com selo no cabeçalho do Painel (alvo por seletor).
  pending = callTool(server.mcp, 'preview_css', { css, message: 'E agora?', selector: '.page-title' })
  await expect(picker(page)).toBeVisible()
  await picker(page).getByRole('button', { name: 'Manter', exact: true }).click()
  expect(toolText(await pending)).toMatch(/^manter/)
  expect(await titleColor()).toBe('rgb(0, 128, 0)')
  const slot = pxa(page).locator('.pxa-preview-slot')
  await expect(slot.locator('.pxa-preview-badge')).toHaveText('Prévia')
  await expect(slot).toContainText('.page-title')
  // PREV-04: nada vira anotação.
  await expect(items(page)).toHaveCount(0)

  await slot.getByRole('button', { name: 'Remover prévia', exact: true }).click()
  await expect.poll(titleColor).toBe('rgb(0, 0, 0)')
  await expect(slot.locator('.pxa-preview-badge')).toHaveCount(0)
  expect(await previewSheets(page)).toBe(0)
})

test('SEGC-01 CSS com @import é recusado com texto legível e nada é aplicado', async ({ context, sw, page, toggle, server }) => {
  await pairedOnCsp({ context, sw, page, toggle, server })
  const id = await annotateSave(page, server)

  const res = await callTool(server.mcp, 'preview_css', { css: '@import "/x.css"; #save { background-color: rgb(0, 0, 255) }', message: 'm', id })
  expect(res.isError).toBe(true)
  expect(toolText(res)).toMatch(/^CSS recusado: o CSS usa @import/)
  expect(toolText(res)).toContain('Nada foi aplicado')

  const variants = await callTool(server.mcp, 'propose_variants', {
    id,
    variants: [VARIANTS[0], { label: 'Fundo de fora', why: 'w', css: '#save { background: url(https://example.com/x.png) }' }],
  })
  expect(variants.isError).toBe(true)
  expect(toolText(variants)).toContain('Variante B ("Fundo de fora")')

  await expect(picker(page)).toBeHidden()
  expect(await saveBg(page)).toBe(ORIGINAL_BG)
  expect(await previewSheets(page)).toBe(0)
})

test('SEGC-03 com Pré-visualizar CSS desligado, preview_css e propose_variants respondem que a ação foi desligada', async ({ context, sw, page, toggle, server }) => {
  const options = await pairedOnCsp({ context, sw, page, toggle, server })
  const id = await annotateSave(page, server)

  await options.getByLabel('Pré-visualizar CSS').uncheck()
  await expect.poll(() => sw.evaluate(async () => (await (globalThis as any).chrome.storage.local.get('pxa:profile'))['pxa:profile']?.claude?.preview)).toBe(false)

  for (const res of [
    await callTool(server.mcp, 'preview_css', { css: VARIANTS[0]!.css, message: 'm', id }),
    await callTool(server.mcp, 'propose_variants', { id, variants: VARIANTS }),
  ]) {
    expect(res.isError).toBe(true)
    expect(toolText(res)).toContain('desligou a ação Pré-visualizar CSS')
  }
  await expect(picker(page)).toBeHidden()
  expect(await saveBg(page)).toBe(ORIGINAL_BG)
})

test('VARI-05 Misturar… devolve o pedido do dev e volta a página ao original', async ({ context, sw, page, toggle, server }) => {
  await pairedOnCsp({ context, sw, page, toggle, server })
  const id = await annotateSave(page, server)

  const pending = callTool(server.mcp, 'propose_variants', { id, variants: VARIANTS.slice(0, 2) })
  await expect(picker(page)).toBeVisible()
  // VARI-07: o dev pediu 1 (padrão) e o Claude mandou 2.
  await expect(picker(page)).toContainText('o dev pediu 1')
  await picker(page).getByRole('button', { name: 'Misturar…', exact: true }).click()
  await picker(page).getByLabel('Como misturar?').fill('o azul do A com borda do B')
  await picker(page).getByRole('button', { name: 'Enviar', exact: true }).click()

  const text = toolText(await pending)
  expect(text).toMatch(/^misturar/)
  expect(text).toContain('o azul do A com borda do B')
  await expect.poll(() => saveBg(page)).toBe(ORIGINAL_BG)
  await expect(items(page).first().locator('.pxa-item-variants-line')).toHaveText('Variantes: 1 rodada · última: misturar')
})


// ── Mandar pro Claude, scanner e indicador da Ponte (feature mcp-enviar-claude) ─────────────

const sendButton = (page: Page, n: number) => pxa(page).getByRole('button', { name: `Mandar a anotação ${n} pro Claude`, exact: true })
const scans = (page: Page) => pxa(page).locator('.pxa-scan:not(.pxa-scan--waiting) .pxa-box:visible')
const conx = (page: Page) => pxa(page).locator('header .pxa-conx')

test('ENVI-03 sem Ponte: Copiar pedido copia o pedido do item e o das abertas', async ({ context, page, toggle }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  await page.locator('#save').click()
  await expect(editor(page)).toBeVisible()
  await editor(page).fill('botão desalinhado')
  await editor(page).press('Enter')
  await expect(items(page)).toHaveCount(1)
  await annotate(page, '#card', 'card sem respiro')
  await expect(items(page)).toHaveCount(2)
  await expect(conx(page)).toBeHidden() // CONX-01: sem pareamento, sem indicador

  await sendButton(page, 2).click()
  await expect(toast(page)).toHaveText('Pedido copiado — cole no Claude Code')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`Pega no PxA a anotação #2 de ${BASE} e resolve.`)

  await pxa(page).getByRole('button', { name: 'Mandar as anotações abertas pro Claude', exact: true }).click() // ENVI-02: só ícone no rodapé
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`Pega no PxA as anotações abertas de ${BASE} (#1, #2) e resolve uma por uma.`)
})

test('ENVI-04/ENVI-05/SCAN-01 modo Canal: o cliente MCP recebe notifications/claude/channel e o scanner aparece no elemento', async ({ context, sw, page, toggle, server }) => {
  const received: Array<{ method: string; params?: Record<string, any> }> = []
  server.mcp.fallbackNotificationHandler = async (n) => void received.push(n as never)
  expect(server.mcp.getServerCapabilities()?.experimental?.['claude/channel']).toEqual({})

  const { options, annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  await options.getByRole('radio', { name: 'Canal do Claude Code' }).check()
  await expect.poll(() => sw.evaluate(async () => (await (globalThis as any).chrome.storage.local.get('pxa:profile'))['pxa:profile']?.sendMode)).toBe('channel')
  await page.bringToFront()

  await sendButton(page, 1).click()
  await expect(toast(page)).toHaveText('Enviado ao Claude. Se nada acontecer, abra a sessão com o canal do PxA ou use Copiar pedido.')
  await expect.poll(() => received.length).toBe(1)
  expect(received[0]!.method).toBe('notifications/claude/channel')
  expect(received[0]!.params!.meta).toEqual({ origin: BASE, ids: annotation.id })
  expect(received[0]!.params!.content).toContain(`Pega no PxA a anotação #1 de ${BASE} e resolve.`)
  expect(received[0]!.params!.content).toContain('botão desalinhado')

  // SCAN-01: moldura sobre o elemento e selo no item do Painel.
  await expect(scans(page)).toHaveCount(1)
  await expect(pxa(page).locator('.pxa-scan-badge:visible')).toContainText('Claude trabalhando…')
  await expect(items(page).first().locator('.pxa-item-working')).toContainText('Claude trabalhando…')
  const save = (await page.locator('#save').boundingBox())!
  const frame = (await scans(page).first().boundingBox())!
  expect(Math.round(frame.x)).toBe(Math.round(save.x - 2))
  expect(Math.round(frame.width)).toBe(Math.round(save.width + 4))
})

test('SCAN-01/SCAN-02 get_annotation liga o scanner; resolve_annotation desliga', async ({ context, sw, page, toggle, server }) => {
  const { annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  await expect(scans(page)).toHaveCount(0)
  expect((await callTool(server.mcp, 'get_annotation', { id: annotation.id })).isError).toBeFalsy()
  await expect(scans(page)).toHaveCount(1)
  await expect(items(page).first().locator('.pxa-item-working')).toBeVisible()

  expect((await callTool(server.mcp, 'resolve_annotation', { id: annotation.id, summary: 'alinhei' })).isError).toBeFalsy()
  await expect(scans(page)).toHaveCount(0)
  await expect(items(page).first().locator('.pxa-item-working')).toHaveCount(0)
})

test('SCAN-04/SCAN-06 set_status: aguardando troca a varredura por "Claude perguntou: …"; parado apaga', async ({ context, sw, page, toggle, server }) => {
  const { annotation } = await pairedWithOne({ context, sw, page, toggle, server })
  expect((await callTool(server.mcp, 'get_annotation', { id: annotation.id })).isError).toBeFalsy()
  await expect(scans(page)).toHaveCount(1) // varrendo

  const question = 'Quer o botão alinhado à esquerda ou centralizado?'
  const waiting = await callTool(server.mcp, 'set_status', { id: annotation.id, state: 'aguardando', message: question })
  expect(waiting.isError).toBeFalsy()
  const badge = pxa(page).locator('.pxa-scan-badge--waiting:visible')
  await expect(badge).toContainText(`Claude perguntou: ${question}`)
  await expect(scans(page)).toHaveCount(0) // sem a moldura que varre
  await expect(pxa(page).locator('.pxa-scan--waiting .pxa-box:visible')).toHaveCount(1)
  await expect(items(page).first().locator('.pxa-item-working--waiting')).toContainText(`Claude perguntou: ${question}`)

  expect((await callTool(server.mcp, 'set_status', { id: annotation.id, state: 'parado' })).isError).toBeFalsy()
  await expect(badge).toHaveCount(0)
  await expect(pxa(page).locator('.pxa-scan--waiting .pxa-box:visible')).toHaveCount(0)
  await expect(items(page).first().locator('.pxa-item-working')).toHaveCount(0)
})

test('CONX-01 indicador no cabeçalho: Conectado ao Claude; servidor parado vira Reconectando; clicar abre Configurações', async ({ context, sw, page, toggle, server }) => {
  await pairedWithOne({ context, sw, page, toggle, server })
  await expect(conx(page)).toBeVisible()
  await expect(conx(page)).toHaveAttribute('aria-label', 'Conectado ao Claude')
  await expect(conx(page)).toHaveAttribute('data-tone', 'ok')

  await server.stop()
  await expect(conx(page)).toHaveAttribute('aria-label', 'Reconectando ao Claude…')
  await expect(conx(page)).toHaveAttribute('data-tone', 'wait')
  await conx(page).click()
  await expect(pxa(page).locator('.pxa-settings')).toBeVisible()
})
