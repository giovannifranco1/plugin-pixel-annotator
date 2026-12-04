import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { setLocale } from '@/lib/i18n'
import { createController as create, type ControllerDeps } from '@/entrypoints/annotator.content/controller'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { annotation, draft } from './fixtures/annotations'
import { strToU8, zipSync } from 'fflate'
import { buildManifest } from '@/lib/manifest'
import type { PageError } from '@/lib/types'
import type { BridgeReqResponse, PxaMessage } from '@/lib/messages'
import type { MessageListener } from '@/entrypoints/annotator.content/bridge-link'
import { createProfileStorage } from '@/lib/profile-storage'
import { createStore } from '@/lib/store'

let ui: UiHost
const created: Array<ReturnType<typeof create>> = []
// Cada controller instala listeners em window: desativar no teardown para não vazar entre testes.
const createController = (deps: ControllerDeps) => { const c = create(deps); created.push(c); return c }
const capture = vi.fn(async (_el: Element, note: string) => draft({ note, selector: '#alvo', pathname: location.pathname }))

beforeEach(() => {
  history.replaceState(null, '', '/')
  document.body.innerHTML = '<button id="alvo">Salvar</button><p id="outro">x</p>'
  ui = createHost()
  capture.mockClear()
})
afterEach(() => {
  for (const c of created.splice(0)) if (c.isActive()) c.toggle()
  ui.host.remove()
  document.adoptedStyleSheets = []
})

const panel = () => ui.root.querySelector<HTMLElement>('.pxa-panel')!
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
const typeNote = async (text: string, key = 'Enter') => {
  const ta = ui.root.querySelector('textarea')!
  ta.value = text
  ta.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await vi.waitFor(() => expect(capture.mock.calls.length + (key === 'Escape' ? 1 : 0)).toBeGreaterThan(0))
}

/** Ponte falsa já conectada: responde o status e guarda o listener (para `pxa:bridge-status-changed`). */
function connectedBridge(status: import('@/lib/messages').BridgeStatus = { state: 'connected' }) {
  return {
    send: async (m: PxaMessage) => (m.type === 'pxa:bridge-status' ? status : undefined),
    listen: () => () => {},
  }
}

describe('controller', () => {
  test('ANOT-01 toggle ativa: painel visível e interceptor instalado', () => {
    const c = createController({ ui, capture })
    c.toggle()
    expect(c.isActive()).toBe(true)
    expect(panel().style.display).toBe('flex')
    const page = vi.fn()
    document.getElementById('alvo')!.addEventListener('click', page)
    click(document.getElementById('alvo')!)
    expect(page).not.toHaveBeenCalled()
    expect(ui.root.querySelector('.pxa-editor')).not.toBeNull()
  })

  test('VIVA-02 destroy (script órfão): desliga o modo, solta os cliques da página e tira a UI', () => {
    const c = createController({ ui, capture })
    c.toggle()
    c.destroy()
    expect(c.isActive()).toBe(false)
    expect(ui.host.isConnected).toBe(false)
    const page = vi.fn()
    document.getElementById('alvo')!.addEventListener('click', page)
    click(document.getElementById('alvo')!)
    expect(page).toHaveBeenCalledTimes(1)
  })

  test('ANOT-02 toggle desativa: painel e marcadores ocultos, store mantém anotações; reativar mostra de novo', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    await typeNote('cor errada')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    c.toggle()
    expect(c.isActive()).toBe(false)
    expect(panel().style.display).toBe('none')
    expect(ui.root.querySelector<HTMLElement>('.pxa-marker')?.style.display ?? 'none').toBe('none')
    const page = vi.fn()
    document.getElementById('alvo')!.addEventListener('click', page)
    click(document.getElementById('alvo')!)
    expect(page).toHaveBeenCalled() // interceptor removido
    expect(c.store.list()).toHaveLength(1)
    c.toggle()
    expect(panel().style.display).toBe('flex')
    expect(ui.root.querySelectorAll('.pxa-item')).toHaveLength(1)
  })

  test('ANOT-04 em largura mobile o painel abre recolhido para não cobrir a página', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    const c = createController({ ui, capture })
    c.toggle()
    expect(panel().classList.contains('pxa-collapsed')).toBe(true)
    c.toggle()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
    c.toggle()
    expect(panel().classList.contains('pxa-collapsed')).toBe(false)
  })

  test('ANOT-02 toggle durante editing fecha o editor sem criar anotação', () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    expect(c.state()).toBe('editing')
    c.toggle()
    expect(ui.root.querySelector('.pxa-editor')).toBeNull()
    expect(c.store.list()).toHaveLength(0)
    expect(capture).not.toHaveBeenCalled()
  })

  test('ANOT-05 pick → save cria anotação #1 e volta para active', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    await typeNote('padding maior')
    await vi.waitFor(() => expect(c.state()).toBe('active'))
    expect(capture).toHaveBeenCalledWith(document.getElementById('alvo'), 'padding maior', { shot: true, css: true, errors: true, errorWindowMs: 60_000 })
    expect(c.store.list().map((a) => [a.number, a.note])).toEqual([[1, 'padding maior']])
  })

  test('ANOT-06 pick → cancel não cria anotação', () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    const ta = ui.root.querySelector('textarea')!
    ta.value = 'algo'
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(c.state()).toBe('active')
    expect(c.store.list()).toHaveLength(0)
  })

  test('PAIN-02 onFocus de anotação não encontrada (mesma rota) mostra "elemento não encontrado nesta tela"', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    await typeNote('x')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    document.getElementById('alvo')!.remove()
    ui.root.querySelector<HTMLButtonElement>('.pxa-item-main')!.click()
    expect(ui.root.querySelector('.pxa-toast')!.textContent).toBe('elemento não encontrado nesta tela')
  })

  test('PAIN-02 anotação de outra rota: clicar guarda o foco pendente e pede ao background para abrir a URL', () => {
    const c = createController({ ui, capture })
    c.toggle()
    const a = c.store.add(draft()) // draft(): pathname '/dashboard' e url .../dashboard?tab=2 — outra rota
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(undefined as never)
    ui.root.querySelector<HTMLButtonElement>('.pxa-item-main')!.click()
    expect(sessionStorage.getItem('pxa:pending-focus')).toBe(a.id)
    expect(send).toHaveBeenCalledWith({ type: 'pxa:navigate', url: a.url })
    expect(ui.root.querySelector('.pxa-toast')!.textContent).toBe('Abrindo a página da anotação…')
    send.mockRestore()
    sessionStorage.clear()
  })

  test('PAIN-02 reativar com foco pendente destaca a anotação e limpa a marca', () => {
    const c = createController({ ui, capture })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }))
    sessionStorage.setItem('pxa:pending-focus', a.id)
    c.toggle() // activate → refoca o pendente; #alvo já existe na página
    expect(c.store.refOf(a.id)?.deref()).toBe(document.getElementById('alvo'))
    expect(sessionStorage.getItem('pxa:pending-focus')).toBeNull()
  })

  test('PAIN-02 foco pendente espera o elemento hidratar e então o destaca', () => {
    vi.useFakeTimers()
    const c = createController({ ui, capture })
    const a = c.store.add(draft({ selector: '#tardio', pathname: location.pathname }))
    sessionStorage.setItem('pxa:pending-focus', a.id)
    c.toggle()
    expect(c.store.refOf(a.id)).toBeUndefined() // ainda não está no DOM
    const late = Object.assign(document.createElement('div'), { id: 'tardio' })
    document.body.append(late)
    vi.advanceTimersByTime(200) // passa do intervalo de nova tentativa (150ms)
    expect(c.store.refOf(a.id)?.deref()).toBe(late)
    vi.useRealTimers()
  })

  test('PAIN-03 editar pelo painel atualiza a nota sem recapturar', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    click(document.getElementById('alvo')!)
    await typeNote('velha')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    itemAction(1, 'Editar')
    const ta = ui.root.querySelector('textarea')!
    expect(ta.value).toBe('velha')
    ta.value = 'nova'
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(c.store.list()[0]!.note).toBe('nova')
    expect(capture).toHaveBeenCalledTimes(1)
  })

  const err: PageError = { kind: 'console', message: 'boom', at: '2026-11-14T12:00:00.000Z', count: 1 }
  /** Abre o ⋮ da anotação n e clica no item do menu. */
  const itemAction = (n: number, label: string) => {
    ui.root.querySelector<HTMLButtonElement>(`button[aria-label="Ações da anotação ${n}"]`)!.click()
    Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).find((b) => b.textContent === label)!.click()
  }
  const findButton = (label: string) => Array.from(ui.root.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent === label || b.getAttribute('aria-label') === label)
  /** Botão pelo texto; itens do menu de ações (Apresentar…) abrem o menu antes. */
  const button = (label: string) => {
    const found = findButton(label)
    if (found) return found
    findButton('Ações')!.click()
    return findButton(label)!
  }

  test('ERRO-03 erros do probe pedidos no clique entram na anotação salva', async () => {
    const errors = vi.fn(async () => [err])
    const c = createController({ ui, capture, errors })
    c.toggle()
    click(document.getElementById('alvo')!)
    expect(errors).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-errors')).not.toBeNull())
    await typeNote('com erro')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    expect(c.store.list()[0]!.errors).toEqual([err])
  })

  const withCapture = (capt: Partial<import('@/lib/profile').Profile['capture']>) => {
    let stored: Record<string, unknown> = {}
    const area = { get: async () => stored, set: async (i: Record<string, unknown>) => { stored = { ...stored, ...i } } }
    return createProfileStorage(area).update((p) => ({ ...p, capture: { ...p.capture, ...capt } }))
      .then(() => createProfileStorage(area))
  }

  test('CAPT-01 com CSS desligado sai sem CSS; com erros desligado o editor não mostra erros', async () => {
    const errors = vi.fn(async () => [err])
    const c = createController({ ui, capture, errors, profile: await withCapture({ css: false, errors: false, shot: false }) })
    c.toggle()
    await new Promise((r) => setTimeout(r, 10))
    click(document.getElementById('alvo')!)
    expect(errors).not.toHaveBeenCalled()
    expect(ui.root.querySelector('.pxa-errors')).toBeNull()
    await typeNote('sem extras')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    expect(c.store.list()[0]!).not.toHaveProperty('errors')
    expect(capture).toHaveBeenCalledWith(expect.anything(), 'sem extras', { shot: false, css: false, errors: false, errorWindowMs: 60_000 })
  })

  test('VARV-01 o editor de nota não tem o seletor Variantes; a anotação nova não grava variantCount; editar mantém o legado', async () => {
    let stored: Record<string, unknown> = {}
    const area = { get: async () => stored, set: async (i: Record<string, unknown>) => { stored = { ...stored, ...i } } }
    await createProfileStorage(area).update((p) => ({ ...p, claude: { ...p.claude, variants: 2 } }))
    const c = createController({ ui, capture, errors: async () => [], profile: createProfileStorage(area), bridge: connectedBridge() })
    c.toggle()
    await new Promise((r) => setTimeout(r, 10))
    click(document.getElementById('alvo')!)
    expect(ui.root.querySelector('.pxa-editor [aria-label="Variantes"]')).toBeNull()
    await typeNote('duas opções')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    expect(c.store.list()[0]!).not.toHaveProperty('variantCount') // a quantidade vem só das Configurações

    const legacy = c.store.add(draft({ variantCount: 3 }))
    ui.root.querySelector<HTMLButtonElement>('button[aria-label="Ações da anotação 2"]')!.click()
    Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).find((b) => b.textContent === 'Editar')!.click()
    expect(ui.root.querySelector('.pxa-editor [aria-label="Variantes"]')).toBeNull()
    ui.root.querySelector('textarea')!.value = 'nota nova'
    ui.root.querySelector<HTMLButtonElement>('.pxa-editor button[type="submit"]')!.click()
    expect(c.store.get(legacy.id)!.note).toBe('nota nova')
    expect(c.store.get(legacy.id)!.variantCount).toBe(3) // campo legado de pxa.json/IndexedDB fica
  })

  test('CAPT-02 janela de erros de 5 min é usada no pedido ao probe', async () => {
    const errors = vi.fn(async (_ms: number) => [err])
    const c = createController({ ui, capture, errors, profile: await withCapture({ errorWindowMs: 300_000 }) })
    c.toggle()
    await new Promise((r) => setTimeout(r, 10))
    click(document.getElementById('alvo')!)
    expect(errors).toHaveBeenCalledWith(300_000)
  })

  test('ERRO-03/ERRO-06 sem erros (ou probe ausente) a anotação sai sem o campo errors', async () => {
    const c = createController({ ui, capture, errors: async () => [] })
    c.toggle()
    click(document.getElementById('alvo')!)
    await typeNote('limpa')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    expect(c.store.list()[0]!).not.toHaveProperty('errors')
  })

  test('ERRO-04 editar a nota permite remover os erros já anexados', () => {
    const c = createController({ ui, capture })
    c.store.add(draft({ errors: [err] }))
    c.toggle()
    itemAction(1, 'Editar')
    ui.root.querySelector<HTMLButtonElement>('.pxa-errors button')!.click()
    const ta = ui.root.querySelector('textarea')!
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(c.store.list()[0]!.errors).toBeUndefined()
  })

  test('APRE-01 apresentar entra no modo, tira o Painel da frente e desliga o clique de anotar', () => {
    const c = createController({ ui, capture })
    c.store.add(draft({ selector: '#alvo', pathname: '/' }))
    c.toggle()
    button('Apresentar').click()
    expect(c.state()).toBe('presenting')
    expect(ui.layer.classList.contains('pxa-presenting')).toBe(true)
    click(document.getElementById('outro')!)
    expect(ui.root.querySelector('.pxa-editor')).toBeNull()
  })

  test('APRE-06 sair da apresentação volta para active com o Painel como estava', () => {
    const c = createController({ ui, capture })
    c.store.add(draft({ selector: '#alvo', pathname: '/' }))
    c.toggle()
    button('Recolher painel').click()
    button('Apresentar').click()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(c.state()).toBe('active')
    expect(ui.layer.classList.contains('pxa-presenting')).toBe(false)
    expect(panel().classList.contains('pxa-collapsed')).toBe(true)
  })

  test('APRE-06 desligar o modo pelo ícone durante a apresentação fecha tudo', () => {
    const c = createController({ ui, capture })
    c.store.add(draft({ selector: '#alvo', pathname: '/' }))
    c.toggle()
    button('Apresentar').click()
    c.toggle()
    expect(c.state()).toBe('inactive')
    expect(ui.root.querySelector('.pxa-present')).toBeNull()
  })

  test('DESE-01 Desenhar abre o editor; cancelar volta para active', async () => {
    const c = createController({ ui, capture })
    c.store.add(draft())
    c.toggle()
    itemAction(1, 'Desenhar no print')
    expect(c.state()).toBe('editing')
    expect(ui.root.querySelector('.pxa-draw')).not.toBeNull()
    button('Cancelar').click()
    expect(c.state()).toBe('active')
  })

  async function importFile(manifestOrigin: string) {
    const m = buildManifest([{ ...draft({ selector: '#alvo', pathname: '/' }), id: 'imp-1', number: 5, createdAt: '', updatedAt: '' }], { origin: manifestOrigin, exportedAt: new Date() })
    return new File([zipSync({ 'pxa.json': strToU8(JSON.stringify(m)) }) as BlobPart], 'pxa.zip')
  }

  test('IMPO-03/IMPO-04 importar de outra origem avisa e importa mesmo assim', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    const input = ui.root.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, 'files', { configurable: true, value: [await importFile('https://staging.app.com')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    expect(c.store.list()[0]!.importedFrom).toEqual({ origin: 'https://staging.app.com', number: 5 })
    expect(ui.root.querySelector('.pxa-toast')!.textContent).toBe('1 anotação importada · anotações de staging.app.com')
    expect(c.store.isDirty()).toBe(true)
  })

  test('IMPO-06 importar de novo não duplica e avisa', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    const input = ui.root.querySelector<HTMLInputElement>('input[type="file"]')!
    for (let i = 0; i < 2; i++) {
      Object.defineProperty(input, 'files', { configurable: true, value: [await importFile(location.origin)] })
      input.dispatchEvent(new Event('change'))
      await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    }
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-toast')!.textContent).toBe('Nada novo: essas anotações já estão aqui.'))
  })

  test('IMPO-02 zip inválido mostra o motivo e não importa', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    const input = ui.root.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([zipSync({ 'feedback.md': strToU8('x') }) as BlobPart], 'velho.zip')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-toast')?.textContent).toContain('não tem pxa.json'))
    expect(c.store.list()).toHaveLength(0)
  })

  test('IMPO-05 importada sem elemento na página mostra "elemento não encontrado" no Painel', async () => {
    const c = createController({ ui, capture })
    c.toggle()
    c.store.importAnnotations([{ ...draft({ selector: '#nao-existe', pathname: '/' }), id: 'x', number: 1, createdAt: '', updatedAt: '' }], 'https://a.com')
    c.store.importAnnotations([{ ...draft({ selector: '#alvo', pathname: '/' }), id: 'y', number: 2, createdAt: '', updatedAt: '' }], 'https://a.com')
    expect(ui.root.querySelectorAll('.pxa-missing')).toHaveLength(1)
    expect(ui.root.querySelector('li[data-id="x"] .pxa-missing')).not.toBeNull()
  })

  test('LER-03/LER-04 ativar liga a aba na ponte (bridge-state); clique na página atualiza usedAt; desligar manda bridge-gone', async () => {
    vi.useFakeTimers()
    try {
      const sent: PxaMessage[] = []
      let t = 1000
      const listen = vi.fn(() => () => {})
      const c = createController({ ui, capture, bridge: { send: async (m) => void sent.push(m), listen, now: () => t } })
      c.toggle()
      expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-state', 'pxa:bridge-status']) // VARV-01: pede o status da Ponte
      expect(listen).toHaveBeenCalledTimes(1)
      // O interceptor para o pointerdown na captura em window: o listener da ponte vem antes dele.
      t = 7000
      document.getElementById('alvo')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))
      vi.advanceTimersByTime(150)
      const last = sent.at(-1) as Extract<PxaMessage, { type: 'pxa:bridge-state' }>
      expect(last.state.usedAt).toBe(7000)
      c.toggle()
      expect(sent.at(-1)).toEqual({ type: 'pxa:bridge-gone' })
    } finally {
      vi.useRealTimers()
    }
  })

  test('RESO-03 Reabrir no ⋮ reabre no store e avisa a ponte (bridge-reopen)', () => {
    const sent: PxaMessage[] = []
    const c = createController({ ui, capture, bridge: { send: async (m) => void sent.push(m), listen: () => () => {} } })
    c.toggle()
    const a = c.store.add(draft())
    c.store.resolve(a.id, 'feito')
    ui.root.querySelector<HTMLButtonElement>('button[aria-label="Ações da anotação 1"]')!.click()
    Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).find((b) => b.textContent === 'Reabrir')!.click()
    expect(c.store.get(a.id)!.resolution).toBeUndefined()
    expect(sent).toContainEqual({ type: 'pxa:bridge-reopen', id: a.id })
  })

  test('JANE-01 item Configurações no menu de ações abre a janela, sem pedir aba (CONF-01 vira reserva)', async () => {
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockRejectedValue(new Error('sem background'))
    try {
      const c = createController({ ui, capture, bridge: { send: async () => {}, listen: () => () => {} } })
      c.toggle()
      ui.root.querySelector<HTMLButtonElement>('header button[aria-label="Ações"]')!.click()
      Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).find((b) => b.textContent === 'Configurações')!.click()
      expect(ui.root.querySelector<HTMLElement>('.pxa-settings')!.style.display).not.toBe('none')
      expect(send).not.toHaveBeenCalledWith({ type: 'pxa:open-options' })
      await Promise.resolve()
    } finally {
      send.mockRestore()
    }
  })
})


describe('controller: Prévia e variantes', () => {
  /** Controller ativo com a ponte falsa: `request` simula um pedido do background. */
  function bridged() {
    let listener: MessageListener | null = null
    const sent: PxaMessage[] = []
    const c = createController({
      ui,
      capture,
      bridge: {
        send: async (m) => void sent.push(m),
        listen: (l) => {
          listener = l
          return () => { if (listener === l) listener = null }
        },
      },
    })
    c.toggle()
    const request = (op: string, args: unknown) =>
      new Promise<BridgeReqResponse>((resolve) => {
        listener!({ type: 'pxa:bridge-req', op, args } as PxaMessage, {}, (r) => resolve(r as BridgeReqResponse))
      })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    return { c, sent, request, a }
  }
  const pickerButton = (text: string) =>
    [...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variants button')].find((b) => b.textContent === text)!
  const pickerOpen = () => ui.root.querySelector<HTMLElement>('.pxa-variants')?.style.display === 'flex'
  const VARIANTS = [
    { label: 'Vermelho', why: 'contraste', css: '#alvo { color: red }' },
    { label: 'Azul', why: 'marca', css: '#alvo { color: blue }' },
    { label: 'Verde', why: 'sucesso', css: '#alvo { color: green }' },
  ]
  const ourCss = () => document.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join(' ')

  test('HIST-01 propose_variants: Escolher responde escolhida e grava a Rodada com o pedido do dev; a ponte recebe', async () => {
    const { c, sent, request, a } = bridged()
    c.store.update(a.id, { variantCount: 3 }) // GERA-01: ligado; a quantidade vem das Variantes padrão (4)
    const updatedAt = c.store.get(a.id)!.updatedAt
    const answer = request('variants', { id: a.id, variants: VARIANTS })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variant-card')[1]!.click()
    pickerButton('Escolher').click()
    pickerButton('Confirmar').click() // SAIR-01
    expect(await answer).toEqual({ ok: true, data: { kind: 'escolhida', index: 1 } })
    const states = () => sent.filter((m): m is Extract<PxaMessage, { type: 'pxa:bridge-state' }> => m.type === 'pxa:bridge-state')
    const statesBefore = states().length
    const rounds = c.store.get(a.id)!.variantRounds!
    expect(rounds).toHaveLength(1)
    expect(rounds[0]).toMatchObject({ requested: 4, variants: VARIANTS, outcome: { kind: 'escolhida', index: 1 } })
    expect(rounds[0]!.outcome).not.toHaveProperty('label')
    expect(rounds[0]!.outcome).not.toHaveProperty('css')
    expect(c.store.get(a.id)!.updatedAt).toBe(updatedAt) // ação do Claude não é edição do dev
    expect(ourCss()).toContain('blue') // a escolhida fica como Prévia
    // A Rodada muda o store: a aba reenvia o estado, com a quantidade pedida; as Rodadas só vão no markdown do `get`.
    await vi.waitFor(() => expect(states().length).toBeGreaterThan(statesBefore))
    const last = states().at(-1)!.state.annotations[0]!
    expect(last.variantCount).toBe(4)
    expect(last).not.toHaveProperty('variantRounds')
  })

  test('HIST-01/GERA-01 sem "Gerar variantes", a Rodada grava requested 1 (o Claude propôs mesmo assim)', async () => {
    const { c, request, a } = bridged()
    const answer = request('variants', { id: a.id, variants: VARIANTS.slice(0, 2) })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('Original').click()
    pickerButton('Escolher').click() // VARI-04: Original + Escolher = ficou com o original
    pickerButton('Confirmar').click() // SAIR-01
    expect(await answer).toEqual({ ok: true, data: { kind: 'nenhuma' } })
    expect(c.store.get(a.id)!.variantRounds![0]).toMatchObject({ requested: 1, outcome: { kind: 'nenhuma' } })
    expect(ourCss()).toBe('')
  })

  test('VARI-06 desligar o PxA com o Seletor aberto responde dispensado, grava a Rodada e tira o CSS', async () => {
    const { c, request, a } = bridged()
    const answer = request('variants', { id: a.id, variants: VARIANTS })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    expect(ourCss()).toContain('red')
    c.toggle()
    expect(await answer).toEqual({ ok: true, data: { kind: 'dispensado' } })
    expect(pickerOpen()).toBe(false)
    expect(ourCss()).toBe('')
    expect(c.store.get(a.id)!.variantRounds![0]!.outcome).toEqual({ kind: 'dispensado' })
  })

  test('PREV-04 preview_css Manter não grava nada na anotação; PREV-05 a Prévia fica até desligar o PxA', async () => {
    const { c, request, a } = bridged()
    const before = c.store.get(a.id)
    const answer = request('preview', { css: '#alvo { color: red }', message: 'mais forte', id: a.id })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('OK').click()
    expect(await answer).toEqual({ ok: true, data: 'manter' })
    expect(c.store.get(a.id)).toBe(before)
    expect(ourCss()).toContain('red')
    c.toggle()
    expect(ourCss()).toBe('')
  })

  test('PREV-06 Manter mostra o selo Prévia no item; quando o Claude resolve (a mudança entrou no código), o CSS e o selo saem', async () => {
    const { request, a, c } = bridged()
    const answer = request('preview', { css: '#alvo { color: red }', message: 'm', id: a.id })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    expect(ui.root.querySelector('.pxa-preview-badge')).toBeNull() // ainda não mantida
    pickerButton('OK').click()
    await answer
    expect(ui.root.querySelector(`li[data-id="${a.id}"] .pxa-preview-badge`)).not.toBeNull()
    c.store.resolve(a.id, 'apliquei no código')
    expect(ourCss()).toBe('')
    expect(ui.root.querySelector('.pxa-preview-badge')).toBeNull()
  })

  test('PREV-06 Prévia só de seletor sai quando o Claude resolve qualquer anotação; resolver outra não tira a Prévia de uma anotação', async () => {
    const { request, a, c } = bridged()
    const other = c.store.add(draft())
    const bySelector = request('preview', { css: '#alvo { color: red }', message: 'm', selector: '#alvo' })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('OK').click()
    await bySelector
    expect(ui.root.querySelector('.pxa-preview-bar .pxa-preview-badge')).not.toBeNull()
    c.store.resolve(other.id, 'feito')
    expect(ourCss()).toBe('')
    const byNote = request('preview', { css: '#alvo { color: blue }', message: 'm', id: a.id })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('OK').click()
    await byNote
    c.store.reopen(other.id)
    c.store.resolve(other.id, 'de novo')
    expect(ourCss()).not.toBe('') // a Prévia é da #1, que segue aberta
  })

  test('PREV-05 abrir uma nova Prévia tira o selo da Prévia mantida anterior do Painel', async () => {
    const { request, a } = bridged()
    const first = request('preview', { css: '#alvo { color: red }', message: 'm', id: a.id })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('OK').click()
    await first
    expect(ui.root.querySelector(`li[data-id="${a.id}"] .pxa-preview-badge`)).not.toBeNull()
    void request('preview', { css: '#alvo { color: blue }', message: 'outra', selector: '#alvo' })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    expect(ui.root.querySelector('.pxa-preview-badge')).toBeNull()
  })

  test('PREV-05 Escolher numa rodada deixa o selo Prévia com o rótulo e a Rodada no item', async () => {
    const { request, a } = bridged()
    const answer = request('variants', { id: a.id, variants: VARIANTS })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('Escolher').click()
    pickerButton('Confirmar').click() // SAIR-01
    await answer
    const item = ui.root.querySelector(`li[data-id="${a.id}"]`)!
    expect(item.querySelector('.pxa-preview-badge')).not.toBeNull()
    expect(item.querySelector('.pxa-item-variants-line')!.textContent).toBe('Variantes: 1 rodada · última: escolhida A "Vermelho"')
  })

  test('PREV-05 o laço por frame recoloca a Prévia se a página reatribuir adoptedStyleSheets', async () => {
    const { request } = bridged()
    const answer = request('preview', { css: '#alvo { color: red }', message: 'm', selector: '#alvo' })
    await vi.waitFor(() => expect(pickerOpen()).toBe(true))
    pickerButton('OK').click()
    await answer
    document.adoptedStyleSheets = []
    await vi.waitFor(() => expect(ourCss()).toContain('red'))
  })
})


describe('controller: Mandar pro Claude, scanner e conexão (feature mcp-enviar-claude)', () => {
  type Reply = (m: PxaMessage) => unknown
  let writeText: ReturnType<typeof vi.fn>
  beforeEach(() => {
    writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  })

  async function profileWith(patch: Partial<import('@/lib/profile').Profile>) {
    let stored: Record<string, unknown> = {}
    const listeners = new Set<(ch: Record<string, { newValue?: unknown }>) => void>()
    const area = {
      get: async () => stored,
      set: async (i: Record<string, unknown>) => {
        stored = { ...stored, ...i }
        for (const l of listeners) l(Object.fromEntries(Object.entries(i).map(([k, v]) => [k, { newValue: v }])))
      },
      onChanged: { addListener: (l: never) => void listeners.add(l), removeListener: (l: never) => void listeners.delete(l) },
    }
    await createProfileStorage(area).update((p) => ({ ...p, ...patch }))
    return createProfileStorage(area)
  }

  /** Controller ativo com a ponte falsa: `status` responde ao pedido de status; `reply` às outras mensagens. */
  async function wired(opts: { status?: import('@/lib/messages').BridgeStatus; reply?: Reply; profile?: Partial<import('@/lib/profile').Profile> } = {}) {
    let storage!: Awaited<ReturnType<typeof profileWith>>
    let listener: MessageListener | null = null
    const sent: PxaMessage[] = []
    const c = createController({
      ui,
      capture,
      errors: async () => [],
      profile: (storage = await profileWith({ claude: { highlight: true, resolve: true, preview: true, variants: 1 }, workMode: 'claude', ...opts.profile })),
      bridge: {
        send: async (m) => {
          sent.push(m)
          return m.type === 'pxa:bridge-status' ? (opts.status ?? { state: 'unpaired' }) : opts.reply?.(m)
        },
        listen: (l) => {
          listener = l
          return () => { if (listener === l) listener = null }
        },
      },
    })
    c.toggle()
    await new Promise((r) => setTimeout(r, 10)) // Perfil e status chegam
    const status = (s: import('@/lib/messages').BridgeStatus) => listener!({ type: 'pxa:bridge-status-changed', status: s }, {}, () => {})
    const request = (op: string, args: unknown) =>
      new Promise<BridgeReqResponse>((resolve) => {
        listener!({ type: 'pxa:bridge-req', op, args } as PxaMessage, {}, (r) => resolve(r as BridgeReqResponse))
      })
    return { c, sent, status, request, storage }
  }
  const toast = () => ui.root.querySelector<HTMLElement>('.pxa-toast')
  const sendBtn = (n: number) => ui.root.querySelector<HTMLButtonElement>(`button[aria-label="Mandar a anotação ${n} pro Claude"]`)!
  const working = (id: string) => ui.root.querySelector(`li[data-id="${id}"] .pxa-item-working`)

  test('ENVI-03 o aviso de enviado oferece Copiar pedido (reserva quando o canal não chega); copia em PT-BR', async () => {
    const { c } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    c.store.add(draft())
    sendBtn(1).click()
    await vi.waitFor(() => expect(toast()?.textContent).toContain('Enviado ao Claude'))
    expect(writeText).not.toHaveBeenCalled()
    toast()!.querySelector('button')!.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`Pega no PxA a anotação #1 de ${location.origin} e resolve.`))
    expect(toast()!.textContent).toBe('Pedido copiado — cole no Claude Code')
  })

  test('AJUS-01/02/08 clicar no marcador verde da Resolvida abre o editor vazio; salvar reabre com o ajuste e avisa a ponte, sem mandar: a seta manda', async () => {
    const { c, sent } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    c.store.resolve(a.id, 'centralizei')
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-marker--done')).not.toBeNull())
    ui.root.querySelector<HTMLElement>('.pxa-marker--done')!.click()
    const ta = ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!
    expect(ta.value).toBe('')
    expect(ta.placeholder).toBe('#1: o que ainda não ficou bom?')
    expect(ui.root.querySelector('.pxa-note-gen')).not.toBeNull() // Claude MCP: dá para pedir variantes no ajuste
    ta.value = 'ficou estreito'
    ui.root.querySelector<HTMLButtonElement>('.pxa-editor button[type="submit"]')!.click()
    const b = c.store.get(a.id)!
    expect(b.resolution).toBeUndefined()
    expect(b.followUps).toEqual([{ note: 'ficou estreito', at: expect.any(String), after: 'centralizei' }])
    expect(b.note).toBe(draft().note) // a nota original fica
    expect(sent.some((m) => m.type === 'pxa:bridge-reopen' && m.id === a.id)).toBe(true)
    expect(ui.root.querySelector(`li[data-id="${a.id}"] .pxa-item-followup`)!.textContent).toBe('Ajuste: ficou estreito')
    await new Promise((r) => setTimeout(r, 50))
    expect(sent.some((m) => m.type === 'pxa:bridge-send')).toBe(false) // AJUS-08: não vai sozinho
    sendBtn(1).click()
    await vi.waitFor(() => expect(sent.some((m) => m.type === 'pxa:bridge-send')).toBe(true))
    await vi.waitFor(() => expect(c.store.get(a.id)!.followUps![0]!.sentAt).toEqual(expect.any(String)))
  })

  test('AJUS-06 Editar numa anotação com ajuste edita o último ajuste, não a nota original', async () => {
    const { c } = await wired({ status: { state: 'connected' } })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    c.store.followUp(a.id, 'primeiro')
    c.store.followUp(a.id, 'ficou estreito')
    const actions = ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-menu`)!
    actions.click()
    Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).find((b) => b.textContent === 'Editar')!.click()
    const ta = ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!
    expect(ta.value).toBe('ficou estreito')
    ta.value = 'ficou estreito, aumenta 20px'
    ui.root.querySelector<HTMLButtonElement>('.pxa-editor button[type="submit"]')!.click()
    const b = c.store.get(a.id)!
    expect(b.note).toBe(draft().note)
    expect(b.followUps!.map((f) => f.note)).toEqual(['primeiro', 'ficou estreito, aumenta 20px'])
  })

  test('AJUS-07 o que foi pro Claude trava: o ⋮ perde o Editar; envio que falhou continua editável', async () => {
    let ok = false
    const { c, sent } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? (ok ? { ok: true } : { ok: false, error: 'not-connected' }) : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    const menu = () => {
      ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-menu`)!.click()
      const labels = Array.from(ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')).map((b) => b.textContent)
      ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-menu`)!.click()
      return labels
    }
    sendBtn(1).click()
    await vi.waitFor(() => expect(sent.some((m) => m.type === 'pxa:bridge-send')).toBe(true))
    await vi.waitFor(() => expect(sendBtn(1).disabled).toBe(false)) // falhou: a seta volta
    expect(c.store.get(a.id)!.sentAt).toBeUndefined()
    expect(menu()).toContain('Editar')
    ok = true
    sendBtn(1).click()
    await vi.waitFor(() => expect(c.store.get(a.id)!.sentAt).toEqual(expect.any(String)))
    expect(menu()).not.toContain('Editar')
    expect(menu()).not.toContain('Adicionar ajuste')
  })

  test('AJUS-09 balão: com o ajuste ainda não mandado edita o último; depois de mandar põe outro por cima', async () => {
    const { c, sent } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    sendBtn(1).click()
    await vi.waitFor(() => expect(c.store.get(a.id)!.sentAt).toEqual(expect.any(String)))
    const redo = () => ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-redo`)!
    const save = (text: string) => {
      const ta = ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!
      ta.value = text
      ui.root.querySelector<HTMLButtonElement>('.pxa-editor button[type="submit"]')!.click()
    }
    redo().click()
    expect(ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!.value).toBe('')
    save('mais largo')
    redo().click() // ainda não foi: edita
    expect(ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!.value).toBe('mais largo')
    save('mais largo, 20px')
    expect(c.store.get(a.id)!.followUps!.map((f) => f.note)).toEqual(['mais largo, 20px'])
    expect(sent.filter((m) => m.type === 'pxa:bridge-send')).toHaveLength(1) // nada foi sozinho
    c.store.markSent([a.id]) // (o Claude parou; a seta mandaria do mesmo jeito)
    redo().click() // já foi: nota nova por cima
    expect(ui.root.querySelector<HTMLTextAreaElement>('.pxa-editor textarea')!.value).toBe('')
    save('e a cor')
    expect(c.store.get(a.id)!.followUps!.map((f) => f.note)).toEqual(['mais largo, 20px', 'e a cor'])
    expect(sent.some((m) => m.type === 'pxa:bridge-reopen')).toBe(false) // não estava resolvida
  })

  test('ENVI-06 mandar vira loading desabilitado; resolver troca pelo check rosa + ajuste; falha ou parado devolvem a seta', async () => {
    let ok = true
    const { c, request } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? (ok ? { ok: true } : { ok: false, error: 'not-connected' }) : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    const item = () => ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-send`)!
    sendBtn(1).click()
    expect(item().disabled).toBe(true) // já no clique
    expect(item().querySelector('.pxa-dots')).not.toBeNull()
    await request('status', { id: a.id, state: 'parado' })
    expect(item().disabled).toBe(false)

    ok = false
    sendBtn(1).click()
    await vi.waitFor(() => expect(item().disabled).toBe(false)) // não chegou: volta

    ok = true
    sendBtn(1).click()
    await request('resolve', { id: a.id, summary: 'feito' })
    expect(ui.root.querySelector(`li[data-id="${a.id}"] .pxa-item-done`)).not.toBeNull()
    expect(ui.root.querySelector('button[aria-label="Pedir um ajuste na anotação 1"]')).not.toBeNull()
  })

  test('ENVI-08 a janela das variantes abrindo não devolve a seta; depois de Escolher o loading fica (o Claude vai aplicar), mesmo se não estava', async () => {
    const { c, request } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    c.store.update(a.id, { variantCount: 4 })
    const busy = () => ui.root.querySelector<HTMLButtonElement>(`li[data-id="${a.id}"] .pxa-item-send`)!.disabled
    const btn = (t: string) => [...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variants button')].find((b) => b.textContent === t)!
    const open = () => ui.root.querySelector<HTMLElement>('.pxa-variants')?.style.display === 'flex'
    const choose = async (answer: Promise<unknown>) => {
      await vi.waitFor(() => expect(open()).toBe(true))
      expect(busy()).toBe(true) // a janela abriu: o Claude espera a escolha, não largou
      ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variant-card')[1]!.click()
      btn('Escolher').click()
      btn('Confirmar').click()
      await answer
      expect(busy()).toBe(true) // escolheu: o Claude vai levar pro código
    }
    const V = [{ label: 'A', why: 'a', css: '#alvo { color: red }' }, { label: 'B', why: 'b', css: '#alvo { color: blue }' }]
    sendBtn(1).click()
    await choose(request('variants', { id: a.id, variants: V }))
    await request('status', { id: a.id, state: 'parado' }) // o Claude larga de verdade: a seta volta
    expect(busy()).toBe(false)
    await request('get', { id: a.id }) // o Claude pegou sem o dev mandar: ler já liga o loading
    expect(busy()).toBe(true)
    await choose(request('variants', { id: a.id, variants: V }))
  })

  test('ENVI-03 Mandar abertas sem Ponte: o aviso copia as não Resolvidas no plural', async () => {
    const { c } = await wired({ reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: false, error: 'not-connected' } : undefined) })
    c.store.add(draft())
    const b = c.store.add(draft())
    c.store.add(draft())
    c.store.resolve(b.id, 'feito')
    ui.root.querySelector<HTMLButtonElement>('.pxa-panel footer .pxa-send-open')!.click()
    await vi.waitFor(() => expect(toast()?.textContent).toContain('A Ponte não está conectada'))
    toast()!.querySelector('button')!.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`Pega no PxA as anotações abertas de ${location.origin} (#1, #3) e resolve uma por uma.`))
  })

  test('GERA-05 anotação comum: Mandar pro Claude, get_annotation e set_status não ligam o scanner', async () => {
    const { c, request } = await wired({ status: { state: 'connected' }, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    sendBtn(1).click()
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-toast')?.textContent).toContain('Enviado ao Claude'))
    expect(working(a.id)).toBeNull()
    await request('get', { id: a.id })
    expect(working(a.id)).toBeNull()
    await request('status', { id: a.id, state: 'aguardando', message: 'qual cor?' })
    expect(working(a.id)).toBeNull()
    expect(ui.root.querySelectorAll('.pxa-scan-badge')).toHaveLength(0)
  })

  test('ENVI-04/SCAN-01 modo Claude MCP: manda pela Ponte, mostra o toast e liga o scanner no item', async () => {
    const { c, sent } = await wired({ status: { state: 'connected' }, profile: {}, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname, variantCount: 4 }), document.getElementById('alvo')!)
    sendBtn(1).click()
    await vi.waitFor(() => expect(sent).toContainEqual({ type: 'pxa:bridge-send', ids: [a.id] }))
    await vi.waitFor(() => expect(toast()!.textContent).toBe('Enviado ao Claude. Se nada acontecer, abra a sessão com o canal do PxA ou copie o pedido.Copiar pedido'))
    expect(working(a.id)!.textContent).toContain('Claude gerando 4 variantes…')
    expect(writeText).not.toHaveBeenCalled()
  })

  test('ENVI-04 Mandar abertas com mais anotações que o teto do servidor manda em lotes de MAX_SEND_IDS', async () => {
    const { c, sent } = await wired({ status: { state: 'connected' }, profile: {}, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    c.store.importAnnotations(Array.from({ length: 101 }, (_, i) => annotation(i + 1)), location.origin) // um emit só
    ui.root.querySelector<HTMLButtonElement>('.pxa-panel footer .pxa-send-open')!.click()
    await vi.waitFor(() => expect(toast()?.textContent).toContain('Enviado ao Claude'), { timeout: 5000 }) // 101 itens: lento com a suíte em paralelo
    const batches = sent.flatMap((m) => (m.type === 'pxa:bridge-send' ? [m.ids.length] : []))
    expect(batches).toEqual([100, 1])
  })

  test('ENVI-04 modo Claude MCP sem Ponte conectada: avisa e oferece copiar o pedido', async () => {
    const { c } = await wired({ profile: {}, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: false, error: 'not-connected' } : undefined) })
    const a = c.store.add(draft())
    sendBtn(1).click()
    await vi.waitFor(() => expect(toast()?.textContent).toContain('A Ponte não está conectada'))
    expect(working(a.id)).toBeNull()
    toast()!.querySelector('button')!.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`Pega no PxA a anotação #1 de ${location.origin} e resolve.`))
  })

  test('ENVI-06 modo Claude MCP com o site fora dos Sites liberados: avisa e não liga o scanner', async () => {
    const { c } = await wired({ status: { state: 'connected' }, profile: {}, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: false, error: 'site-blocked' } : undefined) })
    const a = c.store.add(draft())
    sendBtn(1).click()
    await vi.waitFor(() => expect(toast()?.textContent).toContain('Sites liberados'))
    expect(working(a.id)).toBeNull()
  })

  test('SCAN-01/SCAN-02 get_annotation liga o scanner; resolve desliga; desligar o PxA para todos', async () => {
    const { c, request } = await wired({ status: { state: 'connected' } })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname, variantCount: 4 }), document.getElementById('alvo')!)
    const b = c.store.add(draft({ selector: '#outro', pathname: location.pathname, variantCount: 4 }), document.getElementById('outro')!)
    await request('get', { id: a.id })
    await request('get', { id: b.id })
    expect(working(a.id)).not.toBeNull()
    expect(working(b.id)).not.toBeNull()
    await request('resolve', { id: a.id, summary: 'feito' })
    expect(working(a.id)).toBeNull()
    expect(working(b.id)).not.toBeNull()
    c.toggle()
    c.toggle()
    expect(working(b.id)).toBeNull()
  })

  test('SCAN-04 set_status: aguardando troca o scanner por "Claude perguntou: …", parado apaga, trabalhando liga', async () => {
    const { c, request } = await wired({ status: { state: 'connected' } })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname, variantCount: 4 }), document.getElementById('alvo')!)
    await request('get', { id: a.id })
    expect(await request('status', { id: a.id, state: 'aguardando', message: 'Qual cor?' })).toEqual({ ok: true, data: 'ok' })
    expect(working(a.id)!.textContent).toContain('Claude perguntou: Qual cor?')
    expect(working(a.id)!.classList.contains('pxa-item-working--waiting')).toBe(true)
    await request('status', { id: a.id, state: 'parado' })
    expect(working(a.id)).toBeNull()
    await request('status', { id: a.id, state: 'trabalhando' })
    expect(working(a.id)!.textContent).toContain('Claude gerando 4 variantes…')
  })

  test('SCAN-06 aguardando sai quando o dev manda de novo, o Claude lê de novo ou resolve, no × e ao desligar', async () => {
    const { c, request } = await wired({ status: { state: 'connected' }, profile: {}, reply: (m) => (m.type === 'pxa:bridge-send' ? { ok: true } : undefined) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname, variantCount: 4 }), document.getElementById('alvo')!)
    const asking = () => request('status', { id: a.id, state: 'aguardando', message: 'Qual cor?' })
    const isWaiting = () => working(a.id)?.classList.contains('pxa-item-working--waiting') ?? null

    await asking()
    sendBtn(1).click() // o dev respondeu e mandou de novo
    await vi.waitFor(() => expect(isWaiting()).toBe(false))
    expect(working(a.id)!.textContent).toContain('Claude gerando 4 variantes…')

    await asking()
    await request('get', { id: a.id }) // o Claude lê de novo: volta a trabalhar
    expect(isWaiting()).toBe(false)

    await asking()
    await request('resolve', { id: a.id, summary: 'feito' }) // outra ferramenta: a regra atual desliga
    expect(working(a.id)).toBeNull()

    await asking()
    working(a.id)!.querySelector('button')!.click() // ×
    expect(working(a.id)).toBeNull()

    await asking()
    c.toggle()
    c.toggle()
    expect(working(a.id)).toBeNull()
  })

  const claudeWith = (variants: 1 | 2 | 3 | 4) => ({ claude: { highlight: true, resolve: true, preview: true, variants } })

  test('GERA-01 só as anotações com "Gerar variantes" pedem variantes (as Variantes padrão); as outras vão como anotação comum (1)', async () => {
    const { c, sent, request } = await wired({ status: { state: 'connected' }, profile: claudeWith(3) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    const on = c.store.add(draft({ selector: '#outro', pathname: location.pathname, variantCount: 2 }), document.getElementById('outro')!)
    const lastState = () => sent.filter((m): m is Extract<PxaMessage, { type: 'pxa:bridge-state' }> => m.type === 'pxa:bridge-state').at(-1)!.state
    await vi.waitFor(() => expect(lastState().annotations.map((x) => x.variantCount)).toEqual([1, 3]))

    const plain = await request('get', { id: a.id })
    expect(plain.ok && (plain.data as { markdown: string }).markdown).not.toContain('Variantes pedidas')
    const got = await request('get', { id: on.id })
    expect(got.ok && (got.data as { markdown: string }).markdown).toContain('Variantes pedidas:** 3')

    const answer = request('variants', { id: on.id, variants: [{ label: 'A', why: 'w', css: '#outro { color: red }' }, { label: 'B', why: 'w', css: '#outro { color: blue }' }] })
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-variant-asked')?.textContent).toBe('o dev pediu 3'))
    ;[...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variants button')].find((b) => b.textContent === 'Cancelar')!.click()
    ;[...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-variants button')].find((b) => b.textContent === 'Confirmar')!.click() // SAIR-01
    await answer
    expect(c.store.get(on.id)!.variantRounds![0]!.requested).toBe(3)
  })

  test('GERA-03 no Claude MCP, o brilho do editor salva a anotação já pedindo variantes; editar liga/desliga; no Copiar não aparece', async () => {
    const { c, storage } = await wired({ status: { state: 'connected' }, profile: claudeWith(3) })
    click(document.getElementById('alvo')!)
    ui.root.querySelector<HTMLButtonElement>('.pxa-note-gen')!.click()
    await typeNote('abas')
    await vi.waitFor(() => expect(c.store.list()).toHaveLength(1))
    const a = c.store.list()[0]!
    expect(a.variantCount).toBe(3)

    ui.root.querySelector<HTMLButtonElement>('button[aria-label="Ações da anotação 1"]')!.click()
    ;[...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')].find((b) => b.textContent === 'Editar')!.click()
    const gen = ui.root.querySelector<HTMLButtonElement>('.pxa-note-gen')!
    expect(gen.getAttribute('aria-pressed')).toBe('true')
    gen.click()
    ui.root.querySelector<HTMLButtonElement>('.pxa-editor button[type="submit"]')!.click()
    expect(c.store.get(a.id)).not.toHaveProperty('variantCount')

    await storage.update((p) => ({ ...p, workMode: 'markdown' }))
    await vi.waitFor(() => expect(ui.root.querySelector('.pxa-item-send')).toBeNull())
    click(document.getElementById('outro')!)
    expect(ui.root.querySelector('.pxa-editor')).not.toBeNull()
    expect(ui.root.querySelector('.pxa-note-gen')).toBeNull()
  })

  test('GERA-01 "Gerar variantes" no ⋮ liga (grava as Variantes padrão) e o brilho da linha desliga; a ponte recebe a quantidade', async () => {
    const { c, sent } = await wired({ status: { state: 'connected' }, profile: claudeWith(3) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    const lastCount = () => sent.filter((m): m is Extract<PxaMessage, { type: 'pxa:bridge-state' }> => m.type === 'pxa:bridge-state').at(-1)?.state.annotations[0]?.variantCount
    ui.root.querySelector<HTMLButtonElement>('button[aria-label="Ações da anotação 1"]')!.click()
    ;[...ui.root.querySelectorAll<HTMLButtonElement>('.pxa-menu .pxa-menu-item')].find((b) => b.textContent === 'Gerar variantes')!.click()
    expect(c.store.get(a.id)!.variantCount).toBe(3)
    await vi.waitFor(() => expect(lastCount()).toBe(3))
    ui.root.querySelector<HTMLButtonElement>('.pxa-item-gen')!.click()
    expect(c.store.get(a.id)).not.toHaveProperty('variantCount')
    expect(ui.root.querySelector('.pxa-item-gen')).toBeNull()
    await vi.waitFor(() => expect(lastCount()).toBe(1))
  })

  test('VARV-01 mudar Variantes padrão nas Configurações reenvia o estado da ponte com a nova quantidade', async () => {
    let stored: Record<string, unknown> = {}
    const listeners = new Set<(ch: Record<string, { newValue?: unknown }>) => void>()
    const area = {
      get: async () => stored,
      set: async (i: Record<string, unknown>) => {
        stored = { ...stored, ...i }
        for (const l of listeners) l(Object.fromEntries(Object.entries(i).map(([k, v]) => [k, { newValue: v }])))
      },
      onChanged: { addListener: (l: never) => void listeners.add(l), removeListener: (l: never) => void listeners.delete(l) },
    }
    const storage = createProfileStorage(area)
    let listener: MessageListener | null = null
    const sent: PxaMessage[] = []
    const c = createController({ ui, capture, errors: async () => [], profile: storage, bridge: { send: async (m) => void sent.push(m), listen: (l) => { listener = l; return () => { listener = null } } } })
    c.toggle()
    c.store.add(draft({ variantCount: 4 })) // GERA-01: "Gerar variantes" ligado
    await new Promise((r) => setTimeout(r, 200))
    const states = () => sent.filter((m): m is Extract<PxaMessage, { type: 'pxa:bridge-state' }> => m.type === 'pxa:bridge-state')
    expect(states().at(-1)!.state.annotations[0]!.variantCount).toBe(4)
    await storage.update((p) => ({ ...p, claude: { ...p.claude, variants: 2 } }))
    await vi.waitFor(() => expect(states().at(-1)!.state.annotations[0]!.variantCount).toBe(2))
    expect(listener).not.toBeNull()
  })

  test('VARV-01/GERA-01/GERA-05 scanner: "Claude gerando N variantes…" com "Gerar variantes" ligado (elemento e Painel); desligado, nenhum scanner', async () => {
    const { c, request } = await wired({ status: { state: 'connected' }, profile: claudeWith(4) })
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname }), document.getElementById('alvo')!)
    const on = c.store.add(draft({ selector: '#outro', pathname: location.pathname, variantCount: 2 }), document.getElementById('outro')!)
    await request('get', { id: a.id })
    await request('get', { id: on.id })
    expect(working(a.id)).toBeNull() // GERA-05: anotação comum não tem scanner
    expect(working(on.id)!.textContent).toContain('Claude gerando 4 variantes…')
    expect(ui.root.querySelector(`.pxa-scan-badge[data-id="${on.id}"]`)!.textContent).toContain('Claude gerando 4 variantes…')
  })

  test('MODO-02/MODO-04 modo Markdown: sem botões de envio, indicador nem scanner; trocar o modo mostra o scanner que ainda vale', async () => {
    const { c, request, storage } = await wired({ status: { state: 'connected' }, profile: { workMode: 'markdown' } })
    vi.spyOn(document.getElementById('alvo')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 40, 100, 30)) // happy-dom não tem layout
    const a = c.store.add(draft({ selector: '#alvo', pathname: location.pathname, variantCount: 4 }), document.getElementById('alvo')!)
    await request('get', { id: a.id }) // a Ponte segue funcionando
    const badge = () => ui.root.querySelector<HTMLElement>(`.pxa-scan-badge[data-id="${a.id}"]`)
    const shown = () => !!badge() && !badge()!.hidden && badge()!.style.display !== 'none'
    expect(ui.root.querySelector('.pxa-item-send')).toBeNull()
    expect(ui.root.querySelector('footer .pxa-send-open')).toBeNull()
    expect(ui.root.querySelector<HTMLButtonElement>('header .pxa-conx')!.hidden).toBe(true)
    expect(working(a.id)).toBeNull()
    expect(shown()).toBe(false)
    await storage.update((p) => ({ ...p, workMode: 'claude' }))
    await vi.waitFor(() => expect(working(a.id)!.textContent).toContain('Claude gerando 4 variantes…'))
    await vi.waitFor(() => expect(shown()).toBe(true)) // o tick desenha
    expect(sendBtn(1)).toBeNull() // ENVI-08: o Claude leu a anotação, o item mostra o loading
    expect(ui.root.querySelector('.pxa-dots')).not.toBeNull()
    expect(ui.root.querySelector<HTMLButtonElement>('header .pxa-conx')!.hidden).toBe(false)
    await storage.update((p) => ({ ...p, workMode: 'markdown' }))
    await vi.waitFor(() => expect(working(a.id)).toBeNull())
    await vi.waitFor(() => expect(shown()).toBe(false))
  })

  test('CONX-01 o cabeçalho mostra o indicador da Ponte e segue o status; clicar abre as Configurações', async () => {
    const { status } = await wired({ status: { state: 'connected' } })
    const conx = ui.root.querySelector<HTMLButtonElement>('header .pxa-conx')!
    expect(conx.hidden).toBe(false)
    expect(conx.getAttribute('aria-label')).toBe('Conectado ao Claude')
    status({ state: 'disconnected', retryInMs: 1000, reason: 'server-gone' })
    expect(conx.getAttribute('aria-label')).toBe('Sem conexão com o Claude — tentando de novo')
    expect(conx.querySelector<HTMLElement>('.pxa-conx-dot')!.dataset.tone).toBe('off')
    conx.click()
    expect(ui.root.querySelector<HTMLElement>('.pxa-settings')!.style.display).not.toBe('none')
  })
})


describe('IDIO-04 avisos do controller em inglês', () => {
  afterEach(() => setLocale('pt'))
  test('IDIO-04 anotação de outra rota avisa em inglês', () => {
    setLocale('en')
    const c = createController({ ui, capture })
    c.toggle()
    c.store.add(draft())
    const send = vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(undefined as never)
    ui.root.querySelector<HTMLButtonElement>('.pxa-item-main')!.click()
    expect(ui.root.querySelector('.pxa-toast')!.textContent).toBe('Opening the annotation page…')
    send.mockRestore()
    sessionStorage.clear()
  })
})

test('IDIO-03 destroy solta todas as assinaturas no store e no Perfil (a troca de idioma remonta com os mesmos)', async () => {
  const store = createStore()
  const profile = createProfileStorage()
  let live = 0
  const counted = <F extends (...a: never[]) => () => void>(fn: F) =>
    ((...a: Parameters<F>) => {
      live++
      const off = fn(...a)
      return () => {
        live--
        off()
      }
    }) as unknown as F
  store.subscribe = counted(store.subscribe.bind(store))
  profile.onChange = counted(profile.onChange.bind(profile))
  const c = createController({ ui, capture, store, profile, unloadGuard: false })
  c.toggle()
  await vi.waitFor(() => expect(c.isActive()).toBe(true))
  expect(live).toBeGreaterThan(0)
  c.toggle()
  c.toggle()
  c.destroy()
  expect(live).toBe(0)
})
