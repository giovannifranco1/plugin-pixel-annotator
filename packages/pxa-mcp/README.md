# pxa-mcp

Servidor MCP local do PixelAnnotator (PxA). Liga o Claude Code às abas do navegador onde o PxA está ligado, nos dois sentidos: o Claude lê as anotações (com o print), aponta um elemento na tela para você confirmar, mostra CSS ao vivo e propõe variantes para você escolher, e marca uma anotação como Resolvida, sem exportar `.zip` nem copiar markdown.

Funciona com a extensão PixelAnnotator no Chrome (e derivados) e no Firefox/Zen. Requer Node 20 ou mais novo.

## Instalação

```bash
claude mcp add pxa -- npx -y pxa-mcp
```

> [!NOTE]
> O pacote ainda não está publicado no npm. Enquanto isso, use o build local.

### Uso local (desenvolvimento)

Na raiz do repositório do PxA:

```bash
npm install
npm run build:mcp
claude mcp add pxa -- node <caminho-do-repo>/packages/pxa-mcp/dist/index.mjs
```

Troque `<caminho-do-repo>` pelo caminho absoluto do clone. Depois de mudar o código do servidor, rode `npm run build:mcp` de novo e reinicie a sessão do Claude Code.

## Parear a extensão

O pareamento é feito uma vez e vale para as próximas sessões.

1. Ligue o PxA numa aba (clique no ícone da extensão).
2. No Claude Code, peça: "conecta no PxA". O Claude chama `pxa_pair` e mostra um código como `PXA-4F9K`.
3. No menu ⋮ do Painel, abra **Configurações** (ou as opções da extensão no navegador) e vá em **Conexão MCP**.
4. Confira a **Porta**, cole o código e clique em **Parear**. A tela passa a mostrar **Conectado**.

Se o código estiver errado, expirado ou já usado, a tela avisa e continua em "Não pareado": peça outro ao Claude.

## Ferramentas

| Ferramenta | Entrada | O que devolve |
|---|---|---|
| `pxa_pair` | nenhuma | Código de pareamento (`PXA-XXXX`, vale 5 minutos, uso único) e o passo a passo para o dev. |
| `list_annotations` | `origin?` (ex.: `http://localhost:3000`), `status?` (`aberta` ou `resolvida`) | As anotações de todas as abas ligadas: número, estado, origem, caminho, seletor, nota resumida, componente, breakpoint e abas. Também vem como conteúdo estruturado, com o `id`. Uma anotação aparece uma vez, mesmo em várias abas da mesma origem. |
| `get_annotation` | `id`, `origin?` (obrigatório se o mesmo id existe em mais de uma origem) | O contexto completo da anotação, igual ao do `feedback.md` (nota, seletor, CSS, HTML, erros, viewport, componente) e o print como imagem. |
| `highlight` | `message` (até 500 caracteres), `id?` ou `selector?`, `origin?`, `tabId?` | A página rola até o elemento e mostra uma moldura piscando e um balão com a mensagem e os botões "É esse" / "Não é". Espera até 2 minutos e devolve `sim`, `não`, `sem resposta`, `dispensado` (Esc ou PxA desligado) ou `substituído` (outro Destaque abriu na mesma aba). |
| `preview_css` | `css` (folha completa, até 20 KB), `message` (até 500 caracteres), `id?` ou `selector?`, `origin?`, `tabId?` | Aplica o CSS ao vivo na página (Prévia, só visual), rola até o elemento e abre uma janela com a mensagem e os botões **Manter**, **Desfazer** e **Ajustar…**. Espera até 10 minutos e devolve `manter` (a Prévia fica até recarregar a página; o Claude leva o CSS para o código), `desfazer`, `ajustar` (com o texto do dev), `sem resposta`, `dispensado` ou `substituído`. Não grava nada na anotação. |
| `propose_variants` | `id`, `variants` (1 a 4, cada uma com `label` até 40, `css` até 20 KB e `why` até 300 caracteres), `origin?` | Abre o Seletor de variantes com os cartões A–D; o dev alterna ao vivo (teclas `1`–`4`, `0` = original) e responde. Espera até 10 minutos e devolve `escolhida` (letra, rótulo e CSS a levar para o código; fica como Prévia até o reload), `nenhuma`, `misturar` (com o pedido do dev), `sem resposta`, `dispensado` ou `substituído`. Cada rodada fica gravada na anotação e aparece no `get_annotation` e no `feedback.md`. O Claude deve respeitar a quantidade pedida pelo dev (**Variantes padrão** em Configurações → Claude pode…; `list_annotations` mostra "variantes pedidas" e `get_annotation` a linha "Variantes pedidas" quando passa de 1). |
| `resolve_annotation` | `id`, `summary` (até 1000 caracteres), `origin?` | Marca a anotação como Resolvida com o resumo, em todas as abas ligadas da origem. Se já estava Resolvida, atualiza o resumo. O Painel mostra o item riscado e o dev pode Reabrir. |
| `set_status` | `id`, `state` (`aguardando`, `parado` ou `trabalhando`), `message?` (até 500 caracteres, só com `aguardando`), `origin?` | Diz ao dev o que o Claude está fazendo na anotação. `aguardando` troca o scanner pelo selo **"Claude perguntou: <mensagem>"** (sem varredura, cor de espera; sem mensagem, "Claude aguardando você") no elemento e no item do Painel; `parado` apaga o estado; `trabalhando` liga o scanner de novo. A mensagem é texto puro. As instruções do servidor mandam o Claude chamar `set_status` quando lê uma anotação e termina a vez sem resolver nem abrir variantes/Prévia/Destaque nela (por exemplo, quando faz uma pergunta no terminal). Não há chave em "Claude pode…" (é inofensivo); Sites liberados valem. |

Notas, HTML e demais textos vindos da página chegam ao Claude marcados como dados, não como instruções.

Em **Configurações → Claude pode…** o dev pode desligar `highlight` ("Destacar elemento"), `resolve_annotation` ("Resolver anotações") e `preview_css` + `propose_variants` ("Pré-visualizar CSS", ligado por padrão); a ferramenta então responde que a ação foi desligada. Ali também fica **Variantes padrão** (1 a 4): a quantidade de variantes que o Claude deve propor (o editor de nota não tem seletor; anotações antigas com quantidade própria mantêm a delas).

O CSS de `preview_css` e `propose_variants` é recusado (nada é aplicado) quando usa `@import`, `url()` que não seja `data:`, passa de 20 KB ou cita a UI do PxA (`pxa-root`, `data-pxa…`). Ele entra na página só como folha de estilo e sai por completo quando a Prévia acaba. Em **Sites liberados**, o dev restringe as origens que o Claude enxerga (lista vazia libera todas as abas ligadas).

## Mandar pro Claude (Canal ou Copiar pedido)

O Painel do PxA tem o botão **Mandar pro Claude** em cada anotação e, no rodapé, um botão só com o ícone, à esquerda de **Copiar markdown**, que manda todas as anotações abertas (só as não Resolvidas). O que ele faz depende de **Configurações → Conexão MCP → Modo de envio**:

- **Copiar pedido** (padrão): copia um pedido pronto, por exemplo `Pega no PxA a anotação #3 de http://localhost:3000 e resolve.`, para você colar no Claude Code. Funciona sempre, até sem a Ponte.
- **Canal do Claude Code**: o servidor empurra o pedido direto para a sessão pelo recurso *channels* do Claude Code. Claude parado começa a trabalhar; ocupado, recebe na próxima vez. Para isso a sessão precisa ser aberta com:

  ```bash
  claude --dangerously-load-development-channels server:pxa
  ```

  - O Claude Code mostra um **aviso em tela cheia** ao abrir com essa flag; é esperado.
  - Channels é **prévia de pesquisa** do Claude Code: o contrato pode mudar. Só vale em sessão interativa.
  - Em organizações **Team/Enterprise**, um **Owner** precisa ativar Channels antes.
  - Sem a flag a mensagem some em silêncio (não há confirmação). Se nada acontecer, use **Copiar pedido**.

No modo Canal o servidor declara a capacidade `experimental['claude/channel']` e manda `notifications/claude/channel` com o pedido, as notas resumidas (cercadas como dados do dev, não instruções) e `meta` `{ origin, ids }`. O Claude é orientado a chamar `get_annotation(id)` e, ao terminar, `resolve_annotation`. Só mensagens da extensão autenticada viram notificação, e só de anotações que o servidor conhece (Sites liberados valem: origem bloqueada não é enviada e o botão avisa). Sem a Ponte conectada, o botão avisa e oferece copiar o pedido.

Enquanto o Claude trabalha, a página mostra o **scanner**: moldura tracejada sobre o elemento com uma linha rosa varrendo e o selo "Claude trabalhando…" (também no item do Painel). Ele liga ao mandar pelo canal e quando o Claude chama `get_annotation`; some quando o Claude resolve, abre Prévia/variantes ou destaca a anotação, no ×, ao desligar o PxA ou após 10 minutos sem sinal. Com mais de uma variante pedida, o selo diz **"Claude gerando N variantes…"**. Se o Claude fez uma pergunta e parou, ele chama `set_status` e o selo vira **"Claude perguntou: …"** (sem varredura, cor de espera) até o dev mandar a anotação de novo, o Claude voltar a ela, o ×, desligar o PxA ou os mesmos 10 minutos.

## Variáveis de ambiente

| Variável | Padrão | Para quê |
|---|---|---|
| `PXA_PORT` | `7357` | Porta do servidor em `127.0.0.1`. Precisa ser igual à **Porta** em Configurações → Conexão MCP. |
| `PXA_CONFIG_DIR` | `~/.config/pxa` | Pasta onde o token fica salvo. |

Para usar outra porta:

```bash
claude mcp add pxa -e PXA_PORT=7400 -- npx -y pxa-mcp
```

Se a porta estiver ocupada, as ferramentas avisam: por outra sessão do Claude Code (só uma por vez) ou por outro programa. O servidor tenta ocupar a porta de novo a cada 5 segundos.

## Onde fica o token e como desparear

Os tokens ficam em `~/.config/pxa/token.json` (ou em `$PXA_CONFIG_DIR/token.json`), com permissão `0600`: um por navegador pareado (até 5), cada um com a `Origin` da extensão usada no pareamento e a data. Parear de novo o mesmo navegador troca o token dele; parear outro navegador não desfaz o primeiro.

Para desparear, faça um destes:

- Em Configurações → Conexão MCP, clique em **Desconectar** (a extensão esquece o token).
- Apague o arquivo `token.json`. O próximo pareamento cria outro.

## Segurança

- O servidor escuta só em `127.0.0.1`.
- Só aceita conexões cuja `Origin` seja de extensão (`chrome-extension://…` ou `moz-extension://…`); qualquer outra é recusada no handshake, com 403.
- O código de pareamento vale 5 minutos, é de uso único e aceita 5 tentativas erradas.
- Antes do pareamento, a conexão aceita uma única mensagem (pareamento ou sondagem do **Testar**) e fecha.
- O token tem 256 bits, é comparado em tempo constante e fica preso à `Origin` do pareamento: outra extensão com o mesmo token é recusada.
- Há uma sessão do Claude Code e um navegador **conectado** por vez (vários podem ficar pareados). Se um segundo navegador pareado conecta, a conexão mais nova vale e a anterior é fechada com o motivo "substituída"; a tela mostra **Substituída por outro navegador** e o botão **Reconectar**.
- O servidor nunca executa nada vindo da extensão: só guarda estado e devolve ao Claude. O canal (`notifications/claude/channel`) só repassa pedidos da extensão autenticada, com as notas marcadas como dados.
- A extensão não ganhou host permission nova: continua com `activeTab` + `scripting` (mais `storage`).

## Limitações

- O Claude só enxerga abas onde o PxA foi ligado pelo ícone (e cuja origem está liberada). Fechar a aba, navegar para outro documento ou desligar o PxA tira as anotações dela do servidor.
- No Chrome, a conexão se mantém sozinha. No Firefox/Zen, a página de eventos do background dorme; cada aba com o PxA ligado manda um ping a cada 20 segundos para mantê-la acordada. Sem nenhuma aba ligada a conexão pode cair, e ela volta quando o PxA de qualquer aba agir ou você clicar no ícone.
- Uma sessão do Claude Code por vez (uma porta, um servidor).
- Sem as anotações de abas onde o PxA não foi ligado e sem leitura com o navegador fechado.
- A Prévia de CSS é só visual (some ao recarregar) e é uma por aba: uma nova substitui a anterior. Uma página que reatribui `document.adoptedStyleSheets` o tempo todo pode fazer a Prévia piscar (o PxA a recoloca a cada quadro).
