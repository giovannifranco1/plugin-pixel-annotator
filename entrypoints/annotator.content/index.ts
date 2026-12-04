import { createController } from './controller'
import { openAnnotationDb } from './annotation-db'
import { createStore } from '@/lib/store'
import { syncStore } from '@/lib/persist'
import type { PxaMessage, ToggleResponse } from '@/lib/messages'
import { watchOrphan } from './orphan'
import { createProfileStorage, syncLocale } from '@/lib/profile-storage'
import type { AnnotationStore } from '@/lib/store'

type Controller = ReturnType<typeof createController>

/** Se o IndexedDB não responder a tempo, o PxA segue só na memória (com o aviso de saída). */
const LOAD_TIMEOUT_MS = 1500

/**
 * Carrega as anotações salvas no site antes de criar o controller (PERS-01): assim o store já nasce
 * com elas e nada as trata como "novas" (mascote, sons). Falha ou demora → memória + aviso de saída.
 */
async function loadStore(): Promise<{ store?: AnnotationStore; unloadGuard?: boolean }> {
  try {
    const db = await Promise.race([
      openAnnotationDb(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('IndexedDB demorou')), LOAD_TIMEOUT_MS)),
    ])
    const store = createStore(undefined, undefined, await db.load())
    let warned = false
    syncStore(store, db, (e) => {
      if (warned) return
      warned = true
      console.warn('[PxA] não consegui salvar as anotações neste site', e)
    })
    return { store, unloadGuard: false }
  } catch (e) {
    console.warn('[PxA] anotações só na memória desta aba', e)
    return {}
  }
}

/**
 * IDIO-01/03: o idioma vem do Perfil antes de montar a UI. Quando o dev troca o idioma, o PxA desmonta e monta de
 * novo com o mesmo store (as anotações ficam), religa se estava ligado e reabre as Configurações se estavam abertas.
 * `current()` devolve o controller da vez: quem guarda a referência antiga (o toggle do background) não a usa.
 */
async function boot() {
  const profile = createProfileStorage()
  let controller: Controller | null = null
  const [opts] = await Promise.all([
    loadStore(),
    syncLocale(profile, () => {
      if (!controller) return
      const wasActive = controller.isActive()
      const settingsOpen = controller.settingsOpen()
      controller.destroy()
      controller = null // desligado nesta aba: monta no idioma novo só no próximo toggle
      if (!wasActive) return
      current().toggle()
      if (settingsOpen) current().openSettings()
    }),
  ])
  const store = opts.store ?? createStore() // sem IndexedDB: memória, com o aviso de saída (unloadGuard padrão)
  const current = () => (controller ??= createController({ store, unloadGuard: opts.unloadGuard, profile }))
  current()
  return { current }
}
export default defineContentScript({
  // Sem `matches`: com registration 'runtime' o WXT copiaria `matches` para host_permissions (PLAT-01).
  registration: 'runtime',
  main() {
    const w = window as unknown as Record<string, unknown>
    if (w.__pxaAnnotator) return // já injetado nesta aba: o background só alterna
    const ready = boot().then((app) => {
      w.__pxaAnnotator = app
      return app
    })
    w.__pxaAnnotator = ready // marca a aba já na injeção: um segundo clique não injeta de novo
    // Responde depois do carregamento (`return true` mantém o canal aberto no Chrome). Boot que falhou
    // responde vazio: o background trata como "sem annotator" e reinjeta (VIVA-01), em vez de esperar para sempre.
    browser.runtime.onMessage.addListener((msg: PxaMessage, _sender, sendResponse) => {
      if (msg?.type !== 'pxa:toggle') return undefined
      ready.then(
        (app) => {
          app.current().toggle()
          sendResponse({ active: app.current().isActive() } satisfies ToggleResponse)
        },
        () => sendResponse(undefined),
      )
      return true
    })
    // VIVA-02: extensão recarregada com a aba aberta: sai da página e libera o marcador para a injeção nova.
    watchOrphan(
      () => Boolean(browser.runtime?.id),
      () => {
        void ready.then((app) => {
          app.current().destroy()
          if (w.__pxaAnnotator === app) delete w.__pxaAnnotator
        }, () => {})
        if (w.__pxaAnnotator === ready) delete w.__pxaAnnotator // só o marcador deste script, nunca o de uma injeção nova
      },
    )
  },
})
