# Mandar pro Claude + Variantes só com a Ponte — Especificação

> Escopo **Medium**. Pedido do dev em 2026-12-02, depois das variantes (fatia 2 da Ponte MCP).

## Problema

1. O seletor **Variantes [1][2][3][4]** aparece sempre no editor de nota, mesmo sem o Claude conectado: polui o editor para quem só anota.
2. Para o Claude começar a trabalhar, o dev precisa ir ao terminal e pedir. Falta um botão no Painel que mande a anotação para o Claude.

## Decisões do dev

| # | Decisão |
|---|---|
| E1 | Variantes no editor **só com a Ponte conectada**. |
| E2 | Botão com **dois modos** em Configurações: **Canal** (o servidor empurra a mensagem para a sessão do Claude Code pelo recurso *channels*, em prévia de pesquisa) e **Copiar pedido** (reserva que sempre funciona). |
| E3 | Botão **em cada item** do Painel e **"Mandar abertas"** no rodapé. |

## Sobre o canal (pesquisa, 2026-12-02)

Docs: `code.claude.com/docs/en/channels.md` e `channels-reference.md`. O servidor declara `experimental: { 'claude/channel': {} }` e manda `notifications/claude/channel` com `{ content, meta }`; a sessão precisa ser aberta com `claude --dangerously-load-development-channels server:pxa` (aviso de tela cheia). Claude parado começa a trabalhar; ocupado, recebe na próxima vez. Sem a flag a mensagem some em silêncio (sem confirmação). Org Team/Enterprise precisa que um Owner ative Channels. Só sessão interativa. Prévia de pesquisa: o contrato pode mudar.

## Critérios de aceite

1. O seletor Variantes do editor de nota DEVE aparecer só quando a Ponte está **Conectada**; sem conexão, anotação nova usa o padrão de Configurações e edição mantém o valor que a anotação já tem. A mudança de status vale para o próximo editor aberto. (VARV-01)
2. Configurações → Conexão MCP DEVE ter **Modo de envio**: "Copiar pedido" (padrão) ou "Canal do Claude Code", com a explicação e o comando `claude --dangerously-load-development-channels server:pxa`. Gravado no Perfil. (ENVI-01)
3. Cada item do Painel DEVE ter o botão **Mandar pro Claude** (ícone pixel com título); o rodapé DEVE ter **Mandar abertas** (só anotações não Resolvidas; desabilitado sem nenhuma aberta). (ENVI-02)
4. No modo **Copiar pedido**: o botão DEVE copiar um pedido pronto em PT-BR, por exemplo `Pega no PxA a anotação #3 de http://localhost:3000 e resolve.` ou `Pega no PxA as anotações abertas de http://localhost:3000 (#1, #3, #4) e resolve uma por uma.`, e mostrar o toast "Pedido copiado — cole no Claude Code". Funciona sem a Ponte. (ENVI-03)
5. No modo **Canal**: o botão DEVE mandar o pedido pela Ponte; o servidor DEVE enviar `notifications/claude/channel` com o texto do pedido, a origem e os ids (em `meta`), e com as notas resumidas marcadas como dados do dev, não instruções; o Claude é orientado a usar `get_annotation`. Toast: "Enviado ao Claude. Se nada acontecer, abra a sessão com o canal do PxA ou use Copiar pedido." Sem Ponte conectada, o botão DEVE avisar e oferecer copiar o pedido. (ENVI-04)
6. O servidor DEVE declarar a capacidade `claude/channel` e instruções curtas do canal; só mensagens vindas da extensão autenticada viram notificação (nada de outra origem). (ENVI-05)
7. Sites liberados valem: anotação de origem bloqueada não é enviada pelo canal (o botão avisa). (ENVI-06)
8. README do `pxa-mcp` e README raiz DEVEM explicar o modo Canal (comando, aviso, Team/Enterprise, prévia de pesquisa) e o modo Copiar pedido. (ENVI-07)

### Scanner "Claude trabalhando" (pedido do dev no meio da feature)

9. O elemento de uma anotação DEVE mostrar o **scanner** quando: o dev clica **Mandar pro Claude** no modo Canal, ou o Claude chama `get_annotation` dessa anotação. Visual: moldura pixel tracejada sobre o elemento com uma linha rosa varrendo de cima a baixo em loop, e o selo **"Claude trabalhando…"** com × no canto; o item do Painel mostra o mesmo estado. Desenhado no Shadow DOM, sem mexer na página. (SCAN-01)
10. O scanner DEVE parar quando o Claude resolve a anotação, abre variantes/prévia nela (o Seletor assume), destaca o elemento, quando o dev clica × , ao desligar o PxA, ou após **10 minutos** sem novo sinal. Um novo sinal reinicia o prazo. (SCAN-02)
11. Com `prefers-reduced-motion`, a linha não anima (só a moldura e o selo). Elemento fora da tela: só o selo no item do Painel. Várias anotações podem estar com scanner ao mesmo tempo. (SCAN-03)

### Indicador da Ponte no cabeçalho (pedido do dev no meio da feature)

12. O cabeçalho do Painel (ao lado do título "PxA · Anotações (N)") DEVE mostrar um indicador pixel da conexão com o Claude, só o ícone (cabe em 390px): **verde** quando a Ponte está Conectada (rótulo "Conectado ao Claude"); **amarelo** conectando ou reconectando ("Reconectando ao Claude…"); **vermelho** substituída ou versões diferentes ("Ponte desconectada — veja Configurações"); **escondido** sem pareamento. Clicar abre a janela de Configurações. Mesma fonte de status do VARV-01; visível nos dois temas (cabeçalho escuro). (CONX-01)

## Fora do escopo

- Marcar a anotação como "enviada".
- Responder do Claude para o PxA pelo canal (ferramentas já cobrem isso).
- Relay de permissões pelo canal.

## Rastreabilidade

| ID | Status | Onde |
|---|---|---|
| VARV-01 | Done | `controller.ts` (`openEditor`), `bridge-link.ts` (`onStatus`); unit `controller.test.ts`, `bridge-link.test.ts`; E2E `bridge.spec.ts` |
| ENVI-01 | Done | `lib/profile.ts` (`sendMode`), `options-ui.ts` (Modo de envio); unit `profile.test.ts`, `options-ui.test.ts` |
| ENVI-02 | Done | `ui/panel.ts` (botão por item, Mandar abertas), `ui/icons.ts` (`SEND`); unit `panel.test.ts` |
| ENVI-03 | Done | `lib/send-prompt.ts`, `controller.ts` (`copyRequest`); unit `send-prompt.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| ENVI-04 | Done | `bridge-link.ts` (`sendToClaude`), `bridge-router.ts` (`pxa:bridge-send`), `bridge-protocol.ts` (`send`), `pxa-mcp/src/channel.ts`; unit `bridge-router.test.ts`, `channel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| ENVI-05 | Done | `pxa-mcp/src/server.ts` (capacidade + instruções), `bridge.ts` (`onSend` só autenticado), `channel.ts`; unit `mcp/channel.test.ts`, `mcp/bridge.test.ts`; E2E `bridge.spec.ts` |
| ENVI-06 | Done | `bridge-router.ts` (`site-blocked`), `channel.ts` (só ids do registry da origem); unit `bridge-router.test.ts`, `channel.test.ts`, `controller.test.ts` |
| ENVI-07 | Done | `packages/pxa-mcp/README.md`, `README.md` |
| SCAN-01..03 | Done | `ui/scanner.ts`, `controller.ts` (`onSignal`), `ui/panel.ts` (selo no item), `ui/styles.ts`; unit `scanner.test.ts`, `controller.test.ts`, `panel.test.ts`; E2E `bridge.spec.ts` |
| CONX-01 | Done | `ui/panel.ts` (`setBridge`), `ui/icons.ts` (`PLUG`); unit `panel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
