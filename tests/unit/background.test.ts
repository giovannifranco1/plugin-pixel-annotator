import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import background, { BRIDGE_TOKEN_KEY, KEEPALIVE_ALARM, getBridgeToken, markReload, navigateForFocus, onTabUpdated, setBridgeToken, toggle } from '@/entrypoints/background'
import type { MockInstance } from 'vitest'
import { ANNOTATOR_FILE, BLOCKED_TITLE, PROBE_FILE } from '@/lib/messages'

const TAB = 7
// As assinaturas do @wxt-dev/browser não descrevem o retorno real das APIs; o spy precisa de um tipo livre.
type AnyFn = (...args: any[]) => any
const spy = (obj: object, key: string) => vi.spyOn(obj as Record<string, AnyFn>, key) as MockInstance<AnyFn>

/** executeScript falso: a checagem (`func`) responde se o annotator já está na aba. */
function fakeExec({ injected = false, failProbe = false, blocked = false } = {}) {
  return spy(browser.scripting, 'executeScript').mockImplementation(async (opts: any) => {
    if (blocked) throw new Error('Cannot access a chrome:// URL')
    if (opts.func) return [{ result: injected }]
    if (opts.world === 'MAIN' && failProbe) throw new Error('world MAIN indisponível')
    return []
  })
}

beforeEach(() => {
  fakeBrowser.reset()
  vi.restoreAllMocks()
  // O fake-browser não implementa portas; o background só registra o listener (PORT-01).
  spy(browser.runtime.onConnect, 'addListener').mockImplementation(() => {})
})

describe('background', () => {
  /** Primeira mensagem sem ninguém para ouvir (aba sem PxA, ou só com um script órfão); depois responde. */
  const NO_RECEIVER = new Error('Could not establish connection. Receiving end does not exist.')
  const noAnnotatorYet = () => spy(browser.tabs, 'sendMessage').mockRejectedValueOnce(NO_RECEIVER).mockResolvedValue({ active: true })

  test('ANOT-01 primeira vez: ninguém responde ao toggle, limpa restos, injeta annotator e probe (MAIN) e envia toggle de novo', async () => {
    const exec = fakeExec()
    const send = noAnnotatorYet()
    await toggle(TAB)
    expect(exec).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: TAB }, func: expect.any(Function) })) // limpa marcador e UI órfãos
    expect(exec).toHaveBeenCalledWith({ target: { tabId: TAB }, files: [ANNOTATOR_FILE] })
    expect(exec).toHaveBeenCalledWith({ target: { tabId: TAB }, files: [PROBE_FILE], world: 'MAIN' })
    expect(send).toHaveBeenCalledTimes(2)
    expect(send).toHaveBeenCalledWith(TAB, { type: 'pxa:toggle' })
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('')
  })

  test('ANOT-02/VIVA-01 annotator vivo responde ao toggle: não injeta nada', async () => {
    const exec = fakeExec({ injected: true })
    const send = spy(browser.tabs, 'sendMessage').mockResolvedValue({ active: false })
    await toggle(TAB)
    expect(exec).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledTimes(1)
  })

  test('VIVA-01 resposta vazia ao toggle (script órfão depois de recarregar a extensão): reinjeta em vez de confiar no marcador', async () => {
    const exec = fakeExec({ injected: true })
    const send = spy(browser.tabs, 'sendMessage').mockResolvedValueOnce(undefined).mockResolvedValue({ active: true })
    await toggle(TAB)
    expect(exec).toHaveBeenCalledWith({ target: { tabId: TAB }, files: [ANNOTATOR_FILE] })
    expect(send).toHaveBeenCalledTimes(2)
  })

  test('VIVA-01 a limpeza apaga o marcador velho e a UI órfã da página', async () => {
    const exec = fakeExec()
    noAnnotatorYet()
    await toggle(TAB)
    const clean = exec.mock.calls.map((c) => c[0]).find((o: any) => o.func)!.func as () => void
    const w = window as unknown as Record<string, unknown>
    w.__pxaAnnotator = { velho: true }
    document.body.append(document.createElement('pxa-root'))
    clean()
    expect(w.__pxaAnnotator).toBeUndefined()
    expect(document.querySelector('pxa-root')).toBeNull()
  })

  test('VIVA-01 injetou e mesmo assim ninguém responde: badge "!"', async () => {
    fakeExec()
    spy(browser.tabs, 'sendMessage').mockRejectedValue(NO_RECEIVER)
    await toggle(TAB)
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('!')
  })

  test('PLAT-02 injeção falha: badge "!" e título "PxA não pode anotar esta página" na aba', async () => {
    fakeExec({ blocked: true })
    spy(browser.tabs, 'sendMessage').mockRejectedValue(NO_RECEIVER)
    await toggle(TAB)
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('!')
    expect(await browser.action.getTitle({ tabId: TAB })).toBe(BLOCKED_TITLE)
  })

  test('PLAT-02 sucesso limpa badge e título', async () => {
    await browser.action.setBadgeText({ tabId: TAB, text: '!' })
    fakeExec({ injected: true })
    spy(browser.tabs, 'sendMessage').mockResolvedValue({ active: true })
    await toggle(TAB)
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('')
    expect(await browser.action.getTitle({ tabId: TAB })).toBe('PixelAnnotator')
  })

  test('COMP-04 probe falha mas annotator injeta: toggle segue', async () => {
    fakeExec({ failProbe: true })
    const send = noAnnotatorYet()
    await toggle(TAB)
    expect(send).toHaveBeenCalledTimes(2)
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('')
  })

  test('PAIN-02 foco em outra rota: navega a aba, marca reinjeção e reativa no fim do carregamento', async () => {
    const update = spy(browser.tabs, 'update').mockResolvedValue({})
    await navigateForFocus(TAB, 'https://site/app/x')
    expect(update).toHaveBeenCalledWith(TAB, { url: 'https://site/app/x' })
    const exec = fakeExec()
    const send = spy(browser.tabs, 'sendMessage').mockRejectedValueOnce(new Error('Receiving end does not exist')).mockResolvedValue({ active: true })
    await onTabUpdated(TAB, 'loading') // ainda carregando: não reinjeta
    await onTabUpdated(999, 'complete') // outra aba, sem pendência
    expect(exec).not.toHaveBeenCalled()
    await onTabUpdated(TAB, 'complete')
    expect(exec).toHaveBeenCalledWith({ target: { tabId: TAB }, files: [ANNOTATOR_FILE] })
    expect(send).toHaveBeenCalledWith(TAB, { type: 'pxa:toggle' })
    exec.mockClear()
    await onTabUpdated(TAB, 'complete') // pendência já consumida: não reinjeta de novo
    expect(exec).not.toHaveBeenCalled()
  })

  test('VOLT-01 a página recarregou com o PxA ligado: religa se voltou na mesma URL; outra URL ou sem acesso, não (e sem badge)', async () => {
    markReload(TAB, 'https://site/app')
    const exec = fakeExec()
    exec.mockImplementation(async (opts: { func?: unknown }) => (opts.func ? [{ result: { url: 'https://site/app', alive: false } }] : []))
    const send = spy(browser.tabs, 'sendMessage').mockRejectedValueOnce(new Error('Receiving end does not exist')).mockResolvedValue({ active: true })
    await onTabUpdated(TAB, 'complete')
    expect(exec).toHaveBeenCalledWith({ target: { tabId: TAB }, files: [ANNOTATOR_FILE] })
    expect(send).toHaveBeenCalledWith(TAB, { type: 'pxa:toggle' })

    exec.mockClear()
    send.mockClear()
    markReload(TAB, 'https://site/app')
    exec.mockImplementation(async (opts: { func?: unknown }) => (opts.func ? [{ result: { url: 'https://site/outra', alive: false } }] : []))
    await onTabUpdated(TAB, 'complete') // navegou: não religa
    expect(send).not.toHaveBeenCalled()

    markReload(TAB, 'https://site/app')
    exec.mockImplementation(async (opts: { func?: unknown }) => (opts.func ? [{ result: { url: 'https://site/app', alive: true } }] : []))
    await onTabUpdated(TAB, 'complete') // o dev já religou no ícone: não manda toggle (desligaria)
    expect(send).not.toHaveBeenCalled()

    markReload(TAB, 'https://site/app')
    exec.mockRejectedValue(new Error('Cannot access contents of the page'))
    await onTabUpdated(TAB, 'complete')
    expect(send).not.toHaveBeenCalled()
    expect(await browser.action.getBadgeText({ tabId: TAB })).toBe('')
  })

  test('PAIN-02 falha ao navegar não deixa a aba marcada para reinjeção', async () => {
    spy(browser.tabs, 'update').mockRejectedValue(new Error('aba sumiu'))
    await navigateForFocus(TAB, 'https://site/app/x')
    const exec = fakeExec()
    spy(browser.tabs, 'sendMessage').mockResolvedValue({ active: true })
    await onTabUpdated(TAB, 'complete')
    expect(exec).not.toHaveBeenCalled()
  })

  test('CAPT-07 pxa:capture responde via sendResponse e o listener retorna true', async () => {
    const add = vi.spyOn(browser.runtime.onMessage, 'addListener')
    spy(browser.tabs, 'captureVisibleTab').mockResolvedValue('data:image/png;base64,AAAA')
    background.main()
    const listener = add.mock.calls[0]![0] as (msg: unknown, sender: unknown, sendResponse: (r: unknown) => void) => unknown
    const sendResponse = vi.fn()
    expect(listener({ type: 'pxa:capture' }, {}, sendResponse)).toBe(true)
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ dataUrl: 'data:image/png;base64,AAAA' }))
    expect(listener({ type: 'outra' }, {}, vi.fn())).toBeUndefined()
  })
  test('CONF-01 pxa:open-options pelo listener abre a página de opções', async () => {
    const add = vi.spyOn(browser.runtime.onMessage, 'addListener')
    const open = spy(browser.runtime, 'openOptionsPage').mockResolvedValue(undefined)
    background.main()
    const listener = add.mock.calls[0]![0] as (msg: unknown, sender: unknown, sendResponse: (r: unknown) => void) => unknown
    listener({ type: 'pxa:open-options' }, { tab: { id: TAB } }, vi.fn())
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  })

  test('CONE-07 pxa:bridge-status responde via sendResponse e o listener retorna true', async () => {
    const add = vi.spyOn(browser.runtime.onMessage, 'addListener')
    background.main()
    const listener = add.mock.calls[0]![0] as (msg: unknown, sender: unknown, sendResponse: (r: unknown) => void) => unknown
    const sendResponse = vi.fn()
    expect(listener({ type: 'pxa:bridge-status' }, {}, sendResponse)).toBe(true)
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith(expect.objectContaining({ state: expect.any(String) })))
  })

  test('VIVO-01 o Yab/Chrome encerra o service worker: alarme de 30 s, troca de aba e foco de janela acordam e religam a Ponte', async () => {
    const create = spy(browser.alarms, 'create')
    const onAlarm = vi.spyOn(browser.alarms.onAlarm, 'addListener')
    const onActivated = vi.spyOn(browser.tabs.onActivated, 'addListener')
    const onFocus = vi.spyOn(browser.windows.onFocusChanged, 'addListener')
    background.main()
    expect(create).toHaveBeenCalledWith(KEEPALIVE_ALARM, { periodInMinutes: 0.5 })
    expect(onAlarm).toHaveBeenCalledTimes(1)
    expect(onActivated).toHaveBeenCalledTimes(1)
    expect(onFocus).toHaveBeenCalledTimes(1)
  })

  test('CONE-07 token da ponte fica em storage.local na chave pxa:bridge-token', async () => {
    expect(BRIDGE_TOKEN_KEY).toBe('pxa:bridge-token')
    expect(await getBridgeToken()).toBeNull()
    await setBridgeToken('tok')
    expect(await browser.storage.local.get(BRIDGE_TOKEN_KEY)).toEqual({ [BRIDGE_TOKEN_KEY]: 'tok' })
    expect(await getBridgeToken()).toBe('tok')
    await setBridgeToken(null)
    expect(await getBridgeToken()).toBeNull()
  })
})
