# Mandar pro Claude + Variantes só com a Ponte — Especificação

> Escopo **Medium**. Pedido do dev em 2026-12-02, depois das variantes (fatia 2 da Ponte MCP).

## Problema

1. O seletor **Variantes [1][2][3][4]** aparece sempre no editor de nota, mesmo sem o Claude conectado: polui o editor para quem só anota.
2. Para o Claude começar a trabalhar, o dev precisa ir ao terminal e pedir. Falta um botão no Painel que mande a anotação para o Claude.

## Decisões do dev

| # | Decisão |
|---|---|
| E1 | Variantes no editor **só com a Ponte conectada**. Revisto no mesmo dia: o seletor sai do editor; a quantidade fica só em Configurações. |
| E2 | Botão com **dois modos** em Configurações: **Canal** (o servidor empurra a mensagem para a sessão do Claude Code pelo recurso *channels*, em prévia de pesquisa) e **Copiar pedido** (reserva que sempre funciona). |
| E3 | Botão **em cada item** do Painel e um botão no rodapé para as abertas (revisto: só ícone, à esquerda de Copiar markdown). |
| E4 | Revisto em 2026-12-02: o Modo de envio (ENVI-01) virou o seletor **Modo** do Painel; botões, scanner e indicador só nos modos do Claude; ícone de brilho e mascote do Claude (CONX-01). Ver `2026-12-02-modo-trabalho/spec.md`. |

## Sobre o canal (pesquisa, 2026-12-02)

Docs: `code.claude.com/docs/en/channels.md` e `channels-reference.md`. O servidor declara `experimental: { 'claude/channel': {} }` e manda `notifications/claude/channel` com `{ content, meta }`; a sessão precisa ser aberta com `claude --dangerously-load-development-channels server:pxa` (aviso de tela cheia). Claude parado começa a trabalhar; ocupado, recebe na próxima vez. Sem a flag a mensagem some em silêncio (sem confirmação). Org Team/Enterprise precisa que um Owner ative Channels. Só sessão interativa. Prévia de pesquisa: o contrato pode mudar.

## Critérios de aceite

1. **Seletor removido da nota; quantidade só em Configurações; scanner mostra "Claude gerando N variantes…".** O editor de nota NÃO DEVE ter o seletor Variantes. A quantidade que o Claude vê é `variantCount` da anotação (campo legado de pxa.json/IndexedDB antigos, nada na UI o grava) ou, sem ele, **Variantes padrão** de Configurações: vale no estado da Ponte (`list_annotations`), no markdown do `get_annotation`, no "o dev pediu N" do Seletor e no `requested` da Rodada; mudar o padrão reenvia o estado. Com quantidade > 1, o selo do scanner (elemento e Painel) diz **"Claude gerando N variantes…"**; com 1, "Claude trabalhando…". (VARV-01, revisto em 2026-12-02 a pedido do dev)
2. Configurações → Conexão MCP DEVE ter **Modo de envio**: "Copiar pedido" (padrão) ou "Canal do Claude Code", com a explicação e o comando `claude --dangerously-load-development-channels server:pxa`. Gravado no Perfil. (ENVI-01)
3. (Revisto por MODO-03: no Claude MCP o rodapé é Limpar tudo · Enviar pro Claude.) Cada item do Painel DEVE ter o botão **Mandar pro Claude** (ícone pixel com título); o rodapé DEVE ter um botão **só com o ícone** pixel de envio, na mesma linha, logo à esquerda de **Copiar markdown** (ordem: Limpar tudo · ícone · Copiar markdown), com `title`/`aria-label` "Mandar as anotações abertas pro Claude" (só anotações não Resolvidas; desabilitado sem nenhuma aberta). Cabe em 390px. (ENVI-02)
4. No modo **Copiar pedido**: o botão DEVE copiar um pedido pronto em PT-BR, por exemplo `Pega no PxA a anotação #3 de http://localhost:3000 e resolve.` ou `Pega no PxA as anotações abertas de http://localhost:3000 (#1, #3, #4) e resolve uma por uma.`, e mostrar o toast "Pedido copiado — cole no Claude Code". Funciona sem a Ponte. (ENVI-03)
5. No modo **Canal**: o botão DEVE mandar o pedido pela Ponte; o servidor DEVE enviar `notifications/claude/channel` com o texto do pedido, a origem e os ids (em `meta`), e com as notas resumidas marcadas como dados do dev, não instruções; o Claude é orientado a usar `get_annotation`. Toast: "Enviado ao Claude. Se nada acontecer, abra a sessão com o canal do PxA ou use Copiar pedido." Sem Ponte conectada, o botão DEVE avisar e oferecer copiar o pedido. (ENVI-04)
6. O servidor DEVE declarar a capacidade `claude/channel` e instruções curtas do canal; só mensagens vindas da extensão autenticada viram notificação (nada de outra origem). (ENVI-05)
7. Sites liberados valem: anotação de origem bloqueada não é enviada pelo canal (o botão avisa). (ENVI-06)
7a. O loading sobrevive ao reload: o Claude edita o código, o dev server recarrega a página e o PxA religa (VOLT-01); antes a seta voltava no meio do trabalho (visto no phren depois do OK numa Prévia). O estado vai no `sessionStorage` da aba (`pxa:sending`, ids e prazos) e volta com o prazo que restava, só para anotações que existem e não foram Resolvidas. (ENVI-07)
7b. O loading fica enquanto o Claude trabalha na anotação, mesmo depois de uma janela do PxA: ao abrir a Prévia, as variantes ou o destaque, o Claude espera o dev (`parado` vindo da UI) e o loading liga; depois de OK, Cancelar, Ajustar…, Escolher ou Regerar o Claude segue com ela e o loading continua (antes voltava a seta de envio, visto no item #61 do phren). Também liga quando o Claude lê a anotação (`get_annotation`) sem o dev ter mandado. Só apaga quando a anotação é Resolvida, o Claude larga de verdade (`set_status parado`), a rodada termina sem escolha, o dev desliga o PxA ou passa o prazo. (ENVI-08)
8. README do `pxa-mcp` e README raiz DEVEM explicar o modo Canal (comando, aviso, Team/Enterprise, prévia de pesquisa) e o modo Copiar pedido. (ENVI-07)

### Scanner "Claude trabalhando" (pedido do dev no meio da feature)

9. O elemento de uma anotação DEVE mostrar o **scanner** quando: o dev clica **Mandar pro Claude** no modo Canal, ou o Claude chama `get_annotation` dessa anotação. Visual: moldura pixel tracejada sobre o elemento com uma linha rosa varrendo de cima a baixo em loop, e o selo **"Claude trabalhando…"** com × no canto; o item do Painel mostra o mesmo estado. Desenhado no Shadow DOM, sem mexer na página. (SCAN-01)
10. O scanner DEVE parar quando o Claude resolve a anotação, abre variantes/prévia nela (o Seletor assume), destaca o elemento, quando o dev clica × , ao desligar o PxA, ou após **10 minutos** sem novo sinal. Um novo sinal reinicia o prazo. (SCAN-02)
11. Com `prefers-reduced-motion`, a linha não anima (só a moldura e o selo). Elemento fora da tela: só o selo no item do Painel. Várias anotações podem estar com scanner ao mesmo tempo. (SCAN-03)

### Indicador da Ponte no cabeçalho (pedido do dev no meio da feature)

12. O cabeçalho do Painel (ao lado do título "PxA · Anotações (N)") DEVE mostrar um indicador pixel da conexão com o Claude, só o ícone (cabe em 390px): **verde** quando a Ponte está Conectada (rótulo "Conectado ao Claude"); **amarelo** conectando ou reconectando ("Reconectando ao Claude…"); **vermelho** substituída ou versões diferentes ("Ponte desconectada — veja Configurações"); **escondido** sem pareamento. Clicar abre a janela de Configurações. Mesma fonte de status da Ponte (`pxa:bridge-status`); visível nos dois temas (cabeçalho escuro). Revisto em 2026-12-02 por MODO-07 (mascote; amarelo só conectando, vermelho sem conexão e também sem pareamento). (CONX-01)

### Estado informado pelo Claude (teste do dev, 2026-12-02)

O dev testou: o Claude leu a anotação #19 (nota "etas"), não entendeu e perguntou no terminal; o scanner ficou girando sem ninguém trabalhar. O PxA não sabe quando o Claude termina a vez dele, então o Claude passa a informar.

13. Ferramenta nova **`set_status(id, state, message?, origin?)`**, `state` = `aguardando` | `parado` | `trabalhando`. `aguardando` troca o scanner por um selo **"Claude perguntou: <mensagem>"** (sem varredura, cor de espera) no elemento e no item do Painel, com a mensagem como texto; `parado` apaga o estado; `trabalhando` liga o scanner (útil quando o Claude retoma). Sites liberados valem; a mensagem tem limite (`MESSAGE_MAX`) e é texto, nunca HTML. (SCAN-04)
14. As instruções do servidor e a descrição de `get_annotation`/`set_status` DEVEM orientar o Claude: ao terminar a vez sem resolver nem abrir variantes/prévia/Destaque numa anotação que leu, chamar `set_status` com `aguardando` (se fez pergunta ao dev, com a pergunta) ou `parado`. (SCAN-05)
15. O estado `aguardando` DEVE sumir quando o dev manda a anotação de novo, o Claude chama outra ferramenta nela (o scanner volta ou para conforme a regra atual), o dev clica ×, desliga o PxA, ou após o mesmo limite de tempo do scanner. O × e o limite de 10 min continuam como rede de segurança. (SCAN-06)

### Conexão robusta (teste do dev no Yab, 2026-12-02)

O dev via `no-response` toda hora e, depois de recarregar a página com o modo Claude MCP ligado, clicar no ícone não abria nada. Duas causas: a extensão recarregada (o Yab sincroniza `.output/chrome-mv3` sozinho) deixava um content script **órfão** na aba, que ainda tinha a marca `__pxaAnnotator` e impedia a nova injeção; e as mensagens avulsas `tabs.sendMessage` voltavam `undefined` quando o listener da aba já não era o da Ponte.

16. O clique no ícone DEVE conferir se o PxA da aba está vivo (`pxa:toggle` com resposta `{ active }`) e, se não estiver, limpar o órfão (marca e `pxa-root`) e injetar de novo; se mesmo assim não responder, badge `!`. O content script que perde o runtime da extensão (`runtime.id` some) DEVE se desligar sozinho em até 2 s (UI removida, marca liberada). (VIVA-01, VIVA-02)
17. Os pedidos do Claude para a aba DEVEM ir por uma **porta persistente** (`runtime.connect`, nome `pxa-bridge`) quando a aba tiver uma; sem porta, `tabs.sendMessage` como antes. Porta fechada (reload, aba fechada, extensão recarregada) DEVE fazer o roteador esquecer a aba e falhar os pedidos pendentes com `not-linked` (o Claude vê "aba não ligada" em vez de `no-response`); resposta vazia por mensagem avulsa também vira `not-linked`. A aba DEVE reconectar a porta após 1 s e reenviar o estado, menos quando a extensão morreu. (PORT-01, PORT-02)

### Caixa de entrada da sessão (pesquisa e spike, 2026-12-02)

O dev perguntou se havia conexão melhor que `--dangerously-load-development-channels`. Pesquisa: o canal de servidor próprio só sai da flag com `allowedChannelPlugins` gerenciado (Team/Enterprise). Sampling, notificações de recurso, elicitation e hooks não acordam sessão parada. O cross-session messaging acorda: cada sessão (2.1.224+, macOS/Linux) escuta num socket Unix e exporta `CLAUDE_CODE_MESSAGING_SOCKET`/`_TOKEN` para os filhos, incluindo o pxa-mcp. Spike: um script mandou `{"type":"user","message":{"role":"user","content":"…"}}` (formato da dica impressa pelo Claude Code 2.1.334, não documentado) e uma sessão parada respondeu, sem flag, em conta Team.

18. O envio DEVE ir primeiro para a caixa de entrada da sessão que abriu o servidor (linha de auth com o token, se houver, e a mensagem de usuário com o pedido do canal precedido de `[PxA] Pedido do dev…`), e NÃO DEVE sair também no canal quando a caixa aceitou. (INBX-01)
19. Sem as variáveis, erro de conexão ou prazo de 2 s estourado, o envio DEVE cair para o canal como antes; as mesmas regras de origem e ids valem antes dos dois caminhos. (INBX-02)

20. O servidor DEVE expor o prompt MCP `connect` (no Claude Code, o comando `/pxa:connect`), que manda o Claude chamar `pxa_pair` e mostrar o código e o passo a passo sem mais nada; Configurações citam `/pxa:connect` no lugar de pedir "conecta no PxA". (CONE-06)

21. `/pxa:connect <porta>` (argumento opcional `port` do prompt; `pxa_pair({ port })`) DEVE fazer o servidor ouvir na porta nova sem reiniciar (a extensão cai e reconecta pela Porta das Configurações) e gerar o código com a porta nova no passo a passo; porta fora de 1024–65535 ou ocupada DEVE dar erro sem código, com o servidor na porta anterior. (PORTA-01, PORTA-02)
22. A porta trocada DEVE ficar em `~/.config/pxa/config.json` (0600) e valer nas próximas sessões; `PXA_PORT` no cadastro vence a salva, que vence a padrão 7357. (PORTA-03)

### Mandar de novo com um ajuste (pedido do dev, 2026-12-03)

1. No modo Claude MCP, o marcador da página de uma anotação Resolvida DEVE ficar verde, com um check pixel e o número, sem esmaecer, e ser clicável (title "#N resolvida — clique para mandar de novo com um ajuste"). No Copiar continua esmaecido e sem clique. (AJUS-01)
2. O clique abre o editor de nota vazio ("#N: o que ainda não ficou bom?", com o brilho de Gerar variantes). Salvar reabre a anotação guardando o comentário em `followUps` (`{ note, at, after }`, `after` = resumo do Claude na hora), mantém a nota original, avisa as outras abas (`bridge-reopen`) e não manda (AJUS-08: o dev manda pela seta ou pelo rodapé). O Painel mostra "Ajuste: …" com o último; `feedback.md`/`get_annotation` ganham a seção numerada "Ajustes pedidos depois do envio"; `pxa.json` leva e valida `followUps`. (AJUS-02)
3. No pedido do Mandar pro Claude, a linha leva `ajuste` e o texto novo (`#1 (id: …, ajuste): ficou estreito`) e entra a `AJUSTE_RULE` (ler a nota original e o que fez em `get_annotation` e corrigir em cima, sem desfazer o resto); `list_annotations` mostra "ajuste pedido depois do envio: N". (AJUS-03)
4. No Painel (Claude MCP), a Resolvida troca a seta de envio pelo check verde ("Mandar a anotação N de novo com um ajuste"); clicar abre o mesmo editor do marcador verde. Reaberta, a seta volta. (AJUS-04)
5. Revisto a pedido do dev ("ninguém vai clicar no check"): a Resolvida no Painel mostra o **check em círculo rosa** só como indicação (não é botão, `role=img` "Anotação N resolvida") e, do lado, o botão **balão com +** ("Pedir um ajuste na anotação N", title "Não gostou? Pedir um ajuste ao Claude"), que abre o editor do ajuste. Revê AJUS-04. (AJUS-05)
6. Pedido do dev (o Reabrir confundia depois do primeiro ajuste): no modo Claude MCP o ⋮ da Resolvida não tem mais **Reabrir** (o balão de ajuste faz esse papel; no Copiar continua). Numa anotação com ajuste ainda não enviado, **Editar** abre o **último ajuste** (placeholder "#N: o que ainda não ficou bom?") e salva nele (`store.editFollowUp`); a nota original e os ajustes anteriores ficam como estão. (AJUS-06)
7. Pedido do dev: o que **já foi pro Claude não se edita**. O envio que chegou marca `sentAt` na nota original (ou no último ajuste, se houver); no Claude MCP, com o texto pendente já enviado, o ⋮ **não mostra Editar** (nem outra opção no lugar; revisto a pedido do dev, que tirou o "Adicionar ajuste"). Se o envio falha, continua editável. No Copiar não trava. `sentAt` vai no `pxa.json`. O texto do ajuste para o Claude passou a "já tinham ido pro Claude (resolvidas ou não)" e a seção virou "Ajustes pedidos depois do envio". (AJUS-07)
8. Pedido do dev: salvar um ajuste (marcador verde ou balão) **não manda pro Claude**. A anotação reabre, a seta do item volta e o dev manda só ela pela seta ou todas as abertas pelo Enviar pro Claude do rodapé; até lá o Editar abre o ajuste. (AJUS-08)
9. Pedido do dev: o **balão** ("Pedir um ajuste na anotação N") fica em toda anotação que já foi pro Claude (enviada, com ajuste ou Resolvida), ao lado da seta, do loading ou do check. Com um ajuste ainda não mandado, ele vira **editar esse ajuste** ("Editar o ajuste da anotação N", o editor abre com o texto); com tudo mandado, abre vazio e põe uma nota nova por cima. Salvar um ajuste enquanto a anotação está com o Claude devolve a seta. (AJUS-09)

### Spinner depois de mandar (pedido do dev, 2026-12-03)

1. Mandar pro Claude troca a seta do item por um **loading de três pontos pulando** (quadradinhos rosa subindo um de cada vez, da esquerda para a direita; parados com "reduzir movimento"), com o botão desabilitado (`aria-busy`, "Anotação N com o Claude"), já no clique, para não mandar duas vezes; o Enviar pro Claude do rodapé não manda de novo as que estão com o Claude. Volta para a seta quando o envio falha, o Claude larga (`parado`) ou pergunta (`aguardando`), a rodada de variantes termina sem escolha (original, cancelou, sem resposta), o dev desliga o PxA ou passam 10 min; vira o check rosa quando é Resolvida. (ENVI-06)

### Instalação nas Configurações (pedido do dev, 2026-12-03)

1. Sem pareamento, a Conexão MCP mostra o passo **1. No terminal, cadastre o servidor do PxA no Claude Code (uma vez só):** com `claude mcp add pxa --scope user -- npx -y pxa-mcp` e **Copiar**, antes do **2. Abra o Claude Code e digite: /pxa:connect**. O README da raiz traz os mesmos passos e o link do pacote no npm. (INST-01)

### Reload do dev server no meio do trabalho (falha real no phren, 2026-12-03)

Log da sessão: o Claude leu a #45, editou o `.tsx`, o dev server recarregou a página e o PxA desligou; 19 s depois o `resolve_annotation` falhou com "não encontrada nas abas ligadas".

1. Saindo da página com o modo ativo (`pagehide` sem bfcache), a aba manda `bridge-gone` com `unloading`; o background guarda a URL (`sender.url`) e, no `complete` da mesma aba, religa o PxA **só se voltou na mesma URL** (reload) e ainda não há annotator na página (o dev pode ter clicado no ícone: religar não pode desligar). Navegar para outra página continua desligando, como antes. Falha (sem acesso à página) é silenciosa, sem o badge de bloqueada. (VOLT-01)
2. No servidor, as ferramentas que procuram uma anotação por id (`get_annotation`, `resolve_annotation`, `set_status`, `propose_variants`, `preview_css`/`highlight` por id) esperam até 10 s a aba voltar antes de responder que ela sumiu; o erro final diz para pedir ao dev que religue o PxA na aba. (VOLT-02)
3. A Ponte caía ao sair da aba (medido no Yab: a conexão com a 7357 sumia e só voltava quando algo acordava o background): o navegador encerra o service worker ocioso apesar do ping de 20 s, e o WebSocket morre junto. O background cria o alarme `pxa-keepalive` (30 s, o mínimo do Chrome) e escuta `tabs.onActivated` e `windows.onFocusChanged`; cada um acorda o worker e chama `wake()`, que religa se caiu (em `replaced` não briga). No servidor, se a extensão já esteve conectada nesta sessão e caiu, as ferramentas esperam até 40 s (`RECONNECT_MS`) ela voltar antes de responder "sem extensão conectada"; nunca conectada, respondem na hora. Nova permissão **`alarms`** (decisão do dev em 2026-12-03, registrada no STATE.md). (VIVO-01)
4. Pedido do dev: no projeto onde o PxA é usado, a página pode não atualizar sozinha (build estático, assets compilados, sem dev server com recarga). A regra `BUILD_RULE` (nas instruções do servidor, em todo pedido do Mandar pro Claude e na descrição do `resolve_annotation`) manda o Claude, depois de editar e antes de resolver, rodar o build/compilação que o próprio projeto usa e conferir que terminou sem erro; se não descobrir como, resolve e diz no summary que o dev precisa compilar. Com dev server rodando, não compila. (BILD-01)

## Fora do escopo

- Marcar a anotação como "enviada".
- Responder do Claude para o PxA pelo canal (ferramentas já cobrem isso).
- Relay de permissões pelo canal.

## Rastreabilidade

| ID | Status | Onde |
|---|---|---|
| VARV-01 | Done | `ui/note-editor.ts` (sem seletor), `controller.ts` (`requestedOf`, `applyProfile` → `refresh`), `bridge-link.ts` (`variants`, `refresh`), `ui/scanner.ts` (`requested`); unit `controller.test.ts`, `bridge-link.test.ts`, `note-editor.test.ts`; E2E `bridge.spec.ts` (variantes com CSP) |
| ENVI-01 | Done | `lib/profile.ts` (`sendMode`), `options-ui.ts` (Modo de envio); unit `profile.test.ts`, `options-ui.test.ts` |
| ENVI-02 | Done | `ui/panel.ts` (botão por item, ícone no rodapé), `ui/icons.ts` (`SEND`); unit `panel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| ENVI-03 | Done | `lib/send-prompt.ts`, `controller.ts` (`copyRequest`); unit `send-prompt.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| ENVI-04 | Done | `bridge-link.ts` (`sendToClaude`), `bridge-router.ts` (`pxa:bridge-send`), `bridge-protocol.ts` (`send`), `pxa-mcp/src/channel.ts`; unit `bridge-router.test.ts`, `channel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| ENVI-05 | Done | `pxa-mcp/src/server.ts` (capacidade + instruções), `bridge.ts` (`onSend` só autenticado), `channel.ts`; unit `mcp/channel.test.ts`, `mcp/bridge.test.ts`; E2E `bridge.spec.ts` |
| AJUS-06 | Done | `ui/panel.ts` (`itemMenu`), `controller.ts` (`onEdit`), `lib/store.ts` (`editFollowUp`); unit `panel`, `controller`, `store` |
| AJUS-07 | Done | `lib/store.ts` (`markSent`, `editFollowUp`), `lib/types.ts` (`sentAt`), `lib/manifest.ts`, `ui/panel.ts` (`isSent`, `itemMenu`), `controller.ts` (`sendToClaude`, `onEdit`, `resendWithFollowUp`), `lib/markdown.ts`, `pxa-mcp/src/channel.ts` (`AJUSTE_RULE`); unit `store`, `panel`, `controller`, `manifest`, `markdown`, `mcp/*` |
| VIVO-01 | Done | `background.ts` (`KEEPALIVE_ALARM`, listeners), `lib/bridge-router.ts` (`wake`), `wxt.config.ts` (`alarms`), `scripts/check-manifest.mjs`, `pxa-mcp/src/tools.ts` (`precheck` espera `RECONNECT_MS`), `pxa-mcp/src/bridge.ts` (`everConnected`); unit `mcp/tools`; unit `background`, `bridge-router` |
| AJUS-08 | Done | `controller.ts` (`resendWithFollowUp` sem `sendToClaude`); unit `controller`; E2E `bridge.spec.ts` AJUS-01..03/08, AJUS-04/05/07/08 |
| AJUS-09 | Done | `ui/panel.ts` (`redo`), `controller.ts` (`resendWithFollowUp`); unit `panel`, `controller` |
| BILD-01 | Done | `pxa-mcp/src/channel.ts` (`BUILD_RULE` em `CHANNEL_INSTRUCTIONS` e `channelContent`), `pxa-mcp/src/tools.ts` (descrição do `resolve_annotation`); unit `mcp/channel`, `mcp/tools` |
| ENVI-07 | Done | `ui/sending.ts` (`SENDING_KEY`, restaura no `createSending`); unit `sending`; E2E `bridge.spec.ts` ENVI-07 |
| ENVI-08 | Done | `controller.ts` (`onSignal` com origem `ui`, `onPreview`, `onVariants`), `bridge-link.ts`; unit `controller` ENVI-08, `bridge-link` |
| ENVI-06 | Done | `bridge-router.ts` (`site-blocked`), `channel.ts` (só ids do registry da origem); unit `bridge-router.test.ts`, `channel.test.ts`, `controller.test.ts` |
| ENVI-07 | Done | `packages/pxa-mcp/README.md`, `README.md` |
| SCAN-04..06 | Done | `pxa-mcp/src/tools.ts` (`set_status`, descrição de `get_annotation`), `channel.ts` (`CHANNEL_INSTRUCTIONS`), `lib/bridge-protocol.ts` (`status`, `CLAUDE_STATES`), `bridge-link.ts` (`status`), `controller.ts` (`onSignal`), `ui/scanner.ts` (`wait`, `state`), `ui/panel.ts`, `ui/styles.ts`; unit `mcp/tools.test.ts`, `bridge-protocol.test.ts`, `bridge-router.test.ts`, `bridge-link.test.ts`, `scanner.test.ts`, `panel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
| SCAN-01..03 | Done | `ui/scanner.ts`, `controller.ts` (`onSignal`), `ui/panel.ts` (selo no item), `ui/styles.ts`; unit `scanner.test.ts`, `controller.test.ts`, `panel.test.ts`; E2E `bridge.spec.ts` |
| VIVA-01 | Done | `entrypoints/background.ts` (`sendToggle`, `clearOrphan`), `annotator.content/index.ts` (resposta `{ active }`); unit `background.test.ts` |
| VIVA-02 | Done | `annotator.content/orphan.ts` (`watchOrphan`), `index.ts`, `controller.ts` (`destroy`); unit `orphan.test.ts`, `controller.test.ts` |
| PORT-01 | Done | `lib/bridge-router.ts` (`portConnected`, `viaPort`, `not-linked`), `entrypoints/background.ts` (`onConnect`), `lib/messages.ts` (`BRIDGE_PORT`, `PortReq`/`PortRes`); unit `bridge-router.test.ts` |
| PORT-02 | Done | `bridge-link.ts` (`connectPort`, `PORT_RETRY_MS`), `controller.ts` (`connect`, `alive`); unit `bridge-link.test.ts` |
| INBX-01..02 | Done | `pxa-mcp/src/inbox.ts` (`inboxFromEnv`, `postToInbox`), `channel.ts` (`INBOX_HEADER`, `inbox` antes do canal), `server.ts`, `index.ts`; unit `mcp/inbox.test.ts`, `mcp/channel.test.ts`; spike manual com sessão real |
| CONE-06 | Done | `pxa-mcp/src/server.ts` (`registerPrompt('connect')`, `CONNECT_PROMPT`), `options-ui.ts` (textos); unit `mcp/channel.test.ts`, `options-ui.test.ts` |
| AJUS-05 | Done | `ui/panel.ts` (`.pxa-item-done`, `.pxa-item-redo`), `ui/icons.ts` (`COMMENT_PLUS`); unit `panel`, `controller`; E2E `bridge.spec.ts` AJUS-04/AJUS-05 |
| ENVI-06 | Done | `ui/sending.ts` (`createSending`), `controller.ts`, `ui/panel.ts`, `ui/styles.ts` (`.pxa-dots`); unit `sending`, `panel`, `controller`; E2E `bridge.spec.ts` ENVI-04, AJUS-04/AJUS-05 |
| INST-01 | Done | `options/options-ui.ts` (`INSTALL_COMMAND`), `ui/settings-styles.ts`, `README.md`; unit `options-ui` |
| VOLT-01/02 | Done | `background.ts` (`markReload`, `onTabUpdated`, `toggle(quiet)`), `bridge-link.ts` (`pagehide` com `unloading`), `lib/messages.ts`, `pxa-mcp/src/tools.ts` (`findItem` espera `TAB_RETURN_MS`); unit `background`, `bridge-link`, `mcp/tools`; E2E `bridge.spec.ts` VOLT-01/02, RESO-02/05, `persist.spec.ts`, `fun.spec.ts` SOM-01 |
| AJUS-04 | Done | `ui/panel.ts` (`onResend`, `.pxa-item-redo`); unit `panel`; E2E `bridge.spec.ts` AJUS-04 |
| AJUS-01..03 | Done | `ui/markers.ts` (`setClaudeMode`, `onResend`), `controller.ts` (`resendWithFollowUp`), `lib/store.ts` (`followUp`), `lib/manifest.ts`, `lib/markdown.ts`, `ui/panel.ts`, `pxa-mcp/src/channel.ts` (`AJUSTE_RULE`), `tools.ts`; unit `markers`, `store`, `manifest`, `markdown`, `controller`, `mcp/channel`, `mcp/tools`; E2E `bridge.spec.ts` AJUS-01/02/03 |
| PORTA-01..03 | Done | `pxa-mcp/src/bridge.ts` (`moveTo`, `port`), `config.ts` (`createConfigStore`, `resolvePort`), `tools.ts` (`pxa_pair({ port })`), `server.ts` (`connectPrompt`), `index.ts`; unit `mcp/bridge.test.ts`, `mcp/config.test.ts`, `mcp/tools.test.ts`, `mcp/channel.test.ts`; verificação manual no `dist` |
| CONX-01 | Done | `ui/panel.ts` (`setBridge`), `ui/icons.ts` (`PLUG`); unit `panel.test.ts`, `controller.test.ts`; E2E `bridge.spec.ts` |
