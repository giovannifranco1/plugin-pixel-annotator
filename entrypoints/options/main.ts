import type { PxaMessage } from '@/lib/messages'
import { createProfileStorage, syncLocale, type ProfileArea } from '@/lib/profile-storage'
import { getLocale, LOCALE_TAGS } from '@/lib/i18n'
import { createOptionsUi, settingsTitle, type OptionsDeps } from './options-ui'
import { OPTIONS_STYLES } from './options-styles'

const style = document.createElement('style')
style.textContent = OPTIONS_STYLES
document.head.append(style)

const storage = createProfileStorage(browser.storage.local as unknown as ProfileArea)
const deps: OptionsDeps = {
  send: (msg) => browser.runtime.sendMessage(msg),
  onBroadcast(cb) {
    // Sem retorno: a página só escuta; quem responde às abas é o background.
    const listener = (msg: unknown) => {
      cb(msg as PxaMessage)
    }
    browser.runtime.onMessage.addListener(listener)
    return () => browser.runtime.onMessage.removeListener(listener)
  },
  storage,
}

/** IDIO-03: a tela nasce no idioma do perfil e se recria quando ele muda. */
function applyLocale() {
  document.documentElement.lang = LOCALE_TAGS[getLocale()]
  document.title = settingsTitle()
}

async function start() {
  const root = document.getElementById('app')!
  let ui: ReturnType<typeof createOptionsUi> | undefined
  await syncLocale(storage, () => {
    applyLocale()
    ui?.destroy()
    ui = createOptionsUi(root, deps)
  })
  applyLocale()
  ui = createOptionsUi(root, deps)
}
void start()
