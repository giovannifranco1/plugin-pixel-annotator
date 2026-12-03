# Estrutura

```
pixel-annotator/
├── entrypoints/
│   ├── background.ts             # toggle/injeção, badge, fila de captureVisibleTab, cliente da Ponte MCP
│   ├── options/                  # Configurações (options_ui): index.html, main.ts, options-ui.ts, options-styles.ts
│   ├── component-probe.ts        # main world: detecta componente React/Vue
│   └── annotator.content/        # content script (registration: 'runtime', sem matches)
│       ├── index.ts              # entrada: guarda de injeção única + listener pxa:toggle
│       ├── controller.ts         # máquina de estados e montagem
│       ├── interceptor.ts        # bloqueio de cliques/hover na captura em window
│       ├── capture.ts            # contexto da anotação
│       ├── screenshot.ts         # print: esconder UI, fotografar, recortar
│       ├── default-style.ts      # CSS padrão por tag (iframe no shadow root)
│       ├── probe-client.ts       # ponte com o probe do main world (componente e erros)
│       ├── exporter.ts           # .zip e copiar markdown
│       ├── unload-guard.ts       # aviso de saída (AVIS-01), só se o IndexedDB falhar
│       ├── annotation-db.ts      # anotações no IndexedDB do site (PERS-01)
│       ├── tick.ts               # laço requestAnimationFrame
│       ├── bridge-link.ts        # Ponte MCP do lado da aba: estado, get/highlight/resolve/reopen/preview/variants, ping 20s
│       ├── preview-sheet.ts      # Prévia do Claude: folha construída em document.adoptedStyleSheets (uma por aba)
│       ├── raio-x.ts             # Raio-X: Detector e Lupa (ferramentas do menu de ações)
│       ├── audit-scan.ts         # varredura fatiada dos elementos visíveis (Detector)
│       └── ui/                   # host (Shadow DOM), dom (el(), captureKeys()), styles, overlay, note-editor, markers, panel, toast
│                                 # + Diversão: fun (orquestrador), mascot, sound, themes
│                                 # + Raio-X: boxes (pool do destaque), audit-report, draggable (arrastar janela), loupe
│                                 # + Equipe e Claude: presentation (Modo Apresentação), draw-editor (Desenho no print)
│                                 # + Changelog: changelog (janela + ponto de novidade)
│                                 # + Ponte MCP: ask-highlight (Destaque com Sim/Não), settings + settings-styles (janela de Configurações)
│                                 # + Variantes: variant-picker (Seletor de variantes e janela da Prévia)
│                                 # + Mandar pro Claude: scanner ("Claude trabalhando" sobre o elemento)
├── lib/                          # lógica pura testável
│   ├── types.ts  store.ts  messages.ts  format.ts  persist.ts (espelho do store, PERS-01)
│   ├── selector.ts  viewport.ts  css-filter.ts  outer-html.ts  crop.ts  resolve.ts
│   ├── markdown.ts  export-names.ts  capture-queue.ts  component-detect.ts
│   ├── profile.ts  konami.ts  contrast.ts   # Diversão
│   ├── design-audit.ts  color.ts  loupe.ts   # Raio-X (regras do Detector, cores CSS → sRGB, Lupa)
│   ├── error-log.ts  error-hooks.ts  drawing.ts  manifest.ts  import.ts   # Equipe e Claude
│   ├── changelog.ts                           # Changelog (parser do CHANGELOG.md, versões)
│   ├── profile-storage.ts                     # Perfil em storage.local (fila, fallback em memória)
│   ├── bridge-protocol.ts  bridge-client.ts  bridge-router.ts   # Ponte MCP (protocolo compartilhado com o servidor)
│   ├── css-guard.ts                           # Variantes: guarda do CSS da Prévia (compartilhado com o servidor)
│   ├── send-prompt.ts                         # Mandar pro Claude: pedido em PT-BR (aba e servidor)
├── packages/pxa-mcp/             # Servidor PxA (npm `pxa-mcp`, workspace): src/{index,server,channel,bridge,pairing,registry,tools}.ts, build SSR do Vite → dist/index.mjs
├── public/icon/                  # ícones pixel 16/32/48/128 (gerados por scripts/gen-icons.mjs)
├── media/                        # imagens do README: icon.png (256) e prints (npm run screenshots)
├── scripts/                      # check-manifest.mjs (PLAT-01), gen-icons.mjs, screenshots/ (prints do README)
├── tests/
│   ├── unit/                     # Vitest (+ fixtures/annotations.ts, __snapshots__, mcp/ = servidor em ambiente node)
│   └── e2e/                      # Playwright: harness.ts, *.spec.ts (team.spec.ts = Equipe e Claude, bridge.spec.ts = Ponte MCP), fixtures/ (html, react, vue, spa, demo, raio-x, csp = página com `style-src 'self'`), vite.fixtures.config.ts (servidor de fixtures com CSP por arquivo)
├── .specs/
├── README.md
├── wxt.config.ts  vitest.config.ts  playwright.config.ts  playwright.screenshots.config.ts  tsconfig.json
└── .output/                      # builds (ignorado): chrome-mv3, firefox-mv3, chrome-mv3-e2e
```
