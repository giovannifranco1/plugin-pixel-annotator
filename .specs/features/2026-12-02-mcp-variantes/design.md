# Variantes do Claude — Design

Spec: `spec.md` (QTDE, PREV, VARI, HIST, SEGC). Decisões: `context.md` (V1–V8). Base: Ponte MCP (`.specs/features/2026-12-02-ponte-mcp/design.md`) e janela de Configurações (`.specs/features/2026-12-02-ui-configuracoes-janela/`).

## Spike (2026-12-02) — CSS ao vivo sob CSP da página

Extensão mínima (`activeTab` + `scripting` + `storage`), content script no isolated world, 4 páginas: sem CSP, `style-src 'self'`, `default-src 'self'; style-src 'self' 'nonce-abc'` e `style-src 'none'`. Chromium 158 (Playwright) e Zen/Firefox 159 (`web-ext run`). Arquivos em scratchpad (`spike-css/`), fora do repo.

| Técnica | Chromium | Zen | A página vê? |
|---|---|---|---|
| `<style>` no `head` | aplica, troca, sai limpo nos 4 CSPs | idem | sim (MutationObserver, `styleSheets`) |
| `CSSStyleSheet` construída + `document.adoptedStyleSheets = [...old, sheet]` | aplica, troca (`replaceSync`), sai limpo nos 4 CSPs | idem, **sem** truque de Xray | só lendo `adoptedStyleSheets`; nenhum evento de DOM |
| `<link>` `data:`/blob | aplica (assíncrono, `load`) | idem | sim |
| `scripting.insertCSS` (background) | precisa de grant do host; perde para a página em especificidade igual | ganha | não |

- Nenhuma técnica de content script gerou violação de CSP: o CSP da página não vale para folhas inseridas pela extensão.
- Cascata: a folha injetada ganha da página em especificidade igual (vem depois) e o `!important` dela ganha do `!important` da página. **`@layer` perde** para CSS da página fora de camada: não usar.

**Escolha:** folha construída em `adoptedStyleSheets` (síncrona, troca com um `replaceSync`, nenhum nó no DOM). Mitigação do risco de a página reatribuir `adoptedStyleSheets`: ao aplicar e a cada tick do laço por frame (barato: `includes` num array curto), se a folha sumiu, ela é recolocada no fim. `insertCSS` descartado (background, grant, `removeCSS` com a string exata, cascata diferente por navegador).

---

## Visão Geral

```mermaid
graph LR
  CC[Claude Code] -- preview_css / propose_variants --> S[Servidor PxA tools.ts]
  S -- req op preview / variants --> BG[Roteador no background]
  BG -- filtros: Sites liberados, Pré-visualizar CSS --> CS[bridge-link na aba]
  CS --> VP[ui/variant-picker.ts<br/>Seletor de variantes]
  VP --> PV[preview-sheet.ts<br/>folha em adoptedStyleSheets]
  VP -- Rodada --> ST[store.addRound]
  ST --> PN[Painel / feedback.md / pxa.json]
```

Mesmo caminho do Destaque (`highlight`): a ferramenta espera a resposta; o servidor manda `req`, o roteador filtra, a aba abre a UI e responde quando o dev decide.

---

## Componentes

| Onde | O quê | IDs |
|---|---|---|
| `lib/css-guard.ts` (novo, puro, usado na extensão **e** no servidor) | `checkPreviewCss(css): { ok: true } \| { ok: false; reason: 'import' \| 'url' \| 'size' }`. Remove comentários e strings antes de procurar `@import`/`url(`; `url()` só com `data:`. Limite 20 KB (bytes UTF-8). Limites de texto: `LABEL_MAX = 40`, `WHY_MAX = 300`, `MIX_MAX = 500`, `MESSAGE_MAX = 500`. | SEGC-01, SEGC-04 |
| `lib/types.ts` | `VariantCount = 1\|2\|3\|4`; `Variant { label; why; css }`; `RoundOutcome = { kind: 'escolhida'; index } \| { kind: 'nenhuma' } \| { kind: 'misturar'; text } \| { kind: 'sem resposta' \| 'dispensado' \| 'substituído' }`; `VariantRound { at; requested; variants; outcome }`. `Annotation.variantCount?` (ausente = 1) e `variantRounds?`. | QTDE-01/04, HIST-01 |
| `lib/store.ts` | `update(id, { variantCount })` (é edição do dev: mexe em `updatedAt`; `undefined` tira o campo); `addRound(id, round)` (ação do Claude: **não** mexe em `updatedAt`, como `resolve`). | QTDE-01, HIST-01 |
| `lib/manifest.ts` | Aceita `variantCount` 1–4 e `variantRounds` válidas; descarta o inválido sem derrubar a anotação. `schemaVersion` 1. | HIST-04, QTDE-04 |
| `lib/markdown.ts` | Linha `**Variantes pedidas:** N` quando N > 1; seção `### Variantes` com cada Rodada: data, desfecho, cartões `A — rótulo: porquê` + CSS em bloco ```` ```css ````, escolhida marcada `(escolhida)`, texto do Misturar… em citação. O `section()` já é o que o `get_annotation` devolve, então o Claude recebe as rodadas (HIST-05). | HIST-03, HIST-05, QTDE-03 |
| `lib/profile.ts` | `claude.preview: boolean` (padrão `true`) e `claude.variants: VariantCount` (padrão 4, revisto; antes 1), com normalização. | QTDE-02, SEGC-03 |
| `lib/bridge-protocol.ts` | `ReqOp` += `'preview' \| 'variants'`; `VARIANTS_TIMEOUT_MS = 600_000`; `PreviewAnswer = 'manter' \| 'desfazer' \| { ajustar: string } \| 'sem resposta' \| 'dispensado' \| 'substituído'`; `VariantsAnswer` = `RoundOutcome` (o servidor tira rótulo e CSS da escolhida de `args.variants[index]`). `BridgeAnnotation` não leva `variantRounds` (o `get` as leva no markdown). | PREV-02, VARI-03..06 |
| `lib/bridge-router.ts` | `preview`/`variants` com `claude.preview` desligado → `disabled:preview`. Sites liberados como hoje. | SEGC-03 |
| `entrypoints/annotator.content/preview-sheet.ts` (novo) | Uma folha por aba: `show(css)` (cria/`replaceSync`), `clear()`, `keep(label, target)` (vira Prévia mantida), `ensure()` (recoloca se a página tirou; chamado no tick), `kept()` + `onChange()` para o Painel (redesenha quando a Prévia mantida muda). Sem `@layer`. Some no `deactivate` do controller. | PREV-01/03/05, SEGC-02 |
| `entrypoints/annotator.content/ui/variant-picker.ts` (novo) | Janela `.pxa-window` arrastável (`makeDraggable`), posicionada fora do retângulo do elemento quando cabe. Modo `preview` (1 cartão; Manter, Desfazer, Ajustar…) e modo `variants` (cartões A–D com rótulo/porquê como texto, Original, Escolher, Nenhuma, Misturar…, "o dev pediu N"). Teclas `1`–`4`/`0`/Enter/Esc via `captureKeys`, ignoradas com foco em campo de texto. Timeout 10 min; `substituído` quando abre outro; `dispensado` em Esc/fechar/`pagehide`/desligar. Mesma estrutura do `ask-highlight.ts` (promise única, `dismiss`). | PREV-01/02, VARI-01..08 |
| `entrypoints/annotator.content/bridge-link.ts` | `case 'preview'` e `case 'variants'`: valida args (alvo, `checkPreviewCss` em cada CSS, limites), resolve o elemento (`locate`) e chama `deps.onPreview`/`deps.onVariants`. Elemento ausente → erro `not-found-element`. | PREV-01, VARI-01, SEGC-01 |
| `entrypoints/annotator.content/controller.ts` | Liga picker + preview-sheet; ao fim de `variants`, grava a Rodada (`store.addRound`); `ensure()` no tick; Prévia sai no `deactivate`. | HIST-01, PREV-05 |
| `ui/note-editor.ts` | Seletor segmentado **Variantes [1][2][3][4]** (botões pixel, `aria-pressed`), valor inicial da anotação ou do Perfil. | QTDE-01 |
| `ui/panel.ts` | Item: `Variantes: N rodadas · escolhida B "rótulo"` + `<details>` com as rodadas (texto); selo **Prévia** + **Remover prévia** no item (alvo = anotação) ou no cabeçalho (alvo = seletor). | HIST-02, PREV-05 |
| `entrypoints/options/options-ui.ts` | Em "Claude pode…": checkbox **Pré-visualizar CSS** e select **Variantes padrão** (1–4). Vale na página de opções e na janela. | QTDE-02, SEGC-03 |
| `packages/pxa-mcp/src/tools.ts` | `preview_css({ css, message, id?, selector?, origin?, tabId? })` e `propose_variants({ id, variants[1..4]{label, css, why}, origin? })` com zod (limites do `css-guard`) e `checkPreviewCss` antes de mandar (erro claro ao Claude). Request com `VARIANTS_TIMEOUT_MS + 10s`. Resposta em PT-BR: o que o dev escolheu e o CSS a levar para o código; Misturar… com o pedido literal marcado como dado do dev. `list_annotations` mostra "variantes pedidas". Descrição das ferramentas orienta o Claude a respeitar `variantCount` e a não repetir variantes recusadas. | PREV, VARI, QTDE-03 |

---

## Fluxo `propose_variants`

1. Claude → `propose_variants(id, [A, B, C])`. Servidor valida (zod + `css-guard`), acha a aba (`registry.find` → `item.tabId`), manda `req op: 'variants'`.
2. Roteador: aba ligada? origem liberada? `claude.preview`? → `tabs.send`.
3. `bridge-link`: valida de novo, `locate(annotation)` → elemento. Abre o picker; a página rola até o elemento; A aplicada (`preview-sheet.show`).
4. Dev alterna (1–4/0). Escolher → `preview-sheet.keep('B', id)`; resposta `{ kind: 'escolhida', index: 1 }`; o servidor monta letra, rótulo e CSS a partir dos próprios args. Nenhuma/Misturar/timeout/Esc → `clear()`.
5. Controller grava a Rodada com o desfecho; o store espelha no IndexedDB; `bridge-link` reenvia o estado (debounce) e o Painel atualiza.
6. Servidor devolve ao Claude o texto do desfecho.

`preview_css` é o mesmo caminho com um cartão e sem Rodada.

---

## Decisões de design

| Decisão | Por quê |
|---|---|
| Validar o CSS no servidor **e** na aba | Servidor: erro rápido e claro ao Claude. Aba: a regra vale mesmo se outro cliente falar com a Ponte. |
| Rodada gravada pela aba, não pelo servidor | O servidor só guarda memória (D4 da Ponte); o dono da anotação é o store da aba. |
| `addRound` não mexe em `updatedAt` | Mesma regra do `resolve`: ação do Claude não conta como edição do dev. |
| Uma Prévia por aba | Simples de remover e de mostrar no Painel; spec: a nova substitui. |
| Sem `@layer` | Spike: camada perde para CSS da página fora de camada. |
| Sem permissão nova | Spike: folha construída funciona sob qualquer CSP com o que já temos. |

## Riscos

- Página que reatribui `adoptedStyleSheets` em loop (frameworks de CSS-in-JS com shadow roots não mexem no do `document`, mas um script pode): o `ensure()` recoloca a cada frame; se brigar, a Prévia pisca. Aceito.
- CSS do Claude pode esconder a UI do PxA? Não: a UI vive no Shadow DOM, a folha é do `document`. Regras em `pxa-root` (o host) poderiam escondê-lo: o `css-guard` recusa CSS que cite `pxa-root` ou `data-pxa`.
- Firefox: spike cobriu a técnica; o fluxo completo entra no `manual-check.md`.
