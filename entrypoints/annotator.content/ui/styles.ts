import { SETTINGS_CSS, WAIT_VAR } from './settings-styles'
import { THEMES, themeVarsCss } from './themes'

// CSS da UI do PxA. Vive só dentro do shadow root: o CSS da página não entra e o nosso não vaza.
export const STYLES = `
:host { all: initial; }
* { box-sizing: border-box; }
.pxa-layer {
  /* Tema Padrão (TEMA-03). ui/themes.ts troca estes valores no layer. */
  ${themeVarsCss(THEMES[0]!)}
  ${WAIT_VAR}
  --pxa-conx-ok: #3fbf5f; /* MODO-07: pontos do mascote, claros para o cabeçalho escuro dos dois temas */
  --pxa-conx-off: #e5484d;
  position: fixed; inset: 0; pointer-events: none;
  font: 12px/1.4 ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  color: var(--pxa-ink); image-rendering: pixelated;
}
button {
  font: inherit; cursor: pointer; color: var(--pxa-ink); background: var(--pxa-surface);
  border: 2px solid var(--pxa-ink); padding: 3px 8px; box-shadow: 2px 2px 0 var(--pxa-ink);
}
button:hover:not(:disabled) { background: var(--pxa-hover); }
button:active:not(:disabled) { transform: translate(2px, 2px); box-shadow: none; }
button:disabled { opacity: .45; cursor: not-allowed; }
button:focus-visible, .pxa-item-main:focus-visible { outline: 2px dashed var(--pxa-accent); outline-offset: 2px; }

.pxa-outline {
  position: fixed; border: 2px dashed var(--pxa-accent); background: var(--pxa-tint);
  pointer-events: none;
}
.pxa-label {
  position: fixed; pointer-events: none; padding: 1px 6px;
  background: var(--pxa-head-bg); color: var(--pxa-head-fg); white-space: nowrap;
}

.pxa-marker {
  position: fixed; pointer-events: none; min-width: 20px; height: 20px; padding: 0 4px;
  /* MARC-03: por fora do canto de cima à esquerda do elemento (só 2px de sobra), para não cobrir elemento pequeno. */
  transform: translate(calc(-100% + 2px), calc(-100% + 2px));
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; color: #1a1226; background: #ff3e7f;
  border: 2px solid #1a1226; box-shadow: 2px 2px 0 #1a1226;
}
/* AJUS-01: Resolvida no Claude MCP: verde com check, clicável para mandar de novo. */
.pxa-marker--done { pointer-events: auto; cursor: pointer; gap: 2px; padding: 0 4px 0 2px; }

.pxa-editor {
  position: fixed; pointer-events: auto; width: 320px; padding: 8px;
  display: grid; grid-template-columns: 1fr auto auto; gap: 6px;
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-note-field { grid-column: 1 / -1; position: relative; display: flex; }
.pxa-editor textarea {
  flex: 1; min-width: 0; resize: vertical; min-height: 56px; padding: 6px;
  font: inherit; color: var(--pxa-ink); background: var(--pxa-surface); border: 2px solid var(--pxa-ink); outline: none;
}
.pxa-editor textarea:focus { border-color: var(--pxa-accent); }
/* GERA-03: brilho no canto superior direito do campo; apagado (cinza) desligado, rosa ligado. */
.pxa-note-field--gen textarea { padding-right: 30px; }
.pxa-editor .pxa-note-gen {
  position: absolute; top: 4px; right: 4px; display: inline-flex; padding: 3px; border: 0; background: transparent; box-shadow: none; cursor: pointer;
}
.pxa-editor .pxa-note-gen[aria-pressed="false"] svg { filter: grayscale(1); opacity: .45; }
.pxa-editor .pxa-note-gen:hover { background: var(--pxa-hover); }
.pxa-editor .pxa-hint { align-self: center; color: var(--pxa-muted); }
.pxa-editor button[type="submit"] { background: var(--pxa-primary); color: var(--pxa-on-accent); }

.pxa-panel {
  position: fixed; top: 12px; right: 12px; bottom: 12px; width: 320px; pointer-events: auto;
  display: flex; flex-direction: column;
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-panel header {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 6px 6px 10px; background: var(--pxa-head-bg); color: var(--pxa-head-fg); font-weight: 700; letter-spacing: .5px;
}
.pxa-panel .pxa-title { flex: 1; }
.pxa-panel header .pxa-head-btn { display: grid; place-items: center; min-width: 20px; height: 20px; padding: 0 4px; background: var(--pxa-surface); box-shadow: none; }
.pxa-panel header .pxa-head-btn:hover:not(:disabled) { background: var(--pxa-hover); }
.pxa-panel.pxa-collapsed { top: auto; width: auto; max-width: calc(100vw - 24px); }
.pxa-panel.pxa-collapsed ol, .pxa-panel.pxa-collapsed footer { display: none; }
.pxa-panel ol { list-style: none; margin: 0; padding: 6px; overflow-y: auto; flex: 1; }
.pxa-item { display: flex; gap: 4px; align-items: flex-start; padding: 6px; border-bottom: 2px dotted var(--pxa-rule); }
.pxa-item-main {
  flex: 1; min-width: 0; text-align: left; background: none; border: 0; box-shadow: none; padding: 0;
}
.pxa-item-main:hover { background: var(--pxa-hover); }
.pxa-item-meta { display: block; font-weight: 700; }
.pxa-item-path { display: block; color: var(--pxa-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pxa-item-note { display: block; overflow-wrap: anywhere; }
.pxa-item-followup { display: block; margin-top: 2px; overflow-wrap: anywhere; color: var(--pxa-ink); }
.pxa-item--resolved .pxa-item-note { text-decoration: line-through; color: var(--pxa-muted); }
.pxa-item-resolution { display: flex; gap: 4px; align-items: flex-start; margin-top: 2px; overflow-wrap: anywhere; }
.pxa-item-resolution > svg { flex: none; margin-top: 1px; }
.pxa-item button.pxa-icon {
  display: grid; place-items: center; padding: 3px;
  background: transparent; border: 0; box-shadow: none;
}
.pxa-item button.pxa-icon:hover:not(:disabled) { background: var(--pxa-hover); }
.pxa-item button.pxa-icon:active:not(:disabled) { transform: none; }
svg[shape-rendering="crispEdges"] { display: block; image-rendering: pixelated; }
.pxa-cat { display: inline-block; vertical-align: -1px; }
.pxa-cat svg { display: inline-block; }
.pxa-empty { margin: 0; padding: 16px 12px; color: var(--pxa-muted); }
.pxa-panel footer { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; padding: 8px; border-top: 2px solid var(--pxa-ink); }
.pxa-panel footer .pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }
.pxa-confirm { width: 100%; font-weight: 700; }

.pxa-toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); pointer-events: none;
  padding: 6px 12px; background: var(--pxa-head-bg); color: var(--pxa-head-fg); border: 2px solid var(--pxa-accent);
}

/* Diversão: mascote, tema e som (feature 2026-11-14-diversao) */
.pxa-head-slot { display: contents; }
/* Cabeçalho com mascote: o título quebra linha em vez de esconder o contador. */
.pxa-panel header { gap: 6px; }
.pxa-panel .pxa-title { min-width: 0; line-height: 1.2; }
.pxa-mascot { display: block; flex: none; width: 32px; height: 32px; margin: -4px -4px -4px -6px; }
.pxa-mascot[data-mood="feliz"] svg { animation: pxa-hop .5s steps(2) infinite; }
.pxa-mascot[data-mood="susto"] svg { animation: pxa-shake .2s steps(2) infinite; }
.pxa-mascot[data-mood="festa"] svg { animation: pxa-dance .4s steps(2) infinite; }
.pxa-mascot[data-mood="dormindo"] svg { animation: pxa-breathe 2s steps(2) infinite; }
@keyframes pxa-hop { 50% { transform: translateY(-3px); } }
@keyframes pxa-shake { 50% { transform: translateX(2px); } }
@keyframes pxa-dance { 0% { transform: rotate(-8deg); } 50% { transform: rotate(8deg) translateY(-2px); } }
@keyframes pxa-breathe { 50% { transform: translateY(1px); } }
@media (prefers-reduced-motion: reduce) { .pxa-mascot svg { animation: none; } }
.pxa-fun-bar { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-bottom: 2px solid var(--pxa-ink); }
.pxa-fun-bar select { font: inherit; color: var(--pxa-ink); background-color: var(--pxa-surface); border: 2px solid var(--pxa-ink); border-radius: 0; padding: 1px 2px 1px 4px; appearance: none; -webkit-appearance: none; padding-right: 22px; background-image: linear-gradient(45deg, transparent 50%, var(--pxa-ink) 50%), linear-gradient(135deg, var(--pxa-ink) 50%, transparent 50%); background-position: calc(100% - 12px) 55%, calc(100% - 7px) 55%; background-size: 5px 5px; background-repeat: no-repeat; }
.pxa-fun-bar .pxa-sound { margin-left: auto; display: grid; place-items: center; padding: 2px 6px; box-shadow: none; }
.pxa-panel.pxa-collapsed .pxa-fun-bar { display: none; }
/* Noite: botões do cabeçalho viram só o ícone, numa cor só (pedido do dev). */
.pxa-layer[data-pxa-theme="noite"] .pxa-panel header .pxa-head-btn { background: transparent; border-color: transparent; color: var(--pxa-head-fg); }
.pxa-layer[data-pxa-theme="noite"] .pxa-panel header .pxa-head-btn:hover:not(:disabled) { background: var(--pxa-hover); }
.pxa-layer[data-pxa-theme="noite"] .pxa-panel header .pxa-head-btn svg rect { fill: currentColor; }

/* Menu de ações do cabeçalho: Raio-X, Apresentar, Importar, Exportar */
.pxa-menu-btn { position: relative; }
.pxa-menu-btn.pxa-tool-on::after {
  content: ''; position: absolute; top: -3px; right: -3px; width: 6px; height: 6px;
  background: var(--pxa-accent); border: 1px solid var(--pxa-head-bg);
}
.pxa-menu {
  position: absolute; z-index: 3; top: 34px; right: 6px; min-width: 180px; padding: 4px;
  display: grid; background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-menu[hidden] { display: none; }
.pxa-panel.pxa-collapsed .pxa-menu { top: auto; bottom: calc(100% + 4px); }
.pxa-menu-sep { margin: 4px 0; border: 0; border-top: 2px dotted var(--pxa-rule); }
.pxa-menu .pxa-menu-item { display: flex; justify-content: space-between; gap: 12px; text-align: left; padding: 4px 6px; background: none; border: 0; box-shadow: none; }
.pxa-menu .pxa-menu-item:hover:not(:disabled), .pxa-menu .pxa-menu-item:focus-visible { background: var(--pxa-hover); outline: none; }
.pxa-menu .pxa-menu-item:active:not(:disabled) { transform: none; }
.pxa-menu .pxa-menu-item { align-items: center; }
.pxa-menu .pxa-menu-item svg { flex: none; color: var(--pxa-accent); }
.pxa-menu .pxa-menu-item.pxa-danger { color: var(--pxa-primary); font-weight: 700; }
.pxa-menu .pxa-menu-item.pxa-danger:hover:not(:disabled), .pxa-menu .pxa-menu-item.pxa-danger:focus-visible { background: var(--pxa-danger-hover); }
.pxa-item button.pxa-item-menu[aria-expanded="true"] { background: var(--pxa-hover); }
/* Ponto de novidade (NOVI-09): redondo e à esquerda, para não se confundir com o quadrado de ferramenta ligada. */
.pxa-menu-btn.pxa-news::before {
  content: ''; position: absolute; top: -3px; left: -3px; width: 7px; height: 7px; border-radius: 50%;
  background: var(--pxa-primary); border: 1px solid var(--pxa-head-bg);
}
.pxa-news-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--pxa-primary); }

.pxa-box { position: fixed; display: none; pointer-events: none; }
.pxa-audit-hl .pxa-box { border: 2px dashed var(--pxa-accent); background: var(--pxa-tint); }

/* Janela arrastável (Detector, Changelog): moldura e cabeçalho-alça. */
.pxa-window {
  position: fixed; top: 12px; left: 12px; width: 340px; max-width: calc(100vw - 24px); max-height: calc(100vh - 80px);
  pointer-events: auto; display: flex; flex-direction: column;
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-window > header {
  display: flex; align-items: flex-start; gap: 8px; padding: 6px 6px 6px 10px;
  background: var(--pxa-head-bg); color: var(--pxa-head-fg); font-weight: 700;
  cursor: move; user-select: none; touch-action: none;
}
.pxa-window > header:focus-visible { outline: 2px dashed var(--pxa-accent); outline-offset: -4px; }
.pxa-window > header button { padding: 0 6px; box-shadow: none; }
.pxa-audit-head { flex: 1; }
.pxa-audit-tools { display: flex; gap: 6px; padding: 6px 8px; }
.pxa-audit-notices p { margin: 0; padding: 4px 8px; background: var(--pxa-hover); font-weight: 700; }
.pxa-audit-body { flex: 1; overflow-y: auto; padding: 0 8px; }
.pxa-audit h3 { margin: 8px 0 4px; font-size: 12px; }
.pxa-audit ul { list-style: none; margin: 0; padding: 0; }
.pxa-audit-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; padding: 3px 0; border-bottom: 2px dotted var(--pxa-rule); }
.pxa-audit-row:hover { background: var(--pxa-hover); }
.pxa-audit-value {
  max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700;
  padding: 0; background: none; border: 0; box-shadow: none; text-decoration: underline dotted;
}
.pxa-audit-value:hover:not(:disabled) { background: none; color: var(--pxa-accent); }
.pxa-audit-count, .pxa-audit-props { color: var(--pxa-muted); }
.pxa-audit-fix { width: 100%; padding-left: 4px; font-weight: 700; }
.pxa-audit-ok { display: flex; align-items: center; gap: 4px; margin: 0; padding: 3px 0; color: var(--pxa-ok); font-weight: 700; }
.pxa-audit-ok svg { flex: none; }
.pxa-audit details { margin: 2px 0 4px; }
.pxa-audit summary { cursor: pointer; color: var(--pxa-muted); padding: 2px 0; }
.pxa-audit .pxa-swatch { width: 12px; height: 12px; border: 2px solid var(--pxa-ink); }
.pxa-tag { padding: 0 4px; background: var(--pxa-head-bg); color: var(--pxa-head-fg); }
.pxa-audit-annotate { margin-left: auto; padding: 0 6px; box-shadow: 1px 1px 0 var(--pxa-ink); }
.pxa-audit-foot { padding: 6px 8px; color: var(--pxa-muted); border-top: 2px solid var(--pxa-ink); }

.pxa-loupe { position: fixed; pointer-events: none; background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink); }
.pxa-loupe canvas { display: block; width: 120px; height: 120px; image-rendering: pixelated; }
.pxa-loupe-hex { padding: 2px 6px; text-align: center; font-weight: 700; background: var(--pxa-head-bg); color: var(--pxa-head-fg); }

/* ── Equipe e Claude: erros, Desenho, importadas, Apresentação ── */
.pxa-errors { grid-column: 1 / -1; display: grid; gap: 4px; }
.pxa-errors-title { font-weight: 700; }
.pxa-errors ul { list-style: none; margin: 0; padding: 0; max-height: 96px; overflow-y: auto; border: 2px dotted var(--pxa-rule); }
.pxa-errors li { display: flex; align-items: center; gap: 4px; padding: 2px 4px; }
.pxa-errors li span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pxa-errors button.pxa-icon { padding: 0 4px; border: 0; box-shadow: none; background: transparent; }
.pxa-errors button.pxa-icon:hover { background: var(--pxa-danger-hover); }
.pxa-err { padding: 0 3px; background: var(--pxa-primary); color: var(--pxa-on-accent); font-weight: 700; }
.pxa-imported { font-weight: 400; color: var(--pxa-muted); }
.pxa-missing { font-weight: 400; color: var(--pxa-primary); }
.pxa-thumb { display: block; max-width: 100%; max-height: 64px; margin-top: 4px; border: 2px solid var(--pxa-ink); image-rendering: pixelated; }

.pxa-presenting .pxa-panel { display: none !important; }
.pxa-spot {
  position: fixed; z-index: 1; pointer-events: none; display: none;
  border: 2px dashed var(--pxa-accent); box-shadow: 0 0 0 100vmax var(--pxa-scrim);
}
.pxa-present {
  position: fixed; z-index: 2; left: 50%; bottom: 24px; transform: translateX(-50%); pointer-events: auto;
  width: min(560px, calc(100vw - 32px)); max-height: 70vh; overflow-y: auto; padding: 12px;
  display: grid; gap: 8px; font-size: 14px;
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-present header { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 16px; font-weight: 700; }
.pxa-present-count { color: var(--pxa-muted); }
.pxa-present-note { margin: 0; font-size: 18px; white-space: pre-wrap; overflow-wrap: anywhere; }
.pxa-present-warn { margin: 0; padding: 4px 8px; background: var(--pxa-hover); border: 2px solid var(--pxa-accent); }
.pxa-present-where { margin: 0; color: var(--pxa-muted); }
.pxa-present-shot { display: block; max-width: 100%; max-height: 40vh; border: 2px solid var(--pxa-ink); image-rendering: pixelated; }
.pxa-present footer { display: flex; justify-content: flex-end; gap: 6px; }

.pxa-draw {
  position: fixed; inset: 0; z-index: 4; pointer-events: auto;
  display: flex; align-items: center; justify-content: center; background: var(--pxa-scrim);
}
.pxa-draw-box {
  display: flex; flex-direction: column; gap: 8px; padding: 8px;
  max-width: calc(100vw - 32px); max-height: calc(100vh - 32px);
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-draw-bar, .pxa-draw-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pxa-draw-actions { justify-content: flex-end; }
.pxa-draw-group { display: flex; gap: 2px; }
.pxa-draw-group button[aria-pressed="true"]:not(.pxa-swatch) { background: var(--pxa-primary); color: var(--pxa-on-accent); }
.pxa-draw .pxa-swatch { width: 24px; height: 24px; padding: 0; }
.pxa-draw .pxa-swatch[aria-pressed="true"] { outline: 2px solid var(--pxa-ink); outline-offset: 2px; }
.pxa-draw-canvas { overflow: auto; min-height: 0; }
.pxa-draw canvas {
  display: block; border: 2px solid var(--pxa-ink);
  image-rendering: pixelated; cursor: crosshair; touch-action: none;
}
.pxa-draw .pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }

/* Changelog (feature 2026-11-16-changelog): janela .pxa-window. */
.pxa-changelog > header { align-items: center; }
.pxa-changelog-title { flex: 1; }
.pxa-changelog-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 0 10px 8px; }
.pxa-changelog-entry { padding: 6px 0; border-bottom: 2px dotted var(--pxa-rule); }
.pxa-changelog-entry:last-child { border-bottom: 0; }
.pxa-changelog h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin: 4px 0; font-size: 13px; }
.pxa-changelog-date { color: var(--pxa-muted); font-weight: 400; font-size: 12px; }
.pxa-changelog-current { padding: 0 4px; background: var(--pxa-primary); color: var(--pxa-on-accent); font-size: 11px; }
.pxa-changelog ul { margin: 0; padding-left: 18px; }
.pxa-changelog li { margin: 2px 0; line-height: 1.35; }
.pxa-changelog code { padding: 0 2px; background: var(--pxa-hover); }

/* Configurações (feature 2026-12-02-ui-configuracoes-janela): janela .pxa-window com o mesmo CSS da página de opções. */
.pxa-settings { width: 460px; }
.pxa-settings > header { align-items: center; }
.pxa-settings-title { flex: 1; min-width: 0; }
.pxa-settings-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 10px 10px 2px; }
.pxa-settings .pxa-page section { margin-bottom: 12px; padding: 10px 10px 12px; box-shadow: 2px 2px 0 var(--pxa-ink); }
.pxa-settings .pxa-page section > h2 { margin: -10px -10px 10px; padding: 3px 10px; font-size: 12px; }
${SETTINGS_CSS}
/* Destaque da Ponte MCP (DEST): moldura pixel piscando + balão com a pergunta do Claude. */
.pxa-ask-hl { position: relative; z-index: 5; }
.pxa-ask-hl .pxa-box {
  border: 3px solid var(--pxa-primary); box-shadow: 0 0 0 2px var(--pxa-ink), inset 0 0 0 2px var(--pxa-ink);
  animation: pxa-blink 1s steps(1, end) infinite;
}
@keyframes pxa-blink { 50% { border-color: var(--pxa-accent); } }
@media (prefers-reduced-motion: reduce) { .pxa-ask-hl .pxa-box { animation: none; } }
.pxa-ask {
  position: fixed; z-index: 5; pointer-events: auto; width: max-content; max-width: min(320px, calc(100vw - 16px));
  display: grid; gap: 8px; padding: 0 0 8px;
  background: var(--pxa-paper); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-ask-head { padding: 2px 8px; background: var(--pxa-head-bg); color: var(--pxa-head-fg); font-weight: 700; }
.pxa-ask-msg { margin: 0; padding: 0 8px; max-height: 40vh; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
.pxa-ask footer { display: flex; justify-content: flex-end; gap: 6px; padding: 0 8px; }
.pxa-ask .pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }
/* Seletor de variantes (feature 2026-12-02-mcp-variantes): janela .pxa-window, cartões "escolha seu power-up". */
.pxa-variants { z-index: 5; width: 560px; max-width: calc(100vw - 24px); max-height: calc(100vh - 24px); }
.pxa-variants > header { align-items: center; }
.pxa-variants-title { flex: 1; min-width: 0; text-transform: uppercase; letter-spacing: 1px; }
/* FILA-01: "2 de 3" com várias rodadas na fila. */
.pxa-variants-queue { flex: none; margin-right: 8px; padding: 0 6px; background: var(--pxa-primary); color: var(--pxa-on-accent); font-size: 11px; font-weight: 700; }
.pxa-variants-queue:empty { display: none; }
.pxa-variants-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: grid; gap: 8px; padding: 8px; }
.pxa-variant-asked { margin: 0; padding: 2px 6px; justify-self: start; background: var(--pxa-hover); border: 2px dashed var(--pxa-accent); font-weight: 700; }
.pxa-variant-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
.pxa-variant-card {
  position: relative; display: grid; grid-template-columns: auto 1fr; align-content: start; gap: 2px 8px;
  padding: 6px 8px; text-align: left; background: var(--pxa-surface);
  border: 2px solid var(--pxa-ink); box-shadow: 3px 3px 0 var(--pxa-ink);
}
.pxa-variant-letter {
  grid-row: span 2; display: grid; place-items: center; width: 22px; height: 22px;
  background: var(--pxa-head-bg); color: var(--pxa-head-fg); font-weight: 700;
}
.pxa-variant-label { overflow-wrap: anywhere; }
/* RECO-01: selo da variante que o Claude recomenda, no canto do cartão. */
.pxa-variant-card--recommended { padding-top: 14px; }
.pxa-variant-badge {
  position: absolute; top: -9px; right: 6px; padding: 0 5px;
  background: var(--pxa-accent); color: var(--pxa-on-accent); border: 2px solid var(--pxa-ink);
  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; line-height: 14px;
}
.pxa-variant-why { grid-column: 2; color: var(--pxa-muted); overflow-wrap: anywhere; white-space: pre-wrap; }
.pxa-variant-msg { margin: 0; align-self: center; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
.pxa-variant-card[aria-pressed="true"] { background: var(--pxa-tint); border-color: var(--pxa-primary); box-shadow: 3px 3px 0 var(--pxa-primary), 0 0 0 2px var(--pxa-ink); }
.pxa-variant-card[aria-pressed="true"] .pxa-variant-letter { background: var(--pxa-primary); color: var(--pxa-on-accent); animation: pxa-blink-bg 1s steps(1, end) infinite; }
@keyframes pxa-blink-bg { 50% { background: var(--pxa-accent); } }
@media (prefers-reduced-motion: reduce) { .pxa-variant-card[aria-pressed="true"] .pxa-variant-letter { animation: none; } }
.pxa-variant-hint { margin: 0; color: var(--pxa-muted); }
.pxa-variant-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.pxa-variant-choose { margin-left: auto; }
.pxa-variants .pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }
.pxa-variants .pxa-primary:hover:not(:disabled) { background: var(--pxa-accent); } /* o hover genérico apagava o botão principal */
.pxa-variant-original[aria-pressed="true"] { background: var(--pxa-hover); outline: 2px dashed var(--pxa-accent); outline-offset: 1px; }
.pxa-variant-compose { display: grid; gap: 6px; }
/* SAIR-01: confirmação antes de sair do Seletor. */
.pxa-variant-confirm { display: grid; gap: 6px; padding: 8px; border: 2px dashed var(--pxa-primary); background: var(--pxa-tint); }
.pxa-variant-confirm[hidden], .pxa-variant-actions[hidden], .pxa-variant-hint[hidden] { display: none; }
.pxa-variant-compose[hidden] { display: none; }
.pxa-variant-compose textarea {
  resize: vertical; min-height: 56px; padding: 6px;
  font: inherit; color: var(--pxa-ink); background: var(--pxa-surface); border: 2px solid var(--pxa-ink); outline: none;
}
.pxa-variant-compose textarea:focus { border-color: var(--pxa-accent); }
.pxa-variant-compose button { justify-self: end; }
/* Painel: Prévia mantida (PREV-05) e rodadas de variantes (HIST-02). */
.pxa-item { flex-wrap: wrap; }
.pxa-item-preview, .pxa-item-variants { flex: 1 0 100%; min-width: 0; }
.pxa-item-preview, .pxa-preview-bar { display: flex; align-items: center; gap: 6px; }
.pxa-preview-bar { padding: 4px 8px; background: var(--pxa-tint); border-bottom: 2px solid var(--pxa-ink); }
.pxa-panel.pxa-collapsed .pxa-preview-slot { display: none; }
.pxa-preview-badge {
  flex: none; padding: 0 4px; background: var(--pxa-accent); color: var(--pxa-on-accent);
  border: 2px solid var(--pxa-ink); font-weight: 700; text-transform: uppercase; letter-spacing: .5px;
}
.pxa-item-variants-line { display: block; margin-top: 2px; overflow-wrap: anywhere; }
.pxa-item-variants details { margin-top: 2px; }
.pxa-item-variants summary { cursor: pointer; color: var(--pxa-muted); }
.pxa-item-variants summary:focus-visible { outline: 2px dashed var(--pxa-accent); outline-offset: 2px; }
.pxa-item-variants ol, .pxa-item-variants ul { margin: 4px 0 0; padding: 0; list-style: none; }
.pxa-round { padding: 4px 0 4px 6px; border-left: 2px solid var(--pxa-rule); margin-bottom: 4px; }
.pxa-round-head { display: block; font-weight: 700; }
.pxa-round li { overflow-wrap: anywhere; color: var(--pxa-muted); }
.pxa-round li.pxa-round-chosen { color: var(--pxa-ink); font-weight: 700; }
/* Mandar pro Claude (feature 2026-12-02-mcp-enviar-claude): botão no item, selo de trabalho e indicador da Ponte. */
.pxa-item-working { flex: 1 0 100%; min-width: 0; display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.pxa-item-working > span {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 6px; background: var(--pxa-head-bg); color: var(--pxa-head-fg); border: 2px solid var(--pxa-accent); font-weight: 700;
  animation: pxa-blink-text 1s steps(1, end) infinite;
}
.pxa-item-working button { flex: none; padding: 0 6px; box-shadow: none; }
.pxa-item-working--waiting > span {
  border-color: var(--pxa-wait); animation: none;
  white-space: normal; overflow-wrap: anywhere; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
}
/* ENVI-06: três pontos pulando (onda da esquerda para a direita) no lugar da seta enquanto a anotação está com o Claude. */
.pxa-dots { display: inline-flex; align-items: flex-end; gap: 1px; width: 12px; height: 12px; padding-bottom: 2px; box-sizing: border-box; justify-content: center; }
.pxa-dots > span { width: 3px; height: 3px; background: var(--pxa-primary); animation: pxa-dot-hop .9s steps(3, end) infinite; }
.pxa-dots > span:nth-child(2) { animation-delay: .15s; }
.pxa-dots > span:nth-child(3) { animation-delay: .3s; }
@keyframes pxa-dot-hop { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .pxa-dots > span { animation: none; } }
.pxa-item button.pxa-item-send:disabled { opacity: 1; cursor: progress; }
/* AJUS-05: check rosa da Resolvida, só indicação. */
.pxa-item-done { display: inline-flex; align-items: center; padding: 3px 2px; color: var(--pxa-primary); }
@keyframes pxa-blink-text { 50% { border-color: var(--pxa-head-bg); } }
.pxa-panel header .pxa-conx {
  position: relative; display: grid; place-items: center; flex: none; width: 24px; height: 20px; padding: 0;
  background: transparent; border: 0; box-shadow: none;
}
/* MODO-07: ponto do estado no canto do mascote (cores claras, legíveis no cabeçalho escuro dos dois temas). */
.pxa-conx-dot { position: absolute; right: 0; top: 2px; width: 4px; height: 4px; box-shadow: 0 0 0 1px var(--pxa-head-bg); }
.pxa-conx-dot[data-tone="ok"] { background: var(--pxa-conx-ok); }
.pxa-conx-dot[data-tone="wait"] { background: var(--pxa-wait); }
.pxa-conx-dot[data-tone="off"] { background: var(--pxa-conx-off); }
.pxa-panel header .pxa-conx[hidden] { display: none; }
.pxa-panel header .pxa-conx:hover { background: var(--pxa-hover); }
.pxa-panel header .pxa-conx:active { transform: none; }
.pxa-toast.pxa-toast--action { pointer-events: auto; display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 24px); }
.pxa-toast--action button { flex: none; padding: 1px 6px; box-shadow: none; }
/* Scanner "Claude trabalhando" (SCAN-01..03): moldura tracejada + linha rosa que varre de cima a baixo. */
/* Sem z-index: prependido na camada, fica abaixo do Painel, dos marcadores e das janelas. */
.pxa-scan .pxa-box {
  overflow: hidden;
  border: 2px dashed var(--pxa-accent); outline: 1px solid var(--pxa-ink); background: var(--pxa-tint);
}
.pxa-scan .pxa-box::after {
  content: ''; position: absolute; left: 0; right: 0; top: 0; height: 100%;
  background: linear-gradient(to bottom, transparent calc(100% - 14px), var(--pxa-tint) calc(100% - 14px), var(--pxa-tint) calc(100% - 4px), var(--pxa-accent) calc(100% - 4px));
  animation: pxa-scan 2s steps(40) infinite;
}
@keyframes pxa-scan { from { transform: translateY(-100%); } to { transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .pxa-scan .pxa-box::after { display: none; animation: none; } .pxa-item-working > span { animation: none; } }
.pxa-scan-badge {
  position: fixed; pointer-events: auto; height: 22px; align-items: center; gap: 2px; padding: 0 0 0 6px; transform: translateX(-100%);
  background: var(--pxa-head-bg); color: var(--pxa-head-fg); border: 2px solid var(--pxa-accent);
  font-weight: 700; white-space: nowrap;
}
.pxa-scan-badge > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* SCAN-04: "Claude perguntou: …": sem a linha que varre, na cor de espera. */
.pxa-scan--waiting .pxa-box { border-color: var(--pxa-wait); background: transparent; }
.pxa-scan--waiting .pxa-box::after { display: none; }
.pxa-scan-badge--waiting { border-color: var(--pxa-wait); }
.pxa-scan-badge button { padding: 0 5px; background: transparent; border: 0; box-shadow: none; color: inherit; line-height: 1; }
.pxa-scan-badge button:hover { background: var(--pxa-hover); color: var(--pxa-ink); }
`
