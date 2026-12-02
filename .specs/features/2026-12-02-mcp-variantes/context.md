# Variantes do Claude (Ponte MCP, fatia 2) — Contexto e decisões

Continuação da Ponte MCP (`.specs/features/2026-12-02-ponte-mcp/`, fatia 1 já em `develop`). Ideia original no ROADMAP (M2): o Claude mostra o CSS ao vivo na página e propõe de 1 a 4 variantes; o dev alterna e escolhe ("escolha seu power-up").

## Fatiamento (dev, 2026-12-02)

- **Esta fatia:** `preview_css` + variantes 1–4 (com Misturar…).
- **Próxima fatia:** `ghost_overlay` (print antigo semitransparente sobre a página, com slider).
- **Depois:** `annotate` (quest log reverso).

Defaults do processo mantidos (os mesmos da fatia 1): grill, revisores, subagentes com TDD, /simplify, suíte completa, commit perguntando.

## Decisões do grill

| # | Decisão | Escolha do dev | Alternativas descartadas |
|---|---|---|---|
| V1 | Escopo | **`preview_css` + variantes.** `ghost_overlay` vira a fatia seguinte. | Tudo junto; só variantes. |
| V2 | Quantas variantes | **Na anotação + padrão:** seletor `[1][2][3][4]` no editor de nota; o padrão vem de Configurações → Claude pode…. O Claude lê no `get_annotation`. | Só em Configurações; só no chat. |
| V3 | Como a escolha volta | **A ferramenta espera a resposta** (como o Destaque) e devolve a variante escolhida. | Escolha salva e lida depois. |
| V4 | Misturar… | **Entra agora:** campo de texto que volta ao Claude como pedido de nova rodada. | Depois, pelo chat. |
| V5 | Depois de escolher | **A escolhida fica aplicada até recarregar** (selo "Prévia" no Painel + Remover); some no reload, quando o código de verdade entra. | Sair na hora. |
| V6 | Alcance do CSS | **Regras livres, sem `@import` e sem `url()` externo** (só `data:`). | Só declarações no seletor da anotação. |
| V7 | Histórico | **Salvo na anotação e no export:** rodadas, escolhida e rejeitadas no IndexedDB, no Painel, no `feedback.md` e no `pxa.json` (campo opcional, `schemaVersion` 1). | Só na sessão. |
| V8 | Tempo de espera | **10 minutos**, depois "sem resposta" e a prévia sai. | 5 min; sem limite. |

## Riscos para o Design (spike)

- **CSP da página e `<style>` injetado:** páginas com `style-src` restrito podem bloquear um `<style>` inserido pelo content script. Testar `document.adoptedStyleSheets` (folhas construídas não passam pelo CSP) no Chrome e no Firefox/Zen (Xray no array da página).
- **Especificidade:** o CSS do Claude compete com o da página; a prévia precisa ganhar sem `!important` em tudo (ordem no fim do documento / camada). Decidir no Design.
- **Teclas 1–4/0:** só enquanto o seletor de variantes está aberto, na captura em `window` (`captureKeys`), sem atrapalhar campos de texto da página nem o campo Misturar….
