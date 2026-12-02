import { SETTINGS_CSS, WAIT_VAR } from '../annotator.content/ui/settings-styles'
import { THEMES, themeVarsCss } from '../annotator.content/ui/themes'

// CSS da página de Configurações. É página da extensão (não injetada): sem Shadow DOM, mas com os
// mesmos tokens `--pxa-*` e o mesmo visual pixel do Painel. `applyTheme` troca as variáveis no <html>.
// As seções vêm de SETTINGS_CSS, o mesmo CSS da janela de Configurações na aba (JANE-03).
export const OPTIONS_STYLES = `
:root {
  ${themeVarsCss(THEMES[0]!)}
  ${WAIT_VAR}
  color-scheme: light;
}
:root[data-pxa-theme="noite"] { color-scheme: dark; }
* { box-sizing: border-box; }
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
${SETTINGS_CSS}`
