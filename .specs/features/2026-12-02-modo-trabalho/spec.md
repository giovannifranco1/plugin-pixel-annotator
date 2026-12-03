# Modo de trabalho no Painel — Especificação

> Escopo **Medium**. Pedido do dev em 2026-12-02, ainda na branch `feature/mcp-enviar-claude` (não mergeada). Revê ENVI-01/02 e CONX-01 de `2026-12-02-mcp-enviar-claude/spec.md`.

## Problema

O botão Mandar pro Claude, o scanner e o indicador de conexão aparecem para todo mundo. Quem só anota e copia o markdown não precisa deles. Além disso, o ícone de envio (seta) ficou feio e a tomada não lembra o Claude.

## Decisões do dev

| # | Decisão |
|---|---|
| M1 | Seletor **Modo** no Painel, na barra do Tema. Copiar continua como hoje; o modo do Claude acrescenta os botões de envio, o scanner e o indicador. |
| M2 | Revisto no mesmo dia: só **dois** modos, **Copiar** e **Claude MCP**. O Modo de envio sai de Configurações; o Claude MCP manda pelo canal e o "copiar pedido" vira o botão do aviso (reserva quando o canal não chega ou a Ponte caiu). |
| M3 | Ícone de envio: **brilho** (duas estrelas de quatro pontas, o ícone de "gerar"). Revisto em 2026-12-02: o envio do item virou a seta ➤ (rodapé só texto) e o brilho rosa passou para Gerar variantes (GERA-01..03, spec `mcp-variantes`). |
| M5 | Revisto a pedido do dev: rodapé do Claude MCP só com Limpar tudo e Enviar pro Claude; Tema e Modo lado a lado; mascote em 1× (18×10); explicação do canal em tooltip; **Variantes padrão = 4**. |
| M6 | Revisto a pedido do dev: Tema sai da barra do Painel (fica só em Configurações); ponto **vermelho** quando não há conexão; no Copiar, botão de copiar só uma anotação (ícone de prancheta). |
| M4 | Indicador de conexão: **mascote oficial do Claude Code** em pixel, com ponto verde (conectado) ou amarelo (qualquer outro estado). Decisão do dev ciente do risco de marca (ver Riscos). |

## Critérios de aceite

1. A barra do Painel abaixo do cabeçalho DEVE ter o seletor **Modo** (`<select>` com rótulo "Modo") e o botão de som, **sem** o seletor de Tema (só em Configurações, TEMA-02), com **Copiar** (padrão) e **Claude MCP**. Gravado no Perfil (`workMode: 'markdown' | 'claude'`, substitui `sendMode`; valor desconhecido ou ausente = `markdown`). Vale para as outras abas. Cabe em 390px. (MODO-01)
2. No modo **Copiar** o Painel DEVE ficar como antes da Ponte: rodapé `Limpar tudo · Copiar markdown`, sem botão de envio por item (no lugar dele, o botão de copiar só a anotação, COPI-01), sem indicador de conexão no cabeçalho, sem scanner nem selo "Claude perguntou" (nem no elemento, nem no item). A Ponte continua funcionando: o Claude pode chamar as ferramentas e o Destaque e o Seletor de variantes abrem quando ele pede. (MODO-02)
3. No modo **Claude MCP**: botão de envio em cada item, indicador no cabeçalho e scanner, como em SCAN-01..06 e CONX-01. O rodapé DEVE ter só **Limpar tudo** e **Enviar pro Claude** (botão principal com o brilho e o texto, `title` "Enviar as anotações abertas pro Claude", só as não Resolvidas, desabilitado sem nenhuma aberta), **sem Copiar markdown** (revisto a pedido do dev). O botão manda pela Ponte (ENVI-04); o aviso do envio (enviado ou Ponte desconectada) tem **Copiar pedido**, que copia o pedido em PT-BR (ENVI-03). (MODO-03)
4. Trocar para Copiar com scanner ou "Claude perguntou" na tela DEVE escondê-los; voltar para o Claude MCP mostra o que ainda estiver valendo (o prazo de 10 min continua correndo). (MODO-04)
5. Configurações → Conexão MCP NÃO DEVE ter mais o "Modo de envio"; DEVE mostrar só o título **Canal do Claude Code**, um ícone de ajuda **?** (focável, `aria-label` "Ajuda: canal do Claude Code") com um balão próprio (`role=tooltip`, ligado por `aria-describedby`) que aparece na hora ao passar o mouse ou focar pelo teclado, na página e na janela do Painel, com a explicação: modo Claude MCP, prévia de pesquisa, aviso em tela cheia, Team/Enterprise, Copiar pedido. Revisto: o `title` nativo demorava e não aparecia na janela do Painel e o comando `claude --dangerously-load-development-channels server:pxa`. Revisto de novo em 2026-12-02 por CONE-05. (MODO-05)
5a. Com a caixa de entrada da sessão (INBX-01) e o `/pxa:connect` (CONE-06), a Conexão MCP mostra **uma instrução só**, e só enquanto não pareado (dentro do bloco de pareamento): "Abra o Claude Code e digite: `/pxa:connect`" + o **?** (`aria-label` "Ajuda: como conectar ao Claude Code"), cujo balão explica, em frases curtas, uma ideia por bloco (`.pxa-tip-line`), o código do Parear, a entrega na sessão, o `accept` em "Messages from your other sessions", `/pxa:connect 7400` para outra porta e o Copiar pedido. A flag do canal não aparece na UI. Selects das Configurações e do Painel com seta própria e folga à direita; ? 18×18 centralizado. Em Claude pode…, uma permissão por linha (`pxa-checks--stack`). (CONE-05)
6. O ícone de envio (item e rodapé) DEVE ser o **brilho** em pixel art: uma estrela grande e uma pequena de quatro pontas, na cor do texto do botão (acompanha o tema). Títulos e `aria-label` iguais aos de hoje. (MODO-06)
7. O indicador do cabeçalho DEVE ser o **mascote do Claude Code** em pixel art (laranja `#d97757`, olhos vazados), com um **ponto** no canto: **verde** com a Ponte conectada ("Conectado ao Claude"); **amarelo** enquanto conecta ("Conectando ao Claude…"); **vermelho** sem conexão: esperando nova tentativa ("Sem conexão com o Claude — tentando de novo"), substituída ou versões diferentes ("Ponte desconectada — veja Configurações") e sem pareamento ("Ponte não pareada — veja Configurações"). No Claude MCP o mascote aparece sempre (revisto: antes sumia sem pareamento). Clicar abre a janela de Configurações. Substitui a tomada (CONX-01 revisto). (MODO-07)

8. No modo **Copiar** cada anotação DEVE ter, antes do ⋮, um botão com o ícone de **prancheta** em pixel art (`title` "Copiar o markdown desta anotação", `aria-label` "Copiar a anotação N") que copia o markdown compacto **só daquela anotação** (cabeçalho "1 ajuste visual") e mostra o aviso "Anotação N copiada". Falha no clipboard: o mesmo aviso do Copiar markdown. No Claude MCP o botão dá lugar ao de envio. (COPI-01)

## Desenho dos ícones (referência)

Mascote, 18×5, a partir da arte do terminal do Claude Code (`▐▛███▜▌ / ▝▜█████▛▘ / ▘▘ ▝▝`), `C` = laranja:

```
...CCCCCCCCCCCC...
...CC.CCCCCC.CC...
.CCCCCCCCCCCCCCCC.
...CCCCCCCCCCCC...
....C.C....C.C....
```

## Fora do escopo

- Esconder ou desligar a Ponte no modo Markdown (a conexão e as ferramentas seguem iguais).
- Mudar o comportamento do envio, do scanner ou do `set_status`.

## Riscos

- O mascote do Claude Code é marca da Anthropic. O dev decidiu usar a arte oficial; antes de publicar a extensão nas lojas, conferir as regras de marca da Anthropic. Trocar o desenho depois é só a grade em `ui/icons.ts`.

## Rastreabilidade

| ID | Status | Onde |
|---|---|---|
| MODO-01 | Verified (unit + E2E) | `lib/profile.ts` (`workMode`), `ui/fun.ts` (seletor Modo, sem Tema); unit `profile.test.ts`, `fun.test.ts`, `settings-window.test.ts`; E2E `bridge.spec.ts` (`chooseMode`), `fun.spec.ts` (`chooseTheme` pelas Configurações) |
| MODO-02 | Verified (unit + E2E) | `ui/panel.ts` (`setClaudeMode`); unit `panel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` (ENVI-03, CONX-01) |
| MODO-03 | Verified (unit + E2E) | `controller.ts` (`sendToClaude`); unit `controller.test.ts`; E2E `bridge.spec.ts` (ENVI-03, ENVI-04) |
| MODO-04 | Verified (unit) | `ui/scanner.ts` (`setHidden`), `ui/panel.ts`; unit `scanner.test.ts`, `panel.test.ts`, `controller.test.ts` |
| MODO-05 | Verified (unit + E2E) | `entrypoints/options/options-ui.ts`, `ui/settings-styles.ts` (`.pxa-tip`); unit `options-ui.test.ts`; E2E `bridge.spec.ts` (tooltip do ?) |
| MODO-06 | Verified (unit) | `ui/icons.ts` (`SPARKLE`); unit `icons.test.ts`, `panel.test.ts` |
| MODO-07 | Verified (unit + E2E) | `ui/icons.ts` (`CLAUDE_MASCOT`), `ui/panel.ts` (`drawConx`), `ui/styles.ts` (`.pxa-conx-dot`); unit `icons.test.ts`, `panel.test.ts`; E2E `bridge.spec.ts` (CONX-01, ponto vermelho) |
| COPI-01 | Verified (unit + E2E) | `ui/icons.ts` (`CLIPBOARD`), `ui/panel.ts` (`.pxa-item-copy`), `exporter.ts` (`copyMarkdown` com `ids`); unit `panel.test.ts`, `exporter.test.ts`, `icons.test.ts`; E2E `export.spec.ts` |
