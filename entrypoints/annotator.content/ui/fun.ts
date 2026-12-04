import { createKonami } from '@/lib/konami'
import { defaultProfile, workModeLabel, WORK_MODES, type Profile, type WorkMode } from '@/lib/profile'
import type { AnnotationStore } from '@/lib/store'
import { createProfileStorage, type ProfileStorage } from '@/lib/profile-storage'
import { el } from './dom'
import type { UiHost } from './host'
import { pixelIcon, SPEAKER_OFF, SPEAKER_ON } from './icons'
import { createMascot } from './mascot'
import { createSound, type SoundName } from './sound'
import { applyTheme } from './themes'
import { defineMessages } from '@/lib/i18n'

const m = defineMessages({
  mode: 'Mode',
  soundOff: 'Turn sound off',
  soundOn: 'Turn sound on',
}, {
  mode: 'Modo',
  soundOff: 'Desligar som',
  soundOn: 'Ligar som',
})

/** Onde a Diversão entra no Painel (pontos de inserção de `ui/panel.ts`). */
export interface PanelMount {
  header: HTMLElement
  headStart: HTMLElement
}

export interface FunDeps {
  storage?: ProfileStorage
  sound?: { play(name: SoundName): void }
}

const HAPPY_MS = 1500
const PARTY_MS = 2000
const SLEEP_AFTER_MS = 60_000
const SLEEP_CHECK_MS = 1000

/**
 * Mascote, sons e temas (feature Diversão). Ouve o store para saber de anotação nova
 * (número acima da marca; editar/excluir não cria número), de anotação que virou Resolvida
 * e o controller para export/cópia.
 */
export function createFun(ui: UiHost, store: AnnotationStore, mount: PanelMount, deps: FunDeps = {}) {
  const storage = deps.storage ?? createProfileStorage()
  const sound = deps.sound ?? createSound()
  const mascot = createMascot()
  let profile = defaultProfile()
  let lastNumber = store.list().at(-1)?.number ?? 0
  /** Estado conhecido por id (Resolvida ou não): só a transição aberta → Resolvida comemora (RESO-02/06). */
  let resolved = new Map(store.list().map((a) => [a.id, !!a.resolution]))
  mount.headStart.append(mascot.el)

  // Barra abaixo do cabeçalho: Modo e som (MODO-01, SOM-01). O Tema fica só em Configurações (TEMA-02).
  // MODO-01: Copiar ou Claude MCP; o controller ouve o Perfil e liga os controles.
  const mode = el('select', {
    onchange: () => save({ workMode: mode.value as WorkMode }),
  }, ...WORK_MODES.map((w) => el('option', { value: w, textContent: workModeLabel(w) })))
  mode.setAttribute('aria-label', m('mode'))
  const soundBtn = el('button', { type: 'button', className: 'pxa-sound', onclick: () => save({ sound: !profile.sound }) })
  mount.header.after(el('div', { className: 'pxa-fun-bar' }, el('label', {}, `${m('mode')} `, mode), soundBtn))

  /** Aplica na hora e grava no Perfil. */
  function save(change: Partial<Profile>) {
    render({ ...profile, ...change })
    void storage.update((p) => ({ ...p, ...change })).catch(() => {})
  }

  function render(p: Profile) {
    if (ui.layer.dataset.pxaTheme !== p.theme) applyTheme(ui.layer, p.theme)
    if (p.sound !== profile.sound || !soundBtn.firstChild) {
      soundBtn.replaceChildren(pixelIcon(p.sound ? SPEAKER_ON : SPEAKER_OFF))
      soundBtn.setAttribute('aria-label', p.sound ? m('soundOff') : m('soundOn'))
      soundBtn.setAttribute('aria-pressed', String(p.sound))
    }
    profile = p
    mode.value = p.workMode
  }
  render(profile)

  const play = (name: SoundName) => { if (profile.sound) sound.play(name) }
  const party = () => mascot.set('festa', PARTY_MS)

  // Restauradas do IndexedDB ou importadas já Resolvidas não contam: nunca foram vistas abertas.
  store.subscribe(() => {
    const list = store.list()
    const was = resolved
    resolved = new Map(list.map((a) => [a.id, !!a.resolution]))
    if (list.some((a) => a.resolution && was.get(a.id) === false)) {
      party()
      play('quest')
    }
  })

  store.subscribe(() => {
    const list = store.list()
    if ((list.at(-1)?.number ?? 0) <= lastNumber) return // edição, exclusão ou limpeza
    for (const a of list.filter((x) => x.number > lastNumber)) {
      lastNumber = a.number
      mascot.set(a.viewport.category === 'mobile' ? 'susto' : 'feliz', HAPPY_MS) // MASC-02
      play('blip')
    }
  })

  storage.onChange(render)
  void storage.load().then(render).catch(() => {})

  return {
    /** Com o modo ativo: sono por inatividade (MASC-04) e Konami (EGG-01/02). Devolve o desfazer. */
    activate(): () => void {
      const konami = createKonami()
      let last = Date.now()
      const wake = () => {
        last = Date.now()
        if (mascot.mood() === 'dormindo') mascot.set('idle')
      }
      // Passivo: nunca preventDefault/stopPropagation, a página recebe todas as teclas (EGG-02).
      const onKey = (e: KeyboardEvent) => {
        wake()
        // Digitando no editor de nota ou na janela de Configurações (JANE-07): não conta.
        const inEditor = e.composedPath().some((n) => n instanceof Element && (n.classList.contains('pxa-editor') || n.classList.contains('pxa-settings')))
        if (!inEditor && konami(e.key)) {
          party()
          play('jingle')
        }
      }
      const opts = { capture: true, passive: true }
      window.addEventListener('pointermove', wake, opts)
      window.addEventListener('pointerdown', wake, opts)
      window.addEventListener('keydown', onKey, opts)
      const timer = setInterval(() => {
        if (Date.now() - last >= SLEEP_AFTER_MS && mascot.mood() !== 'dormindo') mascot.set('dormindo')
      }, SLEEP_CHECK_MS)
      return () => {
        window.removeEventListener('pointermove', wake, opts)
        window.removeEventListener('pointerdown', wake, opts)
        window.removeEventListener('keydown', onKey, opts)
        clearInterval(timer)
        if (mascot.mood() === 'dormindo') mascot.set('idle')
      }
    },
    /** Export .zip ou cópia de markdown concluídos: festa (MASC-03); fanfarra só no .zip (SOM-02). */
    exported(kind: 'zip' | 'markdown') {
      party()
      if (kind === 'zip') play('fanfare')
    },
  }
}
