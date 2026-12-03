// Roteador da ponte MCP no background: registro de Abas ligadas, filtros (Sites liberados,
// "Claude pode…") e mensagens da página de Configurações. Puro: client, Perfil e abas injetados.
import type { BridgeClient, BridgeStatus } from './bridge-client'
import { isSiteAllowed, MAX_SEND_IDS, normalizeOrigin, type Req, type Res, type TabState } from './bridge-protocol'
import type { BridgeAck, BridgeReqResponse, BridgeSendResponse, PortLike, PortReq, PxaMessage } from './messages'
import type { Profile } from './profile'

export type RouterClient = Pick<
  BridgeClient,
  'send' | 'status' | 'onStatus' | 'wake' | 'reconnect' | 'pair' | 'probe' | 'disconnect'
>

export interface BridgeRouterDeps {
  client: RouterClient
  profile: () => Profile
  tabs: { send(tabId: number, msg: PxaMessage): Promise<unknown> }
  openOptions: () => Promise<void>
  /** Avisa a página de Configurações; sem a página aberta o envio falha e é ignorado. As abas ligadas recebem por `tabs.send`. */
  broadcast: (msg: PxaMessage) => void
}

export interface MessageSender {
  tab?: { id?: number; url?: string }
}

export interface BridgeRouter {
  /** Mensagem de runtime. `undefined` = não é da ponte; senão, a resposta (para o `sendResponse`). */
  onMessage(msg: PxaMessage, sender: MessageSender): Promise<unknown> | undefined
  /** `onRequest` do client: aplica os filtros e encaminha à aba. */
  onRequest(req: Req): Promise<Res>
  /** `onConnected` do client: estado completo (LER-06). */
  onConnected(): void
  tabRemoved(tabId: number): void
  profileChanged(prev: Profile, next: Profile): void
  /** Clique no ícone: ação explícita do dev, sai de `replaced` (CONE-12). */
  actionClicked(): void
  /** VIVO-01: alarme ou troca de aba/janela acordou o service worker: religa se caiu (sem brigar em `replaced`). */
  wake(): void
  /** PORT-01: a ponte da aba abriu a porta dela (`runtime.onConnect`). */
  portConnected(port: PortLike, tabId: number): void
}

type TabEntry = Omit<TabState, 't'>

const ACK: BridgeAck = { ok: true }

export function createBridgeRouter(deps: BridgeRouterDeps): BridgeRouter {
  const { client } = deps
  /** Todas as abas que mandaram estado, liberadas ou não; o filtro é aplicado no envio. */
  const linkedTabs = new Map<number, TabEntry>()

  /** PORT-01: porta de cada aba e os pedidos esperando resposta nela. */
  const ports = new Map<number, { port: PortLike; pending: Map<string, (res: BridgeReqResponse) => void> }>()
  let seq = 0

  const allowed = (tab: TabEntry) => isSiteAllowed(tab.origin, deps.profile().sites)

  /** Manda pela porta da aba; `null` = a aba não tem porta (cai no `tabs.send`). A porta caindo responde `not-linked`. */
  function viaPort(tabId: number, op: PortReq['op'], args: unknown): Promise<BridgeReqResponse> | null {
    const entry = ports.get(tabId)
    if (!entry) return null
    return new Promise((resolve) => {
      const id = String(++seq)
      entry.pending.set(id, resolve)
      try {
        entry.port.postMessage({ t: 'req', id, op, args } satisfies PortReq)
      } catch {
        entry.pending.delete(id)
        resolve({ ok: false, error: 'not-linked' })
      }
    })
  }

  function sync() {
    client.send({ t: 'sync', tabs: [...linkedTabs.values()].filter(allowed) })
  }

  function forget(tabId: number) {
    linkedTabs.delete(tabId)
    client.send({ t: 'tab-gone', tabId })
  }

  function setState(tabId: number, entry: TabEntry) {
    linkedTabs.set(tabId, entry)
    if (allowed(entry)) client.send({ t: 'tab-state', ...entry })
    else client.send({ t: 'tab-gone', tabId }) // SITE-01: pode ter saído da lista
  }

  /** LER-07/RESO-03: Reabrir do dev vale em todas as abas da origem, sem a trava `claude.resolve`. */
  function reopenElsewhere(fromTab: number, id: string, sender: MessageSender) {
    const origin = linkedTabs.get(fromTab)?.origin ?? (sender.tab?.url ? normalizeOrigin(sender.tab.url) : null)
    if (!origin) return
    for (const [tabId, tab] of linkedTabs) {
      if (tabId === fromTab || tab.origin !== origin) continue
      const sent = viaPort(tabId, 'reopen', { id })
      if (!sent) deps.tabs.send(tabId, { type: 'pxa:bridge-req', op: 'reopen', args: { id } }).catch(() => {})
    }
  }

  /** ENVI-04/06: só sai com a Ponte conectada e a origem da aba liberada. O servidor não confirma. */
  function sendToClaude(tabId: number | undefined, ids: unknown): BridgeSendResponse {
    const tab = tabId === undefined ? undefined : linkedTabs.get(tabId)
    if (!tab) return { ok: false, error: 'not-linked' }
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_SEND_IDS || !ids.every((id) => typeof id === 'string')) return { ok: false, error: 'bad-args' }
    if (client.status().state !== 'connected') return { ok: false, error: 'not-connected' }
    if (!allowed(tab)) return { ok: false, error: 'site-blocked' }
    client.send({ t: 'send', origin: tab.origin, ids })
    return { ok: true }
  }

  // `broadcast` (runtime.sendMessage) só chega às páginas da extensão. As abas com o PxA ligado (todas
  // estão em linkedTabs, liberadas ou não) recebem pelo tabs.sendMessage: é onde a janela de
  // Configurações pode estar aberta (JANE-04). O status nunca carrega o token.
  client.onStatus((status: BridgeStatus) => {
    const msg: PxaMessage = { type: 'pxa:bridge-status-changed', status }
    deps.broadcast(msg)
    for (const tabId of linkedTabs.keys()) deps.tabs.send(tabId, msg).catch(() => {})
  })

  return {
    onMessage(msg, sender) {
      const tabId = sender.tab?.id
      // CONE-11: no Firefox o event page dorme; qualquer mensagem de aba acorda a conexão.
      if (tabId !== undefined) client.wake()
      switch (msg?.type) {
        case 'pxa:bridge-state':
          if (tabId !== undefined) setState(tabId, { ...msg.state, tabId })
          return Promise.resolve(undefined)
        case 'pxa:bridge-gone':
          if (tabId !== undefined) forget(tabId)
          return Promise.resolve(undefined)
        case 'pxa:bridge-ping':
          // LER-06: background reiniciado esqueceu a aba → ela reenvia o estado.
          return Promise.resolve({ resend: tabId === undefined || !linkedTabs.has(tabId) })
        case 'pxa:bridge-reopen':
          if (tabId !== undefined) reopenElsewhere(tabId, msg.id, sender)
          return Promise.resolve(undefined)
        case 'pxa:bridge-send':
          return Promise.resolve(sendToClaude(tabId, msg.ids))
        case 'pxa:open-options':
          return deps.openOptions().then(() => undefined)
        case 'pxa:bridge-status':
          return Promise.resolve(client.status())
        case 'pxa:bridge-pair':
          return client.pair(msg.code)
        case 'pxa:bridge-probe':
          return client.probe()
        case 'pxa:bridge-disconnect':
          return client.disconnect().then(() => ACK)
        case 'pxa:bridge-reconnect':
          client.reconnect()
          return Promise.resolve(ACK)
        default:
          return undefined
      }
    },

    async onRequest(req) {
      const fail = (error: string): Res => ({ t: 'res', id: req.id, ok: false, error })
      const tab = linkedTabs.get(req.tabId)
      if (!tab) return fail('not-linked')
      if (!allowed(tab)) return fail('site-blocked')
      const { claude } = deps.profile()
      if (req.op === 'highlight' && !claude.highlight) return fail('disabled:highlight')
      if (req.op === 'resolve' && !claude.resolve) return fail('disabled:resolve')
      if ((req.op === 'preview' || req.op === 'variants') && !claude.preview) return fail('disabled:preview') // SEGC-03
      let reply: BridgeReqResponse | undefined
      try {
        reply = await (viaPort(req.tabId, req.op, req.args) ??
          (deps.tabs.send(req.tabId, { type: 'pxa:bridge-req', op: req.op, args: req.args }) as Promise<BridgeReqResponse | undefined>))
      } catch {
        reply = undefined // ninguém escutando: a aba fechou ou navegou sem avisar
      }
      // Resposta vazia = a aba tem o content script mas a ponte não escuta (desligada, órfã): não está ligada.
      if (!reply) {
        forget(req.tabId)
        return fail('not-linked')
      }
      if (reply.ok) return { t: 'res', id: req.id, ok: true, data: reply.data }
      return fail(reply.error)
    },

    onConnected: sync,

    tabRemoved(tabId) {
      if (linkedTabs.has(tabId)) forget(tabId)
    },

    profileChanged(prev, next) {
      if (prev.bridgePort !== next.bridgePort) client.reconnect()
      else if (prev.sites.join('\n') !== next.sites.join('\n')) sync()
    },

    portConnected(port, tabId) {
      const old = ports.get(tabId)
      const entry = { port, pending: new Map<string, (res: BridgeReqResponse) => void>() }
      ports.set(tabId, entry)
      if (old) {
        for (const resolve of old.pending.values()) resolve({ ok: false, error: 'not-linked' })
        try { old.port.disconnect() } catch { /* já caiu */ }
      }
      port.onMessage.addListener((msg) => {
        const m = msg as { t?: unknown; id?: unknown; res?: BridgeReqResponse }
        if (m?.t !== 'res' || typeof m.id !== 'string') return
        const resolve = entry.pending.get(m.id)
        entry.pending.delete(m.id)
        resolve?.(m.res && typeof m.res === 'object' ? m.res : { ok: false, error: 'bad-response' })
      })
      port.onDisconnect.addListener(() => {
        if (ports.get(tabId) !== entry) return // já trocada por uma porta nova
        ports.delete(tabId)
        for (const resolve of entry.pending.values()) resolve({ ok: false, error: 'not-linked' })
        entry.pending.clear()
        if (linkedTabs.has(tabId)) forget(tabId)
      })
    },

    wake() {
      client.wake()
    },

    actionClicked() {
      const s = client.status()
      if (s.state === 'disconnected' && 'reason' in s && s.reason === 'replaced') client.reconnect()
      else client.wake()
    },
  }
}
