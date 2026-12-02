import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createController as create, type ControllerDeps } from '@/entrypoints/annotator.content/controller'
import { createHost, type UiHost } from '@/entrypoints/annotator.content/ui/host'
import { draft } from './fixtures/annotations'
import { strToU8, zipSync } from 'fflate'
import { buildManifest } from '@/lib/manifest'
import type { PageError } from '@/lib/types'
import type { PxaMessage } from '@/lib/messages'
import { createProfileStorage } from '@/lib/profile-storage'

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
})

const panel = () => ui.root.querySelector<HTMLElement>('.pxa-panel')!
const click = (el: Element) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
const typeNote = async (text: string, key = 'Enter') => {
  const ta = ui.root.querySelector('textarea')!
  ta.value = text
  ta.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await vi.waitFor(() => expect(capture.mock.calls.length + (key === 'Escape' ? 1 : 0)).toBeGreaterThan(0))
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
      expect(sent.map((m) => m.type)).toEqual(['pxa:bridge-state'])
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

