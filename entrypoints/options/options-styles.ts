import { THEMES, themeVarsCss } from '../annotator.content/ui/themes'

// CSS da página de Configurações. É página da extensão (não injetada): sem Shadow DOM, mas com os
// mesmos tokens `--pxa-*` e o mesmo visual pixel do Painel. `applyTheme` troca as variáveis no <html>.
export const OPTIONS_STYLES = `
:root {
  ${themeVarsCss(THEMES[0]!)}
  /* Amarelo do "conectando": igual nos dois temas, como as cores dos Marcadores. */
  --pxa-wait: #f2c94c;
  color-scheme: light;
}
:root[data-pxa-theme="noite"] { color-scheme: dark; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; background: var(--pxa-paper); }
body {
  font: 13px/1.5 ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  color: var(--pxa-ink); -webkit-font-smoothing: none;
}
.pxa-page { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; }
.pxa-page > header {
  display: flex; align-items: center; gap: 10px; padding: 8px 12px; margin-bottom: 20px;
  background: var(--pxa-head-bg); color: var(--pxa-head-fg);
  border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-page > header h1 { margin: 0; font-size: 16px; letter-spacing: .5px; }
svg[shape-rendering="crispEdges"] { display: block; image-rendering: pixelated; flex: none; }

section {
  margin: 0 0 20px; padding: 12px 14px 14px;
  background: var(--pxa-surface); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
section > h2 {
  margin: -12px -14px 12px; padding: 4px 12px; font-size: 13px; letter-spacing: .5px;
  border-bottom: 2px solid var(--pxa-ink); background: var(--pxa-tint);
}
p { margin: 0 0 10px; }
.pxa-muted { color: var(--pxa-muted); }
.pxa-error { color: var(--pxa-primary); font-weight: 700; }
.pxa-error:empty, .pxa-note:empty { display: none; }

.pxa-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
.pxa-row:last-child { margin-bottom: 0; }
.pxa-field { display: inline-flex; align-items: center; gap: 8px; }
.pxa-checks { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 0 0 10px; }
.pxa-checks:last-child { margin-bottom: 0; }
.pxa-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }

button {
  font: inherit; cursor: pointer; color: var(--pxa-ink); background: var(--pxa-surface);
  border: 2px solid var(--pxa-ink); padding: 3px 10px; box-shadow: 2px 2px 0 var(--pxa-ink);
}
button:hover:not(:disabled) { background: var(--pxa-hover); }
button:active:not(:disabled) { transform: translate(2px, 2px); box-shadow: none; }
button:disabled { opacity: .45; cursor: not-allowed; }
button.pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }
button.pxa-primary:hover:not(:disabled) { background: var(--pxa-accent); }
input[type="text"], input[type="number"], select {
  font: inherit; color: var(--pxa-ink); background: var(--pxa-paper);
  border: 2px solid var(--pxa-ink); padding: 3px 6px; border-radius: 0; min-width: 0;
}
input[type="text"] { flex: 1 1 180px; }
input[type="number"] { width: 90px; }
input[type="checkbox"] { width: 14px; height: 14px; margin: 0; accent-color: var(--pxa-primary); }
input:focus-visible, select:focus-visible, button:focus-visible { outline: 2px dashed var(--pxa-accent); outline-offset: 2px; }
.pxa-code { text-transform: uppercase; letter-spacing: 1px; }
.pxa-grow { display: flex; align-items: center; flex: 1 1 260px; gap: 8px; min-width: 0; }

.pxa-status { display: flex; align-items: center; gap: 8px; font-weight: 700; margin-bottom: 10px; }
.pxa-dot { width: 10px; height: 10px; flex: none; border: 2px solid var(--pxa-ink); background: var(--pxa-muted); }
.pxa-dot[data-tone="ok"] { background: var(--pxa-ok); }
.pxa-dot[data-tone="wait"] { background: var(--pxa-wait); }
.pxa-dot[data-tone="alert"] { background: var(--pxa-accent); }

.pxa-sites { list-style: none; margin: 0 0 10px; padding: 0; }
.pxa-sites li {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 4px 0 4px 6px; border-bottom: 2px dotted var(--pxa-rule); overflow-wrap: anywhere;
}
.pxa-sites li button { padding: 0 6px; box-shadow: none; flex: none; }
`
