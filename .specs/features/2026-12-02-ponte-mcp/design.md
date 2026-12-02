# Ponte MCP (fatia 1) — Design

**Spec**: `.specs/features/2026-12-02-ponte-mcp/spec.md`
**Contexto**: `.specs/features/2026-12-02-ponte-mcp/context.md`
**Status**: Approved (dev, 2026-12-02)

---

## Spike (2026-12-02) — o que foi provado

Extensão mínima + servidor `ws` em `127.0.0.1:7357`, sem nenhuma permissão no manifest.

| Navegador | Resultado |
|---|---|
| Chromium 158 (Playwright, `--load-extension`) | Conecta sem host permission; `Origin: chrome-extension://<id>`. Com keepalive da extensão a cada 20s, a **mesma** conexão durou 95s (service worker sem reiniciar). |
| Zen (Firefox 159, `web-ext run`) sem CSP explícita | **Não conecta**: a CSP padrão do MV3 no Firefox tem `upgrade-insecure-requests` e vira `ws://` em `wss://`. |
| Zen com `content_security_policy.extension_pages: "script-src 'self'"` | Conecta; `Origin: moz-extension://<uuid>`. Keepalive pelo **próprio** background não segura: event page dorme e a conexão cai aos 33,7s (1001). |
| Zen + content script mandando `runtime.sendMessage` a cada 20s | **Segura**: mesma conexão por 103s, servidor → extensão respondido a cada 20s. Nenhuma permissão nova. |

**Consequências no design:**
- CSP explícita `script-src 'self'` nas páginas da extensão (Chrome e Firefox).
- Keepalive em duas pontas: o background manda ping a cada 20s (Chrome) **e** cada Aba ligada manda `pxa:bridge-ping` ao background a cada 20s (Firefox). Sem Aba ligada o Claude não enxerga nada mesmo (D4), então o background poder dormir é aceitável; ele reconecta na próxima mensagem de qualquer aba ou clique no ícone (CONE-11).
- **Sem** `alarms` e sem ADR de permissão.

---

## Visão Geral da Arquitetura

```mermaid
graph LR
  CC[Claude Code] -- stdio MCP --> S[Servidor PxA<br/>packages/pxa-mcp]
  S -- WebSocket 127.0.0.1:7357 --> BG[Background<br/>bridge-client + roteador]
  BG -- tabs.sendMessage --> CS1[Annotator aba A<br/>bridge-link]
  BG -- tabs.sendMessage --> CS2[Annotator aba B]
  CS1 -- runtime.sendMessage<br/>estado, ping --> BG
  OP[Página Configurações<br/>entrypoints/options] -- runtime.sendMessage --> BG
  S -. token .-> F[(~/.config/pxa/token.json)]
```

- **Servidor PxA** (Node, pacote próprio): fala MCP por stdio com o Claude Code e abre o WebSocket. Guarda em memória o estado que a extensão manda; o único arquivo é o token.
- **Background**: mantém **uma** conexão com o servidor (`lib/bridge-client.ts`), sabe quais abas estão ligadas, filtra por Sites liberados e "Claude pode…", e roteia pedidos do servidor para a aba certa.
- **Annotator** (`bridge-link.ts`): com o modo ativo, manda o estado das anotações (sem prints) ao background, responde `get` (com print), mostra o Destaque e aplica resolver/reabrir.
- **Configurações** (`entrypoints/options/`): página da extensão; lê/grava o Perfil e conversa com o background para status, parear, testar e desconectar.

### Abordagens consideradas

| | Escolhida: background dono da conexão | Content script dono da conexão | Página de Configurações dona |
|---|---|---|---|
| Vida útil | Uma conexão por navegador; reconecta sozinho | Uma por aba; cai em cada navegação | Só com a página aberta |
| CSP/Local Network | CSP da extensão (resolvida no spike) | CSP e Local Network Access **da página** do site | CSP da extensão |
| CONE-12 (um navegador por vez) | Natural | Viraria N conexões | Natural, mas inútil fechada |

---

## Protocolo da ponte (`lib/bridge-protocol.ts`, compartilhado)

Importado pela extensão e pelo servidor (o build do servidor embute o arquivo). JSON por mensagem, campo `t`.

```ts
export const BRIDGE_VERSION = 1
export const DEFAULT_PORT = 7357

// Conexão sem token (CONE-04/05/09): só uma destas, depois o servidor fecha.
type Unauth =
  | { t: 'probe' }                                   // → { t: 'probe-ok', version }
  | { t: 'pair'; code: string }                      // → { t: 'paired', token } | { t: 'pair-error', reason }

// Conexão autenticada: primeira mensagem.
type Hello = { t: 'hello'; token: string; version: number; browser: 'chrome' | 'firefox' }
// → { t: 'welcome' } | { t: 'denied', reason: 'token' | 'origin' | 'version' } (fecha)

// Extensão → servidor (estado; LER-03/04/06)
type TabState = { t: 'tab-state'; tabId: number; origin: string; url: string; title: string; usedAt: number; annotations: BridgeAnnotation[] }
type TabGone  = { t: 'tab-gone'; tabId: number }
type Sync     = { t: 'sync'; tabs: Omit<TabState, 't'>[] }      // após (re)conectar: substitui tudo

// Pedido/resposta (servidor → extensão → servidor), correlacionados por `id`
type Req = { t: 'req'; id: string; op: 'get' | 'highlight' | 'resolve' | 'reopen'; tabId: number; args: unknown }
type Res = { t: 'res'; id: string; ok: true; data: unknown } | { t: 'res'; id: string; ok: false; error: string }

// Keepalive (Chrome): { t: 'ping' } ↔ { t: 'pong' } a cada 20s, iniciado pela extensão.
// Encerramento pelo servidor: close code 4001 'substituída' (CONE-12), 4003 'negado'.
```

`BridgeAnnotation` = campos do `ManifestAnnotation` (sem Blob) + `resolution?` + `hasShot: boolean`. O print só viaja no `get` (data URL PNG do composto ou do original), para o `tab-state` continuar leve.

---

## Componentes

### Servidor PxA — `packages/pxa-mcp/`

Pacote npm próprio dentro do repo (workspace). Runtime: `@modelcontextprotocol/sdk`, `ws`, `zod`. Build com o Vite já instalado (`vite build --ssr src/index.ts`, saída ESM em `dist/`, `bin: pxa-mcp`), embutindo `lib/bridge-protocol.ts`.

| Arquivo | Papel |
|---|---|
| `src/index.ts` | Entrada (`#!/usr/bin/env node`): cria `Bridge` e o servidor MCP (stdio), liga as ferramentas. |
| `src/bridge.ts` | `http.createServer` + `ws` (`noServer`) em `127.0.0.1`. `GET /pxa` → `{"pxa":true,version}` (para outro servidor saber que a porta é de um PxA, CONE-02). `EADDRINUSE` → estado `busy` (+ se é PxA ou outro programa) e nova tentativa a cada 5s. Valida `Origin` no upgrade (`^(chrome|moz)-extension://`), máquina de conexão (unauth → só `probe`/`pair`; auth → `hello` com token + Origin registrada). Uma conexão autenticada por vez: a nova fecha a velha com 4001. `request(op, tabId, args, timeoutMs)` com mapa de pendentes; queda da conexão rejeita todos. `maxPayload` 32 MB. |
| `src/pairing.ts` | Código `PXA-XXXX` (alfabeto sem 0/O/1/I), 5 min, uso único, no máximo 5 tentativas erradas por código. Token = 32 bytes aleatórios em hex, comparação com `timingSafeEqual`. `TokenStore` grava `{ tokens: [{ token, origin, pairedAt }] }` (um por navegador pareado, até 5) em `~/.config/pxa/token.json` (`0600`, diretório `0700`); `PXA_CONFIG_DIR` para testes. Novo pareamento da mesma Origin substitui o token dela; outra Origin mantém os dois pareados (CONE-12; ajuste de 2026-12-02 na execução). |
| `src/registry.ts` | Estado em memória: abas (`tabId → TabState`) e índice `(origin, id) → { annotation, tabs[] }`, valendo o `tab-state` mais recente (LER-07). Limpa no `tab-gone`, no `sync` e na queda da conexão. |
| `src/tools.ts` | Ferramentas MCP (schemas `zod`), textos em PT-BR. Cada handler recebe `Bridge` + `Registry` (injeção, testável sem stdio). |

**Ferramentas MCP:**

| Ferramenta | Entrada | Saída | Requisitos |
|---|---|---|---|
| `pxa_pair` | — | Código + passo a passo ("cole em Configurações → Conexão MCP") | CONE-03 |
| `list_annotations` | `origin?`, `status?: 'aberta' \| 'resolvida'` | Texto com uma linha por anotação + JSON estruturado (`structuredContent`) | LER-01, LER-07 |
| `get_annotation` | `id`, `origin?` | Bloco markdown (mesmo do `feedback.md`) + `image` PNG | LER-02, LER-05 |
| `highlight` | `message`, `id?` ou `selector?` (+ `origin?`/`tabId?`) | `'sim' \| 'não' \| 'sem resposta' \| 'dispensado' \| 'substituído'` (timeout 2 min no servidor, 130s) | DEST-01..06 |
| `resolve_annotation` | `id`, `summary`, `origin?` | Confirmação; aplicado em todas as abas da origem | RESO-01, RESO-06, LER-07 |

Erros comuns, como texto de ferramenta com `isError: true`: sem extensão conectada (CONE-10, com o passo a passo), porta ocupada por outra sessão/programa (CONE-02), site não liberado (SITE-01), ação desligada pelo dev (CONF-03), anotação/elemento não encontrado (LER-05, DEST-05). `id` ambíguo entre origens sem `origin` → erro pedindo a origem.

### Extensão

| Arquivo | Papel | Requisitos |
|---|---|---|
| `lib/bridge-protocol.ts` (novo) | Tipos e constantes do protocolo, `isExtensionOrigin`, `normalizeOrigin` (Sites liberados). Puro. | todos |
| `lib/bridge-client.ts` (novo) | Conexão do lado da extensão, pura com `WebSocket` injetado: estados `unpaired → connecting → connected → disconnected`, backoff 1s→2s→…→30s, ping 20s, `pair(code)`, `probe()`, `disconnect()`, despacho de `req` para um handler. Emite mudanças de status. | CONE-04, 06–09, 11, 12 |
| `entrypoints/background.ts` (alterado) | Cria o `bridge-client` com o token de `storage.local` (`pxa:bridge-token`, só o background lê). Registro de abas ligadas (`pxa:bridge-state`, `pxa:bridge-gone`, `tabs.onRemoved`), `sync` ao conectar. Roteia `req` para a aba (`tabs.sendMessage`), aplica Sites liberados e "Claude pode…" **antes** de encaminhar. Resolver/reabrir → todas as abas da origem. `pxa:open-options` → `runtime.openOptionsPage()`. Mensagens da página de Configurações: status, pair, probe, disconnect. | CONE, LER, SITE-01, CONF-01/03 |
| `entrypoints/annotator.content/bridge-link.ts` (novo) | Com o modo ativo: assina o store, manda `pxa:bridge-state` (debounce 150ms, LER-03 ≤ 1s), `pxa:bridge-ping` a cada 20s (Firefox), `pxa:bridge-gone` ao desligar e no `pagehide`. Atende `get` (BridgeAnnotation + markdown + data URL), `highlight` (abre o Destaque e responde quando o dev decide), `resolve`/`reopen` (store). | LER-02..06, DEST, RESO-01 |
| `entrypoints/annotator.content/ui/ask-highlight.ts` (novo) | Destaque: moldura pixel (reaproveita o pool de `ui/boxes.ts`) piscando + balão com mensagem (máx. 280 caracteres, quebra de linha), "É esse" / "Não é", Esc → dispensado. Posição atualizada no tick (`measure()` / escrita). Some no print (já vale para tudo no host). | DEST-01..08 |
| `lib/store.ts` (alterado) | `resolve(id, summary, at)` e `reopen(id)`; `Annotation.resolution?: { summary: string; at: string }`. Persistência e notificação como as outras mudanças. | RESO-01, 03, 05, 06 |
| `ui/panel.ts`, `ui/markers.ts` (alterados) | Item Resolvido: nota riscada + resumo do Claude; ⋮ ganha "Reabrir" (só em Resolvida); Marcador com classe `pxa-marker--resolved` (esmaecido). Item "Configurações" no fim do menu de ações. | RESO-02, 03, CONF-01 |
| `ui/fun.ts`, `ui/sound.ts` (alterados) | Som `quest` (arpejo curto) e comemoração do mascote quando uma anotação vira Resolvida (não ao atualizar o resumo, nem na restauração do IndexedDB). | RESO-02, 06 |
| `lib/markdown.ts`, `lib/manifest.ts` (alterados) | Linha "**Resolvida** (data): resumo", sem emoji, no `feedback.md`; `resolution?` opcional no `pxa.json` e aceito no `parseManifest`; `schemaVersion` continua 1. | RESO-04 |
| `lib/profile.ts` (alterado) | Perfil ganha `claude: { highlight, resolve }`, `sites: string[]`, `capture: { shot, css, errors, errorWindowMs }`, `bridgePort`. `normalizeProfile` com padrões. Mesmo `ProfileStorage`, mesma fila, mesmo `onChanged`. | CONF-02/03, SITE, CAPT, CONE-01 |
| `entrypoints/annotator.content/profile-storage.ts` → `lib/profile-storage.ts` (movido) | Usado também pela página de Configurações e pelo background. | CONF-02 |
| `controller.ts`, `capture.ts`, `probe-client.ts` (alterados) | Lê `capture` do Perfil: sem print (`shot: null`), sem CSS, sem pedido de erros; janela de erros configurável (substitui `ERROR_WINDOW_MS` fixo). | CAPT-01, 02 |
| `entrypoints/options/` (novo: `index.html`, `main.ts`, `options-ui.ts`, `options-styles.ts`) | Página de Configurações: seções Conexão MCP (status, código, porta, Testar, Desconectar), Claude pode…, Sites liberados (lista + adicionar com validação), Captura, Perfil (tema, som). Estética pixel com os mesmos tokens `--pxa-*` e temas (`ui/themes.ts`). Sem Shadow DOM (é página da extensão, não injetada). | CONF-01..04, SITE, CAPT, CONE |
| `wxt.config.ts`, `scripts/check-manifest.mjs` (alterados) | `minimum_chrome_version: '116'`; `content_security_policy.extension_pages: "script-src 'self'"`; `options_ui`; permissões inalteradas. | D9 |

**Fluxo de pareamento**

```mermaid
sequenceDiagram
  participant D as Dev
  participant C as Claude
  participant S as Servidor PxA
  participant O as Configurações
  participant B as Background
  D->>C: "conecta no PxA"
  C->>S: pxa_pair
  S-->>C: PXA-4F9K (5 min)
  C-->>D: mostra o código
  D->>O: cola PXA-4F9K
  O->>B: pxa:bridge-pair
  B->>S: WS sem token: { t: pair, code }
  S-->>B: { t: paired, token } (grava token + Origin) e fecha
  B->>B: storage.local pxa:bridge-token
  B->>S: WS: { t: hello, token }
  S-->>B: { t: welcome }
  B->>S: { t: sync, tabs }
  B-->>O: status conectado
```

---

## Modelos de dados

```ts
// lib/types.ts
interface Annotation {
  // …campos atuais…
  resolution?: { summary: string; at: string } // RESO-01; ausente = aberta
}

// lib/profile.ts
interface Profile {
  version: 1
  theme: ThemeId
  sound: boolean
  lastSeenVersion?: string
  bridgePort: number                                  // padrão 7357
  claude: { highlight: boolean; resolve: boolean }    // padrão true/true
  sites: string[]                                     // origens normalizadas; [] = todas
  capture: { shot: boolean; css: boolean; errors: boolean; errorWindowMs: 30_000 | 60_000 | 300_000 }
}
```

Token **fora** do Perfil (`pxa:bridge-token`): o Perfil é lido por content scripts em qualquer site; o token só pelo background.

---

## Tratamento de erros e casos limite

- Print grande no `get`: data URL até 8 MB; acima disso, reduzir pela metade (canvas `OffscreenCanvas` no content) até caber; falha → resposta sem imagem e com aviso no texto.
- Pedido para aba que sumiu: o background responde `error` na hora; o registro do servidor é limpo pelo `tab-gone`.
- Destaque e desligar o modo / navegar: `bridge-link` responde `dispensado` antes de sair.
- Queda da conexão com pedidos pendentes: o servidor rejeita todos com "a extensão desconectou".
- Token apagado no servidor: o `hello` recebe `denied: token` → a extensão apaga o token e mostra "Não pareado — peça um código novo ao Claude".

## Segurança

- Escuta só em `127.0.0.1`. Upgrade sem `Origin` de extensão → 403 antes do WebSocket.
- Conexão sem token aceita uma única mensagem (`probe` ou `pair`) e fecha; limite de 5 erros por código; código expira em 5 min.
- Token de 256 bits, comparado em tempo constante, preso à `Origin` do pareamento.
- O servidor nunca executa nada vindo da extensão; só guarda estado e devolve ao Claude. Textos da página (notas, HTML) chegam ao Claude como **dados**: o texto da ferramenta deixa isso explícito.
- O Destaque só mostra texto (sem HTML), limitado em tamanho.

## Testes

| Camada | Onde | O quê |
|---|---|---|
| Unit servidor (`// @vitest-environment node`) | `tests/unit/mcp/*.test.ts` | `pairing` (código, expiração, tentativas, token store com dir temporário), `registry` (LER-07, limpeza), `bridge` com `ws` real em porta aleatória (Origin, unauth, hello, CONE-12, pendentes, busy/retry), `tools` com Bridge falso. |
| Unit extensão | `tests/unit/*.test.ts` | `bridge-client` com WebSocket falso (backoff, ping, pair, denied), `bridge-protocol`, `profile` (novos campos), `store` resolve/reopen, `markdown`/`manifest` com resolution, `bridge-link`, `ask-highlight`, panel/markers Resolvida, captura desligada. |
| E2E Chrome | `tests/e2e/bridge.spec.ts` | Sobe o servidor real via `StdioClientTransport` do SDK (cliente MCP de teste), `pxa_pair`, cola o código na página de Configurações, anota numa fixture, `list_annotations`, `get_annotation` com imagem, `highlight` + clique "É esse", `resolve_annotation` → item riscado, recarregar → continua. Sites liberados e Captura. |
| Manual Firefox | `manual-check.md` | Mesmo roteiro no Firefox/Zen (`web-ext` ou `about:debugging`), incluindo ficar 2 min ocioso com uma Aba ligada. |

Nomes de teste com o ID do requisito (ex.: `CONE05 recusa Origin de site`).

---

## Reuse Validation

**Componentes reusáveis identificados:**
- `entrypoints/annotator.content/profile-storage.ts` — fila ler → modificar → gravar + `onChanged` — Configurações, background, Captura.
- `lib/profile.ts` (`normalizeProfile`) — padrões dos novos campos.
- `lib/markdown.ts` (bloco por anotação) — texto do `get_annotation`.
- `lib/manifest.ts` (`ManifestAnnotation`) — base do `BridgeAnnotation`.
- `lib/export-names.ts` (`displayShot`) — qual print enviar (composto ou original).
- `ui/boxes.ts` (pool de destaque), `tick.ts` (laço medir/escrever) — Destaque.
- `ui/sound.ts`, `ui/fun.ts` (mascote) — som e comemoração do Resolver.
- `ui/themes.ts`, `ui/styles.ts` (tokens `--pxa-*`) — página de Configurações.
- `ui/panel.ts` menu ⋮ (`MenuTool`/itens) — "Configurações" e "Reabrir".
- `tests/e2e/harness.ts` — carregar a extensão no E2E.

**Padrões reusáveis identificados:**
- Mensagens tipadas em `lib/messages.ts` com `sendResponse` + `return true` (Chrome sem polyfill).
- Lógica pura em `lib/`, efeitos nos entrypoints; injeção de dependências para testar (como `createCaptureQueue`).

**Áreas exploradas SEM reuso (justificativa):**
- `createCaptureQueue` — fila de captura não serve para pedidos com id e timeout; `bridge` tem mapa de pendentes próprio.
- Janela `.pxa-window` — a página de Configurações não é injetada; usa a mesma estética, sem o componente arrastável.

**Áreas NÃO exploradas:**
- (vazio)

---

## Decisões que ficam com o agente (default)

- Porta 7357, ping 20s, backoff até 30s, debounce 150ms, timeout do Destaque 2 min.
- Formato `PXA-XXXX` do código.
- Build do servidor com Vite (sem bundler novo).
- Nome do pacote: **`pxa-mcp`** (dev, 2026-12-02).
