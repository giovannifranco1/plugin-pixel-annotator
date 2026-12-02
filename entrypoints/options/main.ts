import type { PxaMessage } from '@/lib/messages'
import { createProfileStorage, type ProfileArea } from '@/lib/profile-storage'
import { createOptionsUi } from './options-ui'
import { OPTIONS_STYLES } from './options-styles'

const style = document.createElement('style')
style.textContent = OPTIONS_STYLES
document.head.append(style)

createOptionsUi(document.getElementById('app')!, {
  send: (msg) => browser.runtime.sendMessage(msg),
  onBroadcast(cb) {
    // Sem retorno: a página só escuta; quem responde às abas é o background.
    const listener = (msg: unknown) => {
      cb(msg as PxaMessage)
    }
    browser.runtime.onMessage.addListener(listener)
    return () => browser.runtime.onMessage.removeListener(listener)
  },
  storage: createProfileStorage(browser.storage.local as unknown as ProfileArea),
})
