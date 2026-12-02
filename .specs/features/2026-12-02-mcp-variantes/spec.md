# Variantes do Claude (Ponte MCP, fatia 2) — Especificação

Decisões do grill em `context.md` (V1–V8).

## Problema

Com a Ponte MCP o Claude lê a anotação e mexe no código, mas o dev só vê o resultado depois do reload e só uma versão por vez. Para ajustes visuais ("esse botão está apertado", "essa cor não combina") o jeito mais rápido de decidir é ver opções na própria página e escolher.

## Objetivos

- [x] O Claude mostra CSS ao vivo na página do dev antes de editar o código (`preview_css`).
- [x] O Claude propõe de 1 a 4 variantes para uma anotação; o dev alterna ao vivo e escolhe, recusa todas ou pede uma mistura (`propose_variants`).
- [x] O dev define quantas variantes quer por anotação, com um padrão nas Configurações.
- [x] As rodadas de variantes ficam na anotação e saem no export.
- [x] Nenhuma permissão nova.

## Fora do Escopo

| Item | Motivo |
|---|---|
| `ghost_overlay` | V1: próxima fatia. |
| `annotate` (quest log reverso) | Depois. |
| Variantes de texto/atributos (`preview_dom`) | ROADMAP: só CSS no 1º corte. |
| O PxA editar o código sozinho | Quem edita é o Claude, depois da escolha. |
| CSS que carrega recursos de fora (`@import`, `url()` http/https) | V6. |

---

## Glossário

| Termo | Definição canônica | Fonte |
|---|---|---|
| Prévia | CSS do Claude aplicado ao vivo na página, só visual, até recarregar ou o dev remover. | V5 |
| Variante | Uma proposta do Claude: rótulo curto, CSS e o porquê. | ROADMAP |
| Rodada | Um pedido de variantes do Claude para uma anotação (1 a 4 variantes) e o desfecho: escolhida, nenhuma, misturar, sem resposta, dispensada ou substituída. | V7 |
| Seletor de variantes | Janela do PxA com os cartões das variantes, teclas `1`–`4`/`0`, Escolher, Nenhuma e Misturar…. | ROADMAP |
| Misturar… | Pedido em texto livre do dev para uma nova rodada ("cor do B com o espaçamento do C"). | V4 |

---

## User Stories

### P1: Quantas variantes ⭐ MVP

1. O editor de nota DEVE ter o seletor **Variantes `[1] [2] [3] [4]`**, pré-marcado com o padrão de Configurações → Claude pode… (padrão de fábrica: 1). A escolha fica na anotação e pode ser trocada ao editar. (QTDE-01) — **Substituído em 2026-12-02 (pedido do dev):** o seletor saiu do editor de nota; a quantidade vem só de Configurações → **Variantes padrão**. `variantCount` continua como campo legado opcional (pxa.json/IndexedDB antigos). Ver VARV-01 em `2026-12-02-mcp-enviar-claude/spec.md`.
2. Configurações DEVE ter **Variantes padrão** (1–4) em "Claude pode…", gravado no Perfil. (QTDE-02)
3. `get_annotation` e `list_annotations` DEVEM informar quantas variantes o dev pediu. (QTDE-03)
4. Anotação antiga ou importada sem o campo vale como 1. (QTDE-04)

### P1: Prévia de CSS (`preview_css`) ⭐ MVP

1. QUANDO o Claude chama `preview_css` com `css` e alvo (`id` de anotação ou `selector`, `origin?`, `tabId?`) e uma `message` curta ENTÃO a aba DEVE aplicar o CSS ao vivo, rolar até o elemento e abrir o Seletor de variantes com uma variante só, com os botões **Manter**, **Desfazer** e **Ajustar…** (texto). (PREV-01)
2. A ferramenta DEVE esperar a resposta por até **10 minutos** e devolver `manter`, `desfazer`, `ajustar` (com o texto), `sem resposta`, `dispensado` ou `substituído`. (PREV-02)
3. QUANDO a resposta é `manter` ENTÃO a Prévia DEVE continuar aplicada (ver PREV-05); qualquer outra resposta DEVE tirar o CSS da página. (PREV-03)
4. `preview_css` não grava nada na anotação. (PREV-04)
5. A Prévia mantida DEVE sumir ao recarregar a página, ao desligar o PxA ou pelo botão **Remover prévia** no Painel; enquanto existir, o Painel DEVE mostrar o selo **Prévia** (no item da anotação, ou no cabeçalho quando o alvo foi um seletor). (PREV-05)

### P1: Propor variantes (`propose_variants`) ⭐ MVP

1. QUANDO o Claude chama `propose_variants(id, variants[1..4], origin?)`, cada variante com `label` (até 40 caracteres), `css` e `why` (até 300) ENTÃO a aba DEVE rolar até o elemento e abrir o Seletor de variantes com um cartão por variante (A, B, C, D) mostrando rótulo e porquê, com a variante A aplicada ao vivo. (VARI-01)
2. No Seletor, teclas `1`–`4` e clique no cartão DEVEM trocar a variante aplicada na hora; `0` e o botão **Original** DEVEM mostrar a página sem CSS do Claude. As teclas só valem com o Seletor aberto e fora de campos de texto. (VARI-02)
3. **Escolher** DEVE devolver ao Claude `escolhida` com a letra, o índice, o rótulo e o CSS da variante; a escolhida fica aplicada como Prévia (PREV-05). (VARI-03)
4. **Nenhuma** DEVE devolver `nenhuma` e voltar a página ao original. (VARI-04)
5. **Misturar…** DEVE abrir um campo de texto (até 500 caracteres); ao enviar, DEVE devolver `misturar` com o texto e voltar a página ao original. (VARI-05)
6. A ferramenta DEVE esperar até **10 minutos**; sem resposta devolve `sem resposta`. Esc, fechar o Seletor, navegar, fechar a aba ou desligar o PxA devolvem `dispensado`. Um novo `preview_css`/`propose_variants` na mesma aba devolve `substituído` ao anterior. Em todos esses casos a página volta ao original. (VARI-06)
7. Se o Claude manda um número de variantes diferente do pedido pelo dev, o PxA aceita (de 1 a 4) e o Seletor mostra "o dev pediu N". (VARI-07)
8. O Seletor DEVE ser uma janela arrastável do PxA (Shadow DOM, `data-pxa-ignore`), sem cobrir o elemento quando houver espaço, e caber em 390px. (VARI-08)

### P1: Histórico de variantes ⭐ MVP

1. Cada `propose_variants` DEVE gravar uma Rodada na anotação (variantes, desfecho, texto do Misturar…, data), no IndexedDB do site como o resto da anotação. (HIST-01)
2. O Painel DEVE mostrar no item da anotação quantas rodadas houve e a escolhida da última (rótulo); o detalhe das rodadas aparece ao expandir. (HIST-02)
3. `feedback.md` DEVE listar as rodadas da anotação (variantes com rótulo, porquê e CSS em bloco de código; a escolhida marcada; o texto do Misturar…). (HIST-03)
4. `pxa.json` DEVE levar as rodadas num campo opcional; `schemaVersion` continua 1; o Importar aceita arquivo sem o campo e descarta rodada inválida. (HIST-04)
5. `get_annotation` DEVE devolver as rodadas anteriores, para o Claude não repetir variante recusada. (HIST-05)

### P1: Segurança e controle ⭐ MVP

1. O PxA DEVE recusar (erro para o Claude, nada aplicado) CSS com `@import` ou com `url()` que não seja `data:`; CSS acima de 20 KB por variante também é recusado. (SEGC-01)
2. O CSS do Claude DEVE entrar na página só como folha de estilo (nada de script, nada de atributo `style` no elemento) e sair por completo quando a Prévia acaba. (SEGC-02)
3. Configurações → Claude pode… DEVE ter **Pré-visualizar CSS** (ligado por padrão); desligado, `preview_css` e `propose_variants` respondem que a ação foi desligada. Sites liberados valem como nas outras ferramentas. (SEGC-03)
4. Rótulo, porquê e texto do Misturar… DEVEM entrar como texto, nunca HTML. (SEGC-04)

---

## Casos Limite

- Elemento da anotação não encontrado na página: a ferramenta responde que o elemento não está na página; nada é aplicado.
- Página com CSP restritivo de `style-src`: a Prévia DEVE funcionar (ver risco no `context.md`); se não der, a ferramenta responde com o erro em vez de fingir que aplicou.
- Duas Prévias mantidas na mesma aba: a mais nova substitui a anterior (uma Prévia por aba).
- Anotação Resolvida recebe `propose_variants`: permitido; a Rodada é gravada normalmente.
- Dev edita a anotação com o Seletor aberto: o Seletor continua; a quantidade nova vale para a próxima rodada.

---

## Rastreabilidade de Requisitos

| ID | Story | Fase | Status |
|---|---|---|---|
| QTDE-01..04 | Quantas variantes | Execute | Implementada (unit + E2E `bridge.spec.ts`: QTDE-03; QTDE-02/04 só unit). QTDE-01 substituído por VARV-01 (2026-12-02) |
| PREV-01..05 | Prévia de CSS | Execute | Implementada (unit + E2E) |
| VARI-01..08 | Propor variantes | Execute | Implementada (unit + E2E: VARI-01/02/03/05/07; VARI-04/06/08 só unit, 390px e Esc no `manual-check.md`) |
| HIST-01..05 | Histórico | Execute | Implementada (unit + E2E: HIST-01/02/03/05; HIST-04 só unit, Importar no `manual-check.md`) |
| SEGC-01..04 | Segurança e controle | Execute | Implementada (unit + E2E: SEGC-01/02/03; SEGC-04 só unit) |

**Cobertura:** 26 requisitos, todos mapeados nas 12 tasks de `tasks.md` e implementados. Falta a verificação manual do dev (`manual-check.md`: Firefox/Zen, página real com CSP, `adoptedStyleSheets` reatribuído).

---

## Critérios de Sucesso

- [ ] (E2E cobre na `csp.html`; falta o dev à mão, `manual-check.md`) Fluxo real no Chrome: Claude propõe 3 variantes, o dev alterna com `1`–`3`, escolhe B, a Prévia fica até o reload e a Rodada aparece no Painel e no `feedback.md`.
- [x] `npm test`, `npm run test:e2e`, `npm run compile` e `npm run check:manifest` verdes, com testes nomeados pelos IDs.
- [x] Sem permissão nova.
