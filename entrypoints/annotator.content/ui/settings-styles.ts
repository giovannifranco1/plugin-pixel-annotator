// CSS das Configurações, o mesmo na página de opções (options-styles.ts) e na janela dentro do shadow
// root (styles.ts). Tudo sob `.pxa-page` (o <main> do createOptionsUi): na página não pega o cabeçalho,
// na aba anotada não sai da janela. Só variáveis `--pxa-*` (TEMA-03): o tema vem do <html> ou do layer.

/** Amarelo do "conectando": igual nos dois temas, como as cores dos Marcadores. Vai junto do tema base. */
export const WAIT_VAR = '--pxa-wait: #f2c94c;'

export const SETTINGS_CSS = `
.pxa-page [hidden] { display: none !important; }
.pxa-page section {
  margin: 0 0 20px; padding: 12px 14px 14px;
  background: var(--pxa-surface); border: 2px solid var(--pxa-ink); box-shadow: 4px 4px 0 var(--pxa-ink);
}
.pxa-page section > h2 {
  margin: -12px -14px 12px; padding: 4px 12px; font-size: 13px; letter-spacing: .5px;
  border-bottom: 2px solid var(--pxa-ink); background: var(--pxa-tint);
}
.pxa-page p { margin: 0 0 10px; }
.pxa-page .pxa-muted { color: var(--pxa-muted); }
.pxa-page .pxa-error { color: var(--pxa-primary); font-weight: 700; }
.pxa-page .pxa-error:empty, .pxa-page .pxa-note:empty { display: none; }

.pxa-page .pxa-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 10px; }
.pxa-page .pxa-row:last-child { margin-bottom: 0; }
.pxa-page .pxa-field { display: inline-flex; align-items: center; gap: 8px; }
.pxa-page .pxa-checks { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 0 0 10px; }
.pxa-page .pxa-checks:last-child { margin-bottom: 0; }
.pxa-page .pxa-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }

.pxa-page button {
  font: inherit; cursor: pointer; color: var(--pxa-ink); background: var(--pxa-surface);
  border: 2px solid var(--pxa-ink); padding: 3px 10px; box-shadow: 2px 2px 0 var(--pxa-ink);
}
.pxa-page button:hover:not(:disabled) { background: var(--pxa-hover); }
.pxa-page button:active:not(:disabled) { transform: translate(2px, 2px); box-shadow: none; }
.pxa-page button:disabled { opacity: .45; cursor: not-allowed; }
.pxa-page button.pxa-primary { background: var(--pxa-primary); color: var(--pxa-on-accent); }
.pxa-page button.pxa-primary:hover:not(:disabled) { background: var(--pxa-accent); }
.pxa-page input[type="text"], .pxa-page input[type="number"], .pxa-page select {
  font: inherit; color: var(--pxa-ink); background: var(--pxa-paper);
  border: 2px solid var(--pxa-ink); padding: 3px 6px; border-radius: 0; min-width: 0;
}
.pxa-page input[type="text"] { flex: 1 1 180px; }
.pxa-page input[type="number"] { width: 90px; }
.pxa-page input[type="checkbox"] { width: 14px; height: 14px; margin: 0; accent-color: var(--pxa-primary); }
.pxa-page input:focus-visible, .pxa-page select:focus-visible, .pxa-page button:focus-visible { outline: 2px dashed var(--pxa-accent); outline-offset: 2px; }
.pxa-page .pxa-code { text-transform: uppercase; letter-spacing: 1px; }
.pxa-page .pxa-grow { display: flex; align-items: center; flex: 1 1 260px; gap: 8px; min-width: 0; }

.pxa-page .pxa-status { display: flex; align-items: center; gap: 8px; font-weight: 700; margin-bottom: 10px; }
.pxa-page .pxa-dot { width: 10px; height: 10px; flex: none; border: 2px solid var(--pxa-ink); background: var(--pxa-muted); }
.pxa-page .pxa-dot[data-tone="ok"] { background: var(--pxa-ok); }
.pxa-page .pxa-dot[data-tone="wait"] { background: var(--pxa-wait); }
.pxa-page .pxa-dot[data-tone="alert"] { background: var(--pxa-accent); }

.pxa-page .pxa-sites { list-style: none; margin: 0 0 10px; padding: 0; }
.pxa-page .pxa-sites li {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 4px 0 4px 6px; border-bottom: 2px dotted var(--pxa-rule); overflow-wrap: anywhere;
}
.pxa-page .pxa-sites li button { padding: 0 6px; box-shadow: none; flex: none; }

.pxa-page .pxa-radios { display: flex; flex-direction: column; gap: 6px; margin: 0 0 10px; }
.pxa-page .pxa-radios label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.pxa-page input[type="radio"] { width: 14px; height: 14px; margin: 0; accent-color: var(--pxa-primary); }
.pxa-page code {
  display: block; padding: 4px 6px; margin: 0 0 10px; overflow-wrap: anywhere; user-select: all;
  background: var(--pxa-paper); border: 2px dashed var(--pxa-rule);
}
.pxa-page h3 { margin: 12px 0 6px; font-size: 12px; }
`
