import { actionsButton, annotate, BASE, expect, items, panel, pxa, setProfileLocale, test } from './harness'

// IDIO-01..03: os outros E2E rodam em português (o harness grava `locale: 'pt'`); aqui o perfil volta ao inglês.

test('IDIO-01 inglês por padrão: painel e menu de ações em inglês', async ({ page, sw, toggle }) => {
  // Perfil sem `locale` (instalação nova ou perfil de antes da 1.6.0): vale o padrão.
  await sw.evaluate(async () => {
    const chrome = (globalThis as any).chrome
    const { 'pxa:profile': p = {} } = await chrome.storage.local.get('pxa:profile')
    delete p.locale
    await chrome.storage.local.set({ 'pxa:profile': p })
  })
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  await expect(panel(page)).toBeVisible()
  await pxa(page).getByRole('button', { name: 'Actions', exact: true }).click()
  const menu = pxa(page).locator('.pxa-menu .pxa-menu-item')
  await expect(menu.filter({ hasText: /^Settings$/ })).toBeVisible()
  await expect(menu.filter({ hasText: /^Export \.zip$/ })).toBeVisible()
})

test('IDIO-03 trocar o idioma remonta o PxA aberto sem perder as anotações', async ({ page, sw, toggle }) => {
  await setProfileLocale(sw, 'en')
  await page.goto(`${BASE}/index.html`)
  await toggle(page)
  await annotate(page, 'h1', 'título apertado')
  await expect(items(page)).toHaveCount(1)
  await expect(pxa(page).getByRole('button', { name: 'Actions', exact: true })).toBeVisible()

  await setProfileLocale(sw, 'pt')
  await expect(actionsButton(page)).toBeVisible()
  await expect(panel(page)).toBeVisible()
  await expect(items(page)).toHaveCount(1)

  await setProfileLocale(sw, 'en')
  await expect(pxa(page).getByRole('button', { name: 'Actions', exact: true })).toBeVisible()
  await expect(items(page)).toHaveCount(1)
})

test('IDIO-02 seletor Language nas Configurações troca a página de opções na hora', async ({ context, sw }) => {
  await setProfileLocale(sw, 'en')
  const id = new URL(sw.url()).host
  const options = await context.newPage()
  await options.goto(`chrome-extension://${id}/options.html`)
  await expect(options.getByRole('heading', { name: 'PxA Settings' })).toBeVisible()
  await options.getByLabel('Language').selectOption('pt')
  await expect(options.getByRole('heading', { name: 'Configurações do PxA' })).toBeVisible()
  await expect(options.getByLabel('Idioma')).toHaveValue('pt')
})
