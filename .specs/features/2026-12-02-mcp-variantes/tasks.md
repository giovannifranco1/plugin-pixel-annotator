# Variantes do Claude — Tasks

Design: `design.md`. Toda task com lógica segue TDD (teste vermelho mostrado antes do código) e testes nomeados pelo ID. Comandos: `npm run compile`, `npm test`, `npm run test:e2e`, `npm run check:manifest`.

## Fase 1 — Base pura (paralelizável)

### T1 ✅ — `lib/css-guard.ts` [P]
- **O quê:** `checkPreviewCss` (`@import`, `url()` não-`data:`, > 20 KB, cita `pxa-root`/`data-pxa`), ignorando comentários e strings; constantes de limite de texto.
- **Onde:** `lib/css-guard.ts`, `tests/unit/css-guard.test.ts`.
- **Depende de:** —
- **Pronto quando:** casos de aceite e recusa cobertos, inclusive `url( "data:…" )`, `URL(` maiúsculo, `@IMPORT`, `\@import` escapado e `url()` dentro de comentário (não recusa).
- **Verificar:** `npx vitest run tests/unit/css-guard.test.ts`. IDs: SEGC-01, SEGC-04.

### T2 ✅ — Tipos, store e manifest [P]
- **O quê:** `VariantCount`, `Variant`, `RoundOutcome`, `VariantRound`; `Annotation.variantCount?`/`variantRounds?`; `store.setVariantCount` (mexe em `updatedAt`) e `store.addRound` (não mexe); `parseManifest` aceita/descarta.
- **Onde:** `lib/types.ts`, `lib/store.ts`, `lib/manifest.ts`, testes `store`, `persist`, `manifest`.
- **Depende de:** —
- **Pronto quando:** rodada sobrevive a persistir/recarregar (IndexedDB) e a exportar/importar; inválida descartada; sem campo = 1.
- **Verificar:** testes unit. IDs: QTDE-01, QTDE-04, HIST-01, HIST-04.

### T3 ✅ — Perfil [P]
- **O quê:** `claude.preview` (padrão `true`) e `claude.variants` (padrão 1) com normalização.
- **Onde:** `lib/profile.ts`, `tests/unit/profile.test.ts`.
- **Depende de:** —
- **Verificar:** testes unit. IDs: QTDE-02, SEGC-03.

## Fase 2 — Protocolo e export

### T4 ✅ — Markdown
- **O quê:** linha "Variantes pedidas" (N > 1) e seção `### Variantes` (rodadas, escolhida, Misturar…, CSS em bloco) no `section()` e no compacto.
- **Onde:** `lib/markdown.ts`, `tests/unit/markdown.test.ts` (snapshot onde já houver).
- **Depende de:** T2.
- **Verificar:** IDs: HIST-03, HIST-05, QTDE-03.

### T5 ✅ — Protocolo + roteador
- **O quê:** `ReqOp` `preview`/`variants`, `VARIANTS_TIMEOUT_MS`, tipos de resposta; roteador recusa com `disabled:preview`.
- **Onde:** `lib/bridge-protocol.ts`, `lib/bridge-router.ts`, testes.
- **Depende de:** T2, T3.
- **Verificar:** IDs: SEGC-03, PREV-02.

### T6 ✅ — Servidor: `preview_css` e `propose_variants`
- **O quê:** ferramentas com zod + `checkPreviewCss`, request com timeout, textos de resposta PT-BR, `list_annotations` com variantes pedidas, descrições orientando o Claude (respeitar N, não repetir recusadas), erro `disabled:preview`.
- **Onde:** `packages/pxa-mcp/src/tools.ts`, `tests/unit/mcp/tools.test.ts`.
- **Depende de:** T1, T4, T5.
- **Verificar:** testes `tests/unit/mcp/`, `npm run build:mcp`. IDs: PREV-01/02, VARI-01/03..07, QTDE-03, SEGC-01/03.

## Fase 3 — Aba (sequencial: arquivos compartilhados)

### T7 ✅ — `preview-sheet.ts`
- **O quê:** folha construída em `adoptedStyleSheets`: `show`, `clear`, `keep`, `ensure`, `kept`; nada no DOM; sai limpo.
- **Onde:** `entrypoints/annotator.content/preview-sheet.ts`, teste unit (happy-dom: se não tiver `adoptedStyleSheets`/`replaceSync`, injetar um `document` falso mínimo).
- **Depende de:** —
- **Verificar:** IDs: PREV-03, PREV-05, SEGC-02.

### T8 ✅ — Seletor de variantes
- **O quê:** `ui/variant-picker.ts` nos modos `preview` e `variants`, teclas, Misturar…, timeout, substituído/dispensado, posição fora do elemento, 390px; estilos com `--pxa-*`.
- **Onde:** `ui/variant-picker.ts`, `ui/styles.ts`, `tests/unit/variant-picker.test.ts`.
- **Depende de:** T1, T7.
- **Verificar:** IDs: PREV-01/02, VARI-01..08, SEGC-04.

### T9 ✅ — bridge-link + controller
- **O quê:** `case 'preview'`/`'variants'` (validação, `locate`, erro de elemento ausente), controller liga picker/folha, grava a Rodada, `ensure()` no tick, Prévia sai no `deactivate`, reenvio de estado.
- **Onde:** `bridge-link.ts`, `controller.ts`, `tick.ts` se preciso, testes.
- **Depende de:** T2, T5, T7, T8.
- **Verificar:** IDs: PREV-01/04/05, VARI-06, HIST-01.

### T10 ✅ — Editor de nota, Painel e Configurações
- **O quê:** seletor Variantes [1–4] no editor; Painel com resumo de rodadas, `<details>`, selo Prévia + Remover prévia (item/cabeçalho); "Pré-visualizar CSS" e "Variantes padrão" em Configurações.
- **Onde:** `ui/note-editor.ts`, `ui/panel.ts`, `entrypoints/options/options-ui.ts`, `ui/styles.ts`, testes.
- **Depende de:** T2, T3, T7, T9.
- **Verificar:** IDs: QTDE-01/02, HIST-02, PREV-05, SEGC-03.

## Fase 4 — Fechamento

### T11 ✅ — E2E
- **O quê:** em `tests/e2e/bridge.spec.ts`: página com CSP `style-src 'self'` (fixture nova); `propose_variants` com 3 variantes → alterna com teclas (computed style muda) → Escolher B → Prévia fica, Rodada no Painel, `feedback.md` com a rodada; reload tira a Prévia. `preview_css` Desfazer. CSS com `@import` recusado. "Pré-visualizar CSS" desligado recusa. Quantidade no editor chega ao `get_annotation`.
- **Depende de:** T6, T9, T10.
- **Verificar:** `npm run test:e2e`.

### T12 ✅ — Docs e checklist
- **O quê:** `manual-check.md` (Chrome + Zen, inclusive página com CSP), README do `pxa-mcp` (2 ferramentas), README raiz, `.specs/codebase` (ARCHITECTURE, STRUCTURE, TESTING, CONCERNS), STATE (spike e decisões), ROADMAP, rastreabilidade.
- **Depende de:** T11.

## Status

Todas as tasks feitas em 2026-12-02 (T1–T12). Pendente: verificação manual do dev (`manual-check.md`) e commit.

## Ordem

T1, T2, T3 em paralelo → T4 → T5 → T6 ∥ T7 → T8 → T9 → T10 → T11 → T12.
