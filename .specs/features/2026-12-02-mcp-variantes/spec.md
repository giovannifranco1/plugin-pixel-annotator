# Variantes do Claude (Ponte MCP, fatia 2) — Especificação

Decisões do grill em `context.md` (V1–V8).

## Problema

Com a Ponte MCP o Claude lê a anotação e mexe no código, mas o dev só vê o resultado depois do reload e só uma versão por vez. Para ajustes visuais ("esse botão está apertado", "essa cor não combina") o jeito mais rápido de decidir é ver opções na própria página e escolher.

## Objetivos

- [x] O Claude mostra CSS ao vivo na página do dev antes de editar o código (`preview_css`).
- [x] O Claude propõe de 1 a 4 variantes para uma anotação; o dev alterna ao vivo e escolhe, recusa todas ou pede outras (`propose_variants`).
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
| Rodada | Um pedido de variantes do Claude para uma anotação (1 a 4 variantes) e o desfecho: escolhida, nenhuma, regerar, sem resposta, dispensada ou substituída. | V7 |
| Seletor de variantes | Janela do PxA com os cartões das variantes, teclas `1`–`4`/`0`, Original, Regerar, Cancelar e Escolher. | ROADMAP |

---

## User Stories

### P1: Quantas variantes ⭐ MVP

1. O editor de nota DEVE ter o seletor **Variantes `[1] [2] [3] [4]`**, pré-marcado com o padrão de Configurações → Claude pode… (padrão de fábrica: 1). A escolha fica na anotação e pode ser trocada ao editar. (QTDE-01) — **Substituído em 2026-12-02 (pedido do dev):** o seletor saiu do editor de nota; a quantidade vem só de Configurações → **Variantes padrão**. `variantCount` continua como campo legado opcional (pxa.json/IndexedDB antigos). Ver VARV-01 em `2026-12-02-mcp-enviar-claude/spec.md`.
2. Configurações DEVE ter **Variantes padrão** (1–4) em "Claude pode…", gravado no Perfil. Padrão de fábrica: **4** (revisto em 2026-12-02 a pedido do dev; antes 1). (QTDE-02)
3. `get_annotation` e `list_annotations` DEVEM informar quantas variantes o dev pediu. (QTDE-03)
4. Anotação antiga ou importada sem o campo vale como 1. (QTDE-04)

### P1: Prévia de CSS (`preview_css`) ⭐ MVP

1. QUANDO o Claude chama `preview_css` com `css` e alvo (`id` de anotação ou `selector`, `origin?`, `tabId?`) e uma `message` curta ENTÃO a aba DEVE aplicar o CSS ao vivo, rolar até o elemento e abrir o Seletor de variantes com uma variante só, com os botões **Manter**, **Desfazer** e **Ajustar…** (texto). (PREV-01)
2. A ferramenta DEVE esperar a resposta por até **10 minutos** e devolver `manter`, `desfazer`, `ajustar` (com o texto), `sem resposta`, `dispensado` ou `substituído`. (PREV-02)
3. QUANDO a resposta é `manter` ENTÃO a Prévia DEVE continuar aplicada (ver PREV-05); qualquer outra resposta DEVE tirar o CSS da página. (PREV-03)
4. `preview_css` não grava nada na anotação. (PREV-04)
5. A Prévia mantida DEVE sumir ao recarregar a página, ao desligar o PxA ou pelo botão **Remover prévia** no Painel; enquanto existir, o Painel DEVE mostrar o selo **Prévia** (no item da anotação, ou no cabeçalho quando o alvo foi um seletor). (PREV-05)
6. Revisto a pedido do dev ("Prévia, prévia e Remover prévia" poluía): o Painel mostra **só o selo Prévia** (o rótulo/seletor vai no `title`), sem botão. A Prévia mantida sai sozinha quando o Claude resolve a anotação dela (a mudança entrou no código), quando a anotação some, ou, se a Prévia é só de seletor, quando o Claude resolve qualquer anotação; recarregar e desligar continuam tirando. Revê o botão do PREV-05. (PREV-06)
7. Pedido do dev: na janela da Prévia, **Desfazer** virou **Cancelar** (à esquerda, com Ajustar… ao lado) e **Manter** virou **OK** (no canto direito, botão principal). A resposta ao Claude continua `manter`/`desfazer`. (PREV-07)

### P1: Propor variantes (`propose_variants`) ⭐ MVP

1. QUANDO o Claude chama `propose_variants(id, variants[1..4], origin?)`, cada variante com `label` (até 40 caracteres), `css` e `why` (até 300) ENTÃO a aba DEVE rolar até o elemento e abrir o Seletor de variantes com um cartão por variante (A, B, C, D) mostrando rótulo e porquê, com a variante A aplicada ao vivo. (VARI-01)
2. No Seletor, teclas `1`–`4` e clique no cartão DEVEM trocar a variante aplicada na hora; `0` e o botão **Original** DEVEM mostrar a página sem CSS do Claude. As teclas só valem com o Seletor aberto e fora de campos de texto. (VARI-02)
3. **Escolher** DEVE devolver ao Claude `escolhida` com a letra, o índice, o rótulo e o CSS da variante; a escolhida fica aplicada como Prévia (PREV-05). (VARI-03)
4. **Nenhuma** DEVE devolver `nenhuma` e voltar a página ao original. (VARI-04)
5. ~~**Misturar…** DEVE abrir um campo de texto (até 500 caracteres); ao enviar, DEVE devolver `misturar` com o texto e voltar a página ao original.~~ Revogado por VARI-09. (VARI-05)
6. A ferramenta DEVE esperar até **10 minutos**; sem resposta devolve `sem resposta`. Esc, fechar o Seletor, navegar, fechar a aba ou desligar o PxA devolvem `dispensado`. Um novo `preview_css`/`propose_variants` na mesma aba devolve `substituído` ao anterior. Em todos esses casos a página volta ao original. (VARI-06)
7. Se o Claude manda um número de variantes diferente do pedido pelo dev, o PxA aceita (de 1 a 4) e o Seletor mostra "o dev pediu N". (VARI-07)
8. O Seletor DEVE ser uma janela arrastável do PxA (Shadow DOM, `data-pxa-ignore`), sem cobrir o elemento quando houver espaço, e caber em 390px. (VARI-08)

### P1: Histórico de variantes ⭐ MVP

1. Cada `propose_variants` DEVE gravar uma Rodada na anotação (variantes, desfecho, data), no IndexedDB do site como o resto da anotação. (HIST-01)
2. O Painel DEVE mostrar no item da anotação quantas rodadas houve e a escolhida da última (rótulo); o detalhe das rodadas aparece ao expandir. (HIST-02)
3. `feedback.md` DEVE listar as rodadas da anotação (variantes com rótulo, porquê e CSS em bloco de código; a escolhida marcada). (HIST-03)
4. `pxa.json` DEVE levar as rodadas num campo opcional; `schemaVersion` continua 1; o Importar aceita arquivo sem o campo e descarta rodada inválida. (HIST-04)
5. `get_annotation` DEVE devolver as rodadas anteriores, para o Claude não repetir variante recusada. (HIST-05)

### P1: Segurança e controle ⭐ MVP

1. O PxA DEVE recusar (erro para o Claude, nada aplicado) CSS com `@import` ou com `url()` que não seja `data:`; CSS acima de 20 KB por variante também é recusado. (SEGC-01)
2. O CSS do Claude DEVE entrar na página só como folha de estilo (nada de script, nada de atributo `style` no elemento) e sair por completo quando a Prévia acaba. (SEGC-02)
3. Configurações → Claude pode… DEVE ter **Pré-visualizar CSS** (ligado por padrão); desligado, `preview_css` e `propose_variants` respondem que a ação foi desligada. Sites liberados valem como nas outras ferramentas. (SEGC-03)
4. Rótulo e porquê DEVEM entrar como texto, nunca HTML. (SEGC-04)

### Revisão de 2026-12-02 (pedido do dev): recomendada, largura, confirmação e Regerar

1. `propose_variants` DEVE aceitar `recommended` (opcional, inteiro, 0 = A, dentro da lista; fora disso a ferramenta falha e a aba responde `bad-args`). No Seletor, o cartão recomendado ganha o selo **Recomendado** (texto, canto superior direito; `aria-label` "B: rótulo (recomendada pelo Claude)") e já abre aplicado no lugar da A. Escolher a recomendada acrescenta "(a que você recomendou)" à resposta. (RECO-01)
2. O Seletor DEVE ter 560px de largura (limitado a `100vw - 24px`) com cartões de no mínimo 200px: duas colunas no desktop, uma em 390px. (RECO-02)
3. Toda saída do Seletor (Escolher, Enter, Nenhuma, Enviar do Misturar…, Regerar, × e Esc) DEVE pedir confirmação no próprio Seletor: a pergunta ("Escolher B — "rótulo"?", "Recusar todas as variantes?", "Mandar o pedido de mistura?", "Pedir N variantes novas ao Claude?", "Fechar sem escolher?"), o aviso "Não dá para voltar a esta tela." e **Confirmar** / **Voltar**. Enter confirma; Esc e Voltar voltam aos cartões com a mesma variante aplicada; as teclas de troca ficam paradas enquanto confirma. Sem resposta, pagehide e desligar o PxA continuam fechando sem perguntar. (SAIR-01)
4. O Seletor DEVE ter **Regerar**: depois de confirmado, devolve `regerar` ao Claude (que deve propor de novo a quantidade pedida, sem repetir estas), volta a página ao original e grava a Rodada com o desfecho "pediu outras". (REGE-01)
4a. Revisão do dev (2026-12-02): o rodapé do Seletor tem só **Original**, **Regerar**, **Cancelar** e **Escolher** (à direita), sem campo de texto. Original mostra a página sem o CSS (como `0`); Escolher com Original selecionado pergunta "Ficar com o original?" e devolve `nenhuma` (rótulo "ficou com o original"); Cancelar é o mesmo que × e Esc (`dispensado`). Nenhuma e Misturar… saem da UI. Revê VARI-04 e VARI-05. (VARI-08)
4b. Pedido do dev (2026-12-03, "não tem misturar"): o desfecho `misturar` sai de vez (tipo, validação do `pxa.json`, `feedback.md`, histórico no Painel e resposta do `propose_variants`). Uma rodada antiga com `misturar` no `pxa.json` é descartada ao importar, sem derrubar a anotação. Revoga VARI-05. (VARI-09)
5. Regerar devolve a vez ao Claude: o scanner DEVE voltar a varrer ("Claude gerando N variantes…") assim que o dev confirma, até a próxima rodada abrir ou o limite de 10 min. (REGE-02)
6. A recomendada DEVE ser sempre a **A**, com o selo: o servidor põe a variante de `recommended` no topo (as outras na ordem relativa) e manda `recommended: 0`; sem `recommended`, a A é a recomendada. As letras e o rótulo da resposta `escolhida` são os que o dev viu. Revê RECO-01 (selo em qualquer posição). (RECO-03)

### Revisão de 2026-12-02 (pedido do dev): várias anotações com variantes de uma vez

Problema visto na sessão real: com várias anotações enviadas, o Claude chamava `propose_variants` uma por vez e parava para perguntar depois de um `dispensado`; um pedido novo também substituía o Seletor aberto (`substituído`).

1. Um `propose_variants` com outro Seletor de variantes aberto DEVE entrar numa fila na aba, sem substituir o aberto; o próximo abre quando o atual termina (escolha, original, Regerar ou Cancelar). O cabeçalho mostra "1 de N" quando há mais de um no lote, e o título traz o número da anotação ("Escolha seu power-up · #35"). As anotações na fila ficam com a moldura parada do scanner e o selo **Variantes na fila**; o `parado` só vai ao Claude quando o Seletor da anotação abre de fato. (FILA-01)
2. O prazo de 10 min de cada rodada DEVE contar a partir de quando ela aparece, não de quando entrou na fila; no servidor, o pedido `propose_variants` à extensão espera até 60 min. (FILA-02)
3. Desligar o PxA (ou fechar a aba) DEVE responder `dispensado` ao Seletor aberto e a todos da fila. (FILA-03)
4. Uma Prévia (`preview_css`) continua substituindo o que estiver aberto, como antes; a fila de variantes segue depois dela. (FILA-04)
5. O pedido do "Mandar pro Claude" DEVE marcar cada anotação com variantes pedidas (`#1 (id: …, variantes: 4)`) e mandar o Claude chamar `propose_variants` para todas (pode ser de uma vez), seguindo com as outras quando uma voltar `nenhuma` ou `dispensado`, sem parar para perguntar. A mesma regra vai nas instruções do servidor e na descrição de `propose_variants`. (FILA-05)

### Revisão de 2026-12-02 (pedido do dev): Gerar variantes por anotação

1. Cada anotação DEVE ter **Gerar variantes** no ⋮ (só no modo Claude MCP, `menuitemcheckbox` com o check à direita). Ligado, a anotação pede as **Variantes padrão** do Perfil e o **brilho rosa** (estrela grande e pequena, `#ff3e7f`) aparece na linha, antes do envio; clicar nele desliga. Desligado, nada aparece na linha e a anotação vai como pedido comum (quantidade 1: o Claude corrige direto, sem `propose_variants`). Anotações novas começam desligadas. Fica no `variantCount` da anotação (> 1 = ligado; a quantidade efetiva é sempre a do Perfil, então mudar Variantes padrão vale para as ligadas). **Variantes padrão** passa a ser 2–4 (padrão 4; um 1 gravado antes volta a 4). Sem pedido do dev, o Seletor não mostra "o dev pediu" e Regerar pede outras tantas quanto as recebidas. Revê VARV-01 (o padrão valia para toda anotação) e QTDE-02. (GERA-01)
2. O botão **Mandar pro Claude** do item DEVE usar a **seta cheia com entalhe** (➤) em pixel art, na cor do texto do botão; o **Enviar pro Claude** do rodapé fica só com o texto. O brilho fica só para Gerar variantes. Revê MODO-06. (GERA-02)
3. No modo Claude MCP, o editor de nota DEVE ter o brilho no canto superior direito do campo de texto: apagado (cinza) desligado, rosa ligado, `aria-pressed`. Ligado ao salvar, a anotação nasce pedindo variantes; na edição ele abre como a anotação está e liga/desliga ao salvar. No modo Copiar não aparece. (GERA-03)
4. Variantes pedidas são **obrigatórias** para o Claude: o pedido do Mandar pro Claude lista as anotações com variantes e traz a REGRA OBRIGATÓRIA (`QUEUE_RULE`, também nas instruções do servidor e na descrição de `propose_variants`): para cada uma, sem exceção, `get_annotation` e `propose_variants` com exatamente N variantes **antes** de mexer no código; proibido editar o código dela antes de o dev escolher; proibido parar para perguntar (falta de contexto: decide e cobre as alternativas nas variantes); as variantes vêm antes das anotações sem variantes; escolhida → código + `resolve_annotation`, regerar → N novas, nenhuma/dispensado/sem resposta → não mexe e segue. A linha genérica "corrija no código" só vai para as anotações sem variantes. A linha "Variantes pedidas" do `get_annotation`/`feedback.md` e o `list_annotations` repetem "obrigatório: propose_variants antes do código". (GERA-04)
5. Anotação comum (sem Gerar variantes) só vai pro Claude com o print: **sem scanner** no envio, no `get_annotation` nem no `set_status` (o `parado` ainda apaga). O scanner ("Claude gerando N variantes…", fila, "Claude perguntou") é só das anotações com variantes pedidas. A regra do `set_status` (`STATUS_RULE`) passa a dizer que a anotação comum não precisa dele e que, ao largar uma com variantes sem abrir `propose_variants`, o Claude chama `parado`. Revê SCAN-01/04/05. (GERA-05)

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
| PREV-06 | Só o selo Prévia; sai quando o Claude resolve | Execute | Implementada (unit + E2E) |
| PREV-07 | Cancelar à esquerda, OK à direita | Execute | Implementada (unit + E2E) |
| VARI-09 | Sem `misturar` | Execute | Implementada (unit `manifest`, `markdown`, `panel`, `mcp/tools`) |
| VARI-01..08 | Propor variantes | Execute | Implementada (unit + E2E: VARI-01/02/03/05/07; VARI-04/06/08 só unit, 390px e Esc no `manual-check.md`) |
| HIST-01..05 | Histórico | Execute | Implementada (unit + E2E: HIST-01/02/03/05; HIST-04 só unit, Importar no `manual-check.md`) |
| SEGC-01..04 | Segurança e controle | Execute | Implementada (unit + E2E: SEGC-01/02/03; SEGC-04 só unit) |
| RECO-01/02 | Recomendada e largura | Execute | Verified (unit `variant-picker`, `bridge-link`, `mcp/tools`; E2E `bridge.spec.ts` RECO-01) |
| SAIR-01 | Confirmação ao sair | Execute | Verified (unit `variant-picker`, `controller`; E2E `bridge.spec.ts` VARV-01/VARI-05/RECO-01) |
| REGE-01 | Regerar | Execute | Verified (unit `variant-picker`, `mcp/tools`, `markdown`, `manifest`; E2E `bridge.spec.ts` REGE-01) |
| VARI-08 | Rodapé Original/Regerar/Cancelar/Escolher | Execute | Verified (unit `variant-picker`, `controller`, `mcp/tools`, `markdown`, `panel`; E2E `bridge.spec.ts` VARI-04/VARI-08) |
| REGE-02 | Scanner de volta após Regerar | Execute | Verified (unit `bridge-link`; E2E `bridge.spec.ts` REGE-01/REGE-02) |
| RECO-03 | Recomendada sempre na A | Execute | Verified (unit `mcp/tools`; E2E `bridge.spec.ts` RECO-01/RECO-03) |
| FILA-01 | Fila de variantes, "1 de N" e selo | Execute | Verified (unit `variant-picker`, `scanner`, `bridge-link`; E2E `bridge.spec.ts` FILA-01) |
| FILA-02..04 | Prazo, dismiss e Prévia com fila | Execute | Verified (unit `variant-picker`) |
| FILA-05 | Pedido e instruções pedem variantes de todas | Execute | Verified (unit `mcp/channel`) |
| GERA-01 | Gerar variantes por anotação | Execute | Verified (unit `panel`, `controller`, `variant-picker`, `profile`, `options-ui`, `icons`; E2E `bridge.spec.ts` VARV-01, ENVI-04 e os de variantes via `annotateSave`) |
| GERA-02 | Seta no envio do item; rodapé só texto | Execute | Verified (unit `panel`, `icons`) |
| GERA-03 | Brilho no editor de nota | Execute | Verified (unit `note-editor`, `controller`) |
| GERA-04 | Variantes obrigatórias no pedido, sem perguntar | Execute | Verified (unit `mcp/channel`, `mcp/tools`, `markdown`) |
| GERA-05 | Anotação comum sem scanner | Execute | Verified (unit `controller`, `mcp/tools`; E2E `bridge.spec.ts` ENVI-04/SCAN-01/GERA-05, SCAN-01/02, SCAN-04/06) |

**Cobertura:** 39 requisitos (FILA-01..05, GERA-01..05, PREV-06, PREV-07 e VARI-09 das revisões de 2026-12-02 e 2026-12-03 fora das tasks), todos mapeados nas 12 tasks de `tasks.md` e implementados. Falta a verificação manual do dev (`manual-check.md`: Firefox/Zen, página real com CSP, `adoptedStyleSheets` reatribuído).

---

## Critérios de Sucesso

- [ ] (E2E cobre na `csp.html`; falta o dev à mão, `manual-check.md`) Fluxo real no Chrome: Claude propõe 3 variantes, o dev alterna com `1`–`3`, escolhe B, a Prévia fica até o reload e a Rodada aparece no Painel e no `feedback.md`.
- [x] `npm test`, `npm run test:e2e`, `npm run compile` e `npm run check:manifest` verdes, com testes nomeados pelos IDs.
- [x] Sem permissão nova.
