# Testes

| Comando | O que roda |
|---|---|
| `npm test` | Unit (Vitest + happy-dom; `tests/unit/mcp/` em ambiente node): 71 arquivos, 835 testes |
| `npm run test:e2e` | `wxt build --mode e2e` + `build:mcp` + Playwright no Chromium: 84 testes |
| `npm run compile` | `tsc --noEmit` (inclui os testes) |
| `npm run screenshots` | Regera os prints do README (`media/`) com a página `demo.html`; não é teste |
| `npm run check:manifest` | Builds de produção: MV3, só `activeTab` + `scripting` + `storage` (Q-01) + `alarms` (VIVO-01), sem host permissions nem content scripts (PLAT-01), CSP sem `upgrade-insecure-requests`, Chrome ≥ 116, `options_ui` em aba |
| `npm run build:mcp` | Build do Servidor PxA (`packages/pxa-mcp/dist/index.mjs`) |

**Gate full** (antes de commit; se o dev estiver com o Yab aberto, trocar `npm run build` por `npm run build:e2e`, porque o Yab sincroniza `.output/chrome-mv3`): `npm run compile && npm test && npm run build && npm run build:firefox && npm run check:manifest && npm run test:e2e`. Com vários worktrees rodando ao mesmo tempo, cada um usa a sua porta: `PXA_E2E_PORT=5176 npm run test:e2e`.

## Padrões

- **Nome do teste começa pelo ID do requisito** (ex: `CAPT-03 breakpoint nas fronteiras`, `PAIN-06 SPA: ...`).
- **Unit:** toda lógica pura em `lib/`. Os módulos de UI são testados no happy-dom com o host real (`createHost()`). O background usa o `fakeBrowser` (`wxt/testing/fake-browser`) e `spy()` com tipo livre, porque as assinaturas do `@wxt-dev/browser` não descrevem os retornos.
- **Layout no happy-dom:** não há layout. Testes do relatório e da varredura simulam retângulos com `vi.spyOn(Element.prototype, 'getBoundingClientRect')` e `scrollWidth`/`clientWidth` com `Object.defineProperties`. O happy-dom devolve `overflow` vazio e não tem `computedStyleMap` (cai no caminho do Firefox).
- **Listeners em `window`:** todo controller criado num teste é desativado no teardown. Senão o interceptor de um teste bloqueia os cliques do seguinte. O mesmo vale para a Apresentação e o editor de Desenho (`captureKeys` em `window`): os testes guardam os handles e chamam `close()` no `afterEach`.
- **Canvas no happy-dom:** não há contexto 2D. O editor de Desenho recebe `loadImage` e `compose` injetáveis; o print composto real é verificado no E2E (`team.spec.ts`).
- **Hooks do main world** (`lib/error-hooks.ts`): testados com uma janela falsa (`console`, `fetch`, `XMLHttpRequest`, `addEventListener`), verificando que o original é chamado e o resultado volta igual.
- **E2E:** o build `--mode e2e` (`.output/chrome-mv3-e2e`) recebe `host_permissions: <all_urls>` e expõe `__pxaToggle` no service worker, porque o Playwright não clica no ícone da extensão. O build de produção nunca recebe isso. O harness (`tests/e2e/harness.ts`) traz os helpers `toggle`, `annotate`, `exportZip` (expande o painel se estiver recolhido), `pngSize`, `activeTabId` e os locators `pxa/panel/items/markers/editor/toast`, que atravessam o shadow root aberto.
- **404 nas fixtures:** o Vite responde HTML (200) para caminho inexistente; com `Accept: application/json` ele devolve 404 de verdade. Os E2E de erro de rede usam isso.
- **Fixtures E2E** (`tests/e2e/fixtures/`, servidas pelo Vite na porta 5174, ou na `PXA_E2E_PORT` quando definida): HTML estático com CSS hostil e z-index alto, React 19 sem JSX, Vue 3 com `__file`, SPA com `pushState`, `raio-x.html` (o que o Detector tem que achar e o que não pode acusar: tokens Tailwind, `oklch()`, `sr-only`; `?n=3000` gera a página média do teste de desempenho) `csp.html` (servida com `Content-Security-Policy: style-src 'self'` pelo plugin de `tests/e2e/vite.fixtures.config.ts`, que põe o cabeçalho por arquivo; só aceita a folha `csp.css` da origem) e `demo.html`, um painel de clientes em React usado só nos prints do README. Com `reuseExistingServer`, um Vite antigo na porta das fixtures (sem o plugin) derruba os testes de CSP: mate o processo da porta antes.

- **Perfil (storage):** unit com `fakeBrowser.storage.local` (`fakeBrowser.reset()` no `beforeEach`) ou `createProfileStorage(undefined)` (memória). No E2E cada teste abre um perfil de navegador novo, então o Perfil começa zerado.
- **Outra origem no E2E:** `context.route('http://x.test/**', …)` serve páginas de teste (inclusive com header CSP; para CSP **com anotação**, use a fixture `csp.html`). Limitação: **anotar** nessas páginas falha na captura desde o M1 (ver CONCERNS); use-as para o que não depende da captura.
- **Timers da Diversão:** `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })` e espere a fila do storage com `await storage.load()` em vez de contar microtasks.
- **Ponte MCP:** o servidor é testado em `tests/unit/mcp/` (`// @vitest-environment node`), com WebSocket real em porta livre e `PXA_CONFIG_DIR` num `mkdtemp`. As ferramentas são testadas pelo `Client` + `StdioClientTransport` do SDK contra o `dist/index.mjs`. O cliente do background usa um WebSocket falso e fake timers (backoff, keepalive, limite do `wake`). No E2E (`bridge.spec.ts`), o harness traz `freePort`, `startMcp`, `pair`/`pairIn`, `openOptions` e `openSettingsWindow`: sobe o servidor real, pareia pela página de Configurações e chama as ferramentas. As Variantes rodam na `csp.html`: o computed style do elemento prova que a Prévia entrou/saiu e `previewSheets(page)` conta as folhas em `document.adoptedStyleSheets` (para afirmar "nada no DOM da página", use `page.evaluate`: locator atravessa o shadow root do PxA). O canal do Claude Code é testado com `Client` + `InMemoryTransport` do SDK contra `createPxaServer` (`tests/unit/mcp/channel.test.ts`: capacidade, `instructions` e a notificação via `client.fallbackNotificationHandler`); no E2E o mesmo `fallbackNotificationHandler` no cliente stdio do harness recebe `notifications/claude/channel`, e o Copiar pedido lê o clipboard com `grantPermissions(['clipboard-read', 'clipboard-write'])`. O scanner é testado com `getBoundingClientRect` simulado e fake timers (10 min), inclusive o estado aguardando do `set_status` (unit e E2E `SCAN-04/SCAN-06`; no E2E o locator do scanner que varre exclui `.pxa-scan--waiting`). Nenhum teste depende do tempo de 10 minutos; `sem resposta`/`dispensado`/`substituído` ficam no unit com fake timers.

## Parallel-safe

| Tipo | Parallel-safe |
|---|---|
| Unit | Sim |
| E2E | Não (`workers: 1`, um navegador com extensão por teste) |

## Firefox

Verificação manual: `.specs/features/2026-11-13-modo-anotacao/manual-check.md`, `.specs/features/2026-11-14-diversao/manual-check.md`, `.specs/features/2026-11-14-equipe-claude/manual-check.md`, `.specs/features/2026-11-14-raio-x/manual-check.md`, `.specs/features/2026-12-02-ponte-mcp/manual-check.md` e `.specs/features/2026-12-02-mcp-variantes/manual-check.md`. O Firefox não está instalado na máquina de desenvolvimento e o Playwright não carrega extensões no Firefox.
