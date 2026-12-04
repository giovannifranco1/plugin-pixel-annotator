import type { scanDocument } from './audit-scan'
import type { CaptureTab } from './screenshot'
import { createAuditReport } from './ui/audit-report'
import type { UiHost } from './ui/host'
import { createLoupe, type LoupeDeps } from './ui/loupe'
import type { MenuTool } from './ui/panel'
import { showToast } from './ui/toast'
import { defineMessages } from '@/lib/i18n'

export interface RaioXActions {
  /** Abre a nota pré-preenchida e cria uma anotação por alvo ao salvar. */
  annotate(targets: Element[], note: string): void
  /** Uma ferramenta ligou ou desligou (pelo menu, pelo × do relatório ou pelo Esc da Lupa). */
  onToolsChange?(): void
}

/** DETE-05: acima disso, uma anotação só no primeiro elemento (a nota já traz a contagem). */
const MAX_FINDING_ANNOTATIONS = 5

export interface RaioXDeps {
  scan?: typeof scanDocument
  capture?: CaptureTab
  decode?: LoupeDeps['decode']
}

/** Ferramentas Raio-X (Detector e Lupa), entregues ao menu de ações do Painel. */
const m = defineMessages(
  {
    gone: (n: number) => (n === 1 ? '1 element is gone from the page' : `${n} elements are gone from the page`),
    detector: 'Detector',
    detectorTitle: 'List the colors, fonts and spacing on the page',
    loupe: 'Loupe',
    loupeTitle: 'Pixel zoom with the hex color (click copies, Esc exits)',
  },
  {
    gone: (n) => (n === 1 ? '1 elemento sumiu da página' : `${n} elementos sumiram da página`),
    detector: 'Detector',
    detectorTitle: 'Listar cores, fontes e espaçamentos da página',
    loupe: 'Lupa',
    loupeTitle: 'Zoom pixel com a cor em hex (clique copia, Esc sai)',
  },
)

export function createRaioX(ui: UiHost, actions: RaioXActions, deps: RaioXDeps = {}) {
  /** "Anotar" um Achado: pula elementos que sumiram (e avisa) e limita a 5 alvos (DETE-05). */
  function annotateFinding(elements: Element[], note: string) {
    const alive = elements.filter((e) => e.isConnected)
    const gone = elements.length - alive.length
    if (gone) showToast(ui, m('gone')(gone))
    if (alive.length) actions.annotate(alive.length > MAX_FINDING_ANNOTATIONS ? alive.slice(0, 1) : alive, note)
  }

  const sync = () => actions.onToolsChange?.()
  const report = createAuditReport(ui, { annotate: annotateFinding, onClose: sync }, { scan: deps.scan })
  const loupe = createLoupe(ui, { capture: deps.capture, decode: deps.decode, onOff: sync })

  const tools: MenuTool[] = [
    {
      label: m('detector'),
      title: m('detectorTitle'),
      isOn: () => report.isOpen(),
      toggle() {
        if (report.isOpen()) report.hide()
        else void report.open()
        sync()
      },
    },
    {
      label: m('loupe'),
      title: m('loupeTitle'),
      isOn: () => loupe.isOn(),
      toggle() {
        loupe.setOn(!loupe.isOn())
        sync()
      },
    },
  ]

  return {
    tools,
    /** Leituras de todas as ferramentas; devolve as escritas (tick: ler tudo, depois escrever). */
    measure(): () => void {
      const writes = [report.measure(), loupe.measure()]
      return () => { for (const write of writes) write() }
    },
    /** Com a Lupa ligada o clique copia o hex e não vira anotação (LUPA-02). Devolve se consumiu o clique. */
    pick(): boolean {
      if (!loupe.isOn()) return false
      void loupe.copy()
      return true
    },
    /** Desliga tudo (saída do Modo Anotação). */
    reset() {
      report.hide()
      loupe.setOn(false)
      sync()
    },
  }
}
