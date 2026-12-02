import { createBridgeClient } from '@/lib/bridge-client'
import { createBridgeRouter, type BridgeRouter } from '@/lib/bridge-router'
import { createCaptureQueue } from '@/lib/capture-queue'
import { ANNOTATOR_FILE, BLOCKED_TITLE, DEFAULT_TITLE, PROBE_FILE, type PxaMessage } from '@/lib/messages'
import { defaultProfile, type Profile } from '@/lib/profile'
import { createProfileStorage, type ProfileArea } from '@/lib/profile-storage'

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
    storage.onChange((next) => {
      const prev = profile
      profile = next
      router.profileChanged(prev, next)
    })
    await client.start()
  })().catch(() => {})
  return router
}

async function setBadge(tabId: number, text: string, title: string): Promise<void> {
  await Promise.all([browser.action.setBadgeText({ tabId, text }), browser.action.setTitle({ tabId, title })])
}

/**
 * Alterna o Modo Anotação na aba (ANOT-01/02). Pergunta ao isolated world se o annotator já existe
 * e injeta annotator + probe só na primeira vez. Qualquer falha marca a aba como não anotável (PLAT-02).
 */
export async function toggle(tabId: number): Promise<void> {
  const target = { tabId }
  try {
    const [check] = await browser.scripting.executeScript({
      target,
      func: () => Boolean((window as unknown as Record<string, unknown>).__pxaAnnotator),
    })
    if (!check?.result) {
      await Promise.all([
        browser.scripting.executeScript({ target, files: [ANNOTATOR_FILE] }),
        // COMP-04: sem o probe a anotação sai sem componente, mas o modo funciona.
        browser.scripting.executeScript({ target, files: [PROBE_FILE], world: 'MAIN' }).catch(() => undefined),
      ])
    }
    await browser.tabs.sendMessage(tabId, { type: 'pxa:toggle' } satisfies PxaMessage)
  } catch {
    return setBadge(tabId, '!', BLOCKED_TITLE)
  }
  await setBadge(tabId, '', DEFAULT_TITLE)
}

// Abas que pediram para reativar o PxA assim que a próxima navegação terminar (foco em anotação de
// outra rota). O content não sobrevive à navegação, então quem reinjeta e reativa é o background.
const pendingReinject = new Set<number>()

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
  if (status !== 'complete' || !pendingReinject.has(tabId)) return
  pendingReinject.delete(tabId)
  await toggle(tabId)
}

export default defineBackground(() => {
  const queue = createCaptureQueue(() => browser.tabs.captureVisibleTab({ format: 'png' }))
  const bridge = startBridge()

  browser.action.onClicked.addListener((tab) => {
    bridge.actionClicked()
    if (tab.id !== undefined) void toggle(tab.id)
  })

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => void onTabUpdated(tabId, changeInfo.status))
  browser.tabs.onRemoved.addListener((tabId) => bridge.tabRemoved(tabId))

  // Chrome (sem polyfill) não aceita Promise como retorno do listener: sendResponse + `return true`.
  browser.runtime.onMessage.addListener((msg: PxaMessage, sender, sendResponse) => {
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
