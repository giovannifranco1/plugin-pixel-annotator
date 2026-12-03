# Variantes do Claude (Ponte MCP, fatia 2) — Checklist manual (dev)

Tudo que roda em Chromium está coberto por `npm test` e `npm run test:e2e` (`bridge.spec.ts`, inclusive a página com CSP `style-src 'self'`). Este checklist cobre o que só dá para ver à mão: o **Firefox/Zen** (o Playwright não carrega extensões no Firefox; o spike provou só a folha construída, não o fluxo completo) e o uso real com o Claude Code.

## Preparação

A mesma da fatia 1 (`.specs/features/2026-12-02-ponte-mcp/manual-check.md`): `npm run build`, `npm run build:firefox`, `npm run build:mcp`, `claude mcp add pxa …`, sessão nova do Claude Code e extensão pareada.

Página com CSP: suba o servidor de fixtures com o cabeçalho e abra `http://localhost:5174/csp.html`:

```bash
npx vite tests/e2e/fixtures --config tests/e2e/vite.fixtures.config.ts --port 5174
```

Confira no DevTools (Rede → `csp.html` → Cabeçalhos) que veio `Content-Security-Policy: style-src 'self'`.

Rode o roteiro uma vez no Chrome e uma vez no Firefox/Zen.

## Roteiro (Chrome e Firefox/Zen)

### Quantidade (QTDE-01..04)

- [ ] Configurações → Claude pode… → **Variantes padrão** = 2. Anotar um elemento: o editor abre com **Variantes [2]** marcado. Trocar para 3 e salvar.
- [ ] Pedir ao Claude "mostra a anotação N": ele diz que o dev pediu 3 variantes. "Lista as anotações": a linha traz "variantes pedidas: 3".
- [ ] Editar a anotação, trocar para 1 e salvar: o `get_annotation` deixa de citar a quantidade.

### Variantes na página com CSP (VARI-01..08, HIST-01..03, PREV-05)

- [ ] Na `csp.html`, anotar o botão Salvar com Variantes = 3 e pedir ao Claude "propõe 3 variantes para a anotação N". O Seletor abre ao lado do botão (sem cobri-lo) com os cartões A, B e C, e a variante A já aparece aplicada.
- [ ] Console da página sem violação de CSP.
- [ ] Teclas `1`, `2`, `3` trocam a variante na hora; `0` e **Original** voltam ao original. Com foco num campo de texto (Ajustar… aberto), as teclas digitam no campo.
- [ ] Arrastar o Seletor pela barra do título. Em 390px (modo responsivo) ele cabe na tela.
- [ ] **Escolher** com B ativa: o Claude recebe `escolhida: B` com o CSS. O botão continua com o estilo de B; o item do Painel mostra o selo **Prévia** e "Variantes: 1 rodada · última: escolhida B …". **Ver rodadas** lista A, B e C com o porquê.
- [ ] Exportar o `.zip`: o `feedback.md` traz `### Variantes` com a rodada, a escolhida marcada e o CSS em bloco; o `pxa.json` traz `variantRounds`. Importar esse `.zip` em outra origem: a rodada aparece no Painel.
- [ ] Recarregar a página: o botão volta ao original e o selo some. Religar o PxA: a rodada continua no item.
- [ ] Nova rodada escolhendo **Original**, outra com **Regerar** e outra com **Esc**: o Claude recebe `nenhuma`, `regerar` e `dispensado`; a página volta ao original em todas; o Painel conta as rodadas.
- [ ] Pedir uma rodada e, antes de responder, outra na mesma aba: a primeira devolve `substituído`.
- [ ] Pedir 2 variantes numa anotação com Variantes = 3: o Seletor mostra "o dev pediu 3".
- [ ] Rótulo ou porquê com `<b>html</b>` aparece como texto.

### Prévia (PREV-01..05)

- [ ] "Mostra o título em roxo, só uma prévia" (por seletor): aplica, rola até o título, janela com a mensagem. **Desfazer** tira o CSS.
- [ ] Repetir e **Manter**: o selo **Prévia** aparece no cabeçalho do Painel com o seletor; quando o Claude resolve uma anotação, o CSS e o selo saem (PREV-06).
- [ ] Repetir e **Ajustar…** com um texto: o Claude recebe `ajustar` com o texto e o CSS sai.
- [ ] Com uma Prévia mantida, desligar o PxA pelo ícone: o CSS sai da página.

### Segurança e controle (SEGC-01..04)

- [ ] Pedir ao Claude uma Prévia com `@import` ou `background: url(https://…)`: erro legível ("CSS recusado: … usa @import …"), nada muda na página. Com `url(data:…)` funciona.
- [ ] Configurações → Claude pode… → desmarcar **Pré-visualizar CSS**: o Claude responde que a ação foi desligada, para `preview_css` e `propose_variants`. Religar volta a funcionar.
- [ ] Sites liberados com outra origem: a ferramenta responde "site não liberado".
- [ ] Com uma Prévia mantida, anotar outro elemento: o print mostra a página **com** a Prévia (ela é CSS da página) e sem a UI do PxA.

### Página real e riscos conhecidos

- [ ] Num site real com CSP restritivo de `style-src` (ex.: um app seu com CSP de produção), repetir uma Prévia e uma rodada: aplica e sai limpo.
- [ ] **Risco conhecido:** página que reatribui `document.adoptedStyleSheets` (ex.: no console, `setInterval(() => document.adoptedStyleSheets = [], 100)` com uma Prévia mantida). O PxA recoloca a folha a cada quadro: a Prévia pode piscar, mas não deve sumir de vez. Anotar o comportamento no Chrome e no Zen.
- [ ] Zen/Firefox: a Prévia aplica, troca de variante e sai sem erro de "Permission denied" no console da extensão (Xray no `adoptedStyleSheets`).
