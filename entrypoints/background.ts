import { createBridgeClient } from '@/lib/bridge-client'
import { createBridgeRouter, type BridgeRouter } from '@/lib/bridge-router'
import { createCaptureQueue } from '@/lib/capture-queue'
import { setLocale } from '@/lib/i18n'
import { ANNOTATOR_FILE, blockedTitle, BRIDGE_PORT, DEFAULT_TITLE, PROBE_FILE, type PortLike, type PxaMessage, type ToggleResponse } from '@/lib/messages'
import { defaultProfile, type Profile } from '@/lib/profile'
import { createProfileStorage, type ProfileArea } from '@/lib/profile-storage'

/**
 * VIVO-01: o navegador encerra o service worker ocioso e o WebSocket morre junto (visto no Yab: a Ponte caía ao sair
 * da aba e só voltava quando algo acordava o worker). O alarme acorda a cada 30 s (o mínimo do Chrome) e religa.
 */
export const KEEPALIVE_ALARM = 'pxa-keepalive'

/** Token da ponte: fora do Perfil, que é lido por content scripts em qualquer site. Só o background lê. */
export const BRIDGE_TOKEN_KEY = 'pxa:bridge-token'

export async function getBridgeToken(): Promise<string | null> {
  const value = (await browser.storage.local.get(BRIDGE_TOKEN_KEY))[BRIDGE_TOKEN_KEY]
  return typeof value === 'string' && value ? value : null
}

export async function setBridgeToken(token: string | null): Promise<void> {
  if (token) await browser.storage.local.set({ [BRIDGE_TOKEN_KEY]: token })
  else await browser.storage.local.remove(BRIDGE_TOKEN_KEY)
}

/** Cria o cliente da ponte e o roteador, com o Perfil acompanhando `storage.local`. */
function startBridge(): BridgeRouter {
  let profile: Profile = defaultProfile()
  const storage = createProfileStorage(browser.storage.local as unknown as ProfileArea)
  // Os callbacks do client usam `router`, que só existe abaixo; eles só disparam depois do `start()`.
  const client = createBridgeClient({
    socket: (url) => new WebSocket(url),
    getToken: getBridgeToken,
    setToken: setBridgeToken,
    port: () => profile.bridgePort,
    browser: import.meta.env.BROWSER === 'firefox' ? 'firefox' : 'chrome',
    onRequest: (req) => router.onRequest(req),
    onConnected: () => router.onConnected(),
  })
  const router = createBridgeRouter({
    client,
    profile: () => profile,
    tabs: { send: (tabId, msg) => browser.tabs.sendMessage(tabId, msg) },
    openOptions: () => browser.runtime.openOptionsPage(),
    // Sem a página de Configurações aberta o envio rejeita ("Receiving end does not exist").
    broadcast: (msg) => void browser.runtime.sendMessage(msg).catch(() => {}),
  })
  void (async () => {
    profile = await storage.load()
    setLocale(profile.locale) // IDIO-04: título do ícone no idioma do perfil
    storage.onChange((next) => {
      const prev = profile
      profile = next
      setLocale(next.locale)
      router.profileChanged(prev, next)
    })
    await client.start()
  })().catch(() => {})
  return router
}

async function setBadge(tabId: number, text: string, title: string): Promise<void> {
  await Promise.all([browser.action.setBadgeText({ tabId, text }), browser.action.setTitle({ tabId, title })])
}

/** O annotator da aba respondeu ao toggle? Rejeição (ninguém ouvindo) ou resposta vazia (só um script órfão) = não. */
async function sendToggle(tabId: number): Promise<boolean> {
  try {
    const res = (await browser.tabs.sendMessage(tabId, { type: 'pxa:toggle' } satisfies PxaMessage)) as ToggleResponse | undefined
    return typeof res?.active === 'boolean'
  } catch {
    return false
  }
}

/**
 * Restos de um annotator órfão (a extensão foi recarregada ou atualizada com a aba aberta): o marcador
 * faria a injeção nova desistir e a UI velha ficaria na página sem responder (VIVA-01).
 */
function clearOrphan() {
  delete (window as unknown as Record<string, unknown>).__pxaAnnotator
  for (const node of document.querySelectorAll('pxa-root')) node.remove()
}

/**
 * Alterna o Modo Anotação na aba (ANOT-01/02, VIVA-01). Pergunta ao annotator vivo (a mensagem, não o
 * marcador: depois de recarregar a extensão o marcador pode sobrar de um script órfão); sem resposta,
 * limpa os restos, injeta annotator + probe e manda de novo. Qualquer falha marca a aba como não anotável (PLAT-02).
 */
export async function toggle(tabId: number, quiet = false): Promise<void> {
  const target = { tabId }
  try {
    if (!(await sendToggle(tabId))) {
      await browser.scripting.executeScript({ target, func: clearOrphan })
      await Promise.all([
        browser.scripting.executeScript({ target, files: [ANNOTATOR_FILE] }),
        // COMP-04: sem o probe a anotação sai sem componente, mas o modo funciona.
        browser.scripting.executeScript({ target, files: [PROBE_FILE], world: 'MAIN' }).catch(() => undefined),
      ])
      if (!(await sendToggle(tabId))) throw new Error('annotator-silent')
    }
  } catch {
    // VOLT-01: religar sozinho depois de um reload pode falhar sem culpa da página (ex.: navegou para outra origem).
    return quiet ? undefined : setBadge(tabId, '!', blockedTitle())
  }
  await setBadge(tabId, '', DEFAULT_TITLE)
}

// Abas que pediram para reativar o PxA assim que a próxima navegação terminar (foco em anotação de
// outra rota, ou a página recarregou com o modo ativo: VOLT-01). O content não sobrevive à navegação,
// então quem reinjeta e reativa é o background.
const pendingReinject = new Set<number>()
/** VOLT-01: abas que saíram com o PxA ligado → URL de onde saíram. Só religa se voltar na mesma URL (reload). */
const pendingReload = new Map<number, string>()

/** VOLT-01: a página saiu com o PxA ligado (reload do dev server depois de o Claude editar o código). */
export function markReload(tabId: number, url: string): void {
  pendingReload.set(tabId, url)
}

/** URL atual e se já há annotator na página (o dev clicou no ícone antes): aí não mexe, senão desligaria. */
const pageAfterReload = () => ({ url: location.href, alive: '__pxaAnnotator' in window })

/** Navega a aba até a URL da anotação e marca para reativar o PxA quando ela terminar de carregar. */
export async function navigateForFocus(tabId: number, url: string): Promise<void> {
  pendingReinject.add(tabId)
  try {
    await browser.tabs.update(tabId, { url })
  } catch {
    pendingReinject.delete(tabId)
  }
}

/** Fim do carregamento de uma aba que pediu reativação: reinjeta e liga o Modo Anotação de novo. */
export async function onTabUpdated(tabId: number, status: string | undefined): Promise<void> {
  if (status !== 'complete') return
  if (pendingReinject.delete(tabId)) return toggle(tabId, true)
  const left = pendingReload.get(tabId)
  if (left === undefined) return
  pendingReload.delete(tabId)
  // Navegar para outra página não religa (como antes); só o reload, que volta na mesma URL.
  try {
    const [res] = await browser.scripting.executeScript({ target: { tabId }, func: pageAfterReload })
    const page = res?.result as ReturnType<typeof pageAfterReload> | undefined
    if (page?.url === left && !page.alive) await toggle(tabId, true)
  } catch { /* sem acesso à página (outra origem, activeTab perdido): o dev religa no ícone */ }
}

export default defineBackground(() => {
  const queue = createCaptureQueue(() => browser.tabs.captureVisibleTab({ format: 'png' }))
  const bridge = startBridge()

  browser.action.onClicked.addListener((tab) => {
    bridge.actionClicked()
    if (tab.id !== undefined) void toggle(tab.id)
  })

  // VIVO-01: listeners no topo acordam o worker encerrado; ao acordar, o client conecta (start) ou religa (wake).
  void Promise.resolve(browser.alarms.create(KEEPALIVE_ALARM, { periodInMinutes: 0.5 })).catch(() => {})
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === KEEPALIVE_ALARM) bridge.wake()
  })
  browser.tabs.onActivated.addListener(() => bridge.wake())
  browser.windows.onFocusChanged.addListener(() => bridge.wake())

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => void onTabUpdated(tabId, changeInfo.status))
  browser.tabs.onRemoved.addListener((tabId) => {
    pendingReinject.delete(tabId)
    pendingReload.delete(tabId)
    bridge.tabRemoved(tabId)
  })

  // PORT-01: cada aba ligada abre uma porta; os pedidos do Claude vão por ela.
  browser.runtime.onConnect.addListener((port) => {
    const tabId = port.sender?.tab?.id
    if (port.name === BRIDGE_PORT && tabId !== undefined) bridge.portConnected(port as unknown as PortLike, tabId)
  })

  // Chrome (sem polyfill) não aceita Promise como retorno do listener: sendResponse + `return true`.
  browser.runtime.onMessage.addListener((msg: PxaMessage, sender, sendResponse) => {
    if (msg?.type === 'pxa:bridge-gone' && msg.unloading && sender.tab?.id !== undefined && sender.url) markReload(sender.tab.id, sender.url) // VOLT-01
    const bridged = bridge.onMessage(msg, sender)
    if (bridged) {
      bridged.then(sendResponse, (err: unknown) => sendResponse({ error: String(err) }))
      return true
    }
    if (msg?.type === 'pxa:navigate') {
      if (sender.tab?.id !== undefined) void navigateForFocus(sender.tab.id, msg.url)
      return undefined
    }
    if (msg?.type !== 'pxa:capture') return undefined
    queue.enqueue().then(
      (dataUrl) => sendResponse({ dataUrl }),
      (err) => sendResponse({ error: String(err) }),
    )
    return true
  })

  // Gancho só no build de E2E: o Playwright não consegue clicar no ícone da extensão.
  if (import.meta.env.MODE === 'e2e') (globalThis as Record<string, unknown>).__pxaToggle = toggle
})
