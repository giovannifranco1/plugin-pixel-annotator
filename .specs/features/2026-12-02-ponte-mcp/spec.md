# Ponte MCP (fatia 1) — Especificação

## Problema

Hoje o Claude Code só recebe as anotações do PxA por arquivo: o dev exporta o `.zip` (ou copia o markdown) e entrega ao Claude. Não há volta: o Claude não consegue perguntar "é este elemento?" na tela do dev nem avisar que resolveu uma anotação. A Ponte MCP liga o Claude Code direto às abas onde o PxA está ligado, nos dois sentidos.

## Objetivos

- [ ] O Claude lista e lê as anotações das abas com o PxA ligado (com o print) sem nenhum download.
- [ ] O Claude aponta um elemento na tela do dev e recebe "É esse" / "Não é".
- [ ] O Claude marca uma anotação como resolvida e o dev vê isso no Painel.
- [ ] O dev pareia a extensão com o Claude uma vez, pela tela de Configurações, e controla o que o Claude pode fazer.
- [ ] Nenhuma permissão nova no manifest além do que esta spec registra.

## Fora do Escopo

| Item | Motivo |
|---|---|
| `preview_css` com variantes 1–4 e `ghost_overlay` | Fatia 2, spec própria. |
| `annotate` (o Claude anota; quest log reverso) | Depois da fatia 2 (ROADMAP). |
| Várias sessões do Claude ao mesmo tempo (hub) | D3: uma por vez. |
| Espelho das anotações em disco / leitura com o navegador fechado | D4. |
| Publicar o pacote no npm nesta feature | D1: o pacote fica publicável; publicar é ação externa, feita no release e com confirmação do dev. |
| Anotações de abas onde o PxA não foi ligado | Sem host permission ampla (CLAUDE.md). |
| Ideias adiadas do M2 (prioridade, `next_quest`, gravação de fluxo, `to_issue`…) | STATE.md, Ideias adiadas. |

---

## Glossário

| Termo | Definição canônica | Fonte |
|---|---|---|
| Ponte | A ligação entre a extensão e o Claude Code: servidor MCP local + conexão WebSocket com o background. | conversa 2026-12-02 |
| Servidor PxA | Processo Node que o Claude Code sobe (stdio) e que expõe as ferramentas MCP do PxA; abre o WebSocket em `127.0.0.1`. | D1 |
| Pareamento | Troca única que autoriza a extensão a falar com o Servidor PxA: código de pareamento → token salvo nos dois lados. | D2 |
| Código de pareamento | Código curto e temporário (ex.: `PXA-4F9K`) que o Claude mostra e o dev cola nas Configurações. | D2 |
| Aba ligada | Aba onde o PxA foi ativado pelo ícone e cuja origem está liberada. Só ela é visível ao Claude. | D4 |
| Sites liberados | Lista de origens que o Claude pode alcançar; vazia = todas as Abas ligadas. | D6 |
| Configurações | Tela de ajustes da extensão (Conexão MCP, Claude pode…, Sites liberados, Captura, Perfil). | D8 |
| Settings | NÃO usar na UI — usar `Configurações`. | D8 |
| Resolvida | Estado de uma Anotação marcada pelo Claude como resolvida, com resumo; o dev pode reabrir. | D5 |
| Destaque | Moldura pixel piscando + balão com pergunta que o Claude põe num elemento; o dev responde "É esse" / "Não é". | D7 |

---

## User Stories

### P1: Parear a extensão com o Claude ⭐ MVP

**User Story**: Como dev, quero conectar o PxA à minha sessão do Claude Code uma vez para que o Claude enxergue minhas anotações sem eu exportar nada.

**Por que P1**: sem a conexão nenhuma outra história funciona.

**Critérios de Aceite**:

1. QUANDO o Claude Code sobe o Servidor PxA ENTÃO o servidor DEVE abrir um WebSocket em `127.0.0.1` na porta **7357** (ou a da variável `PXA_PORT`) e expor as ferramentas MCP. A seção Conexão MCP DEVE ter o campo Porta (padrão 7357) para casar com o servidor. (CONE-01)
2. QUANDO a porta já está ocupada ENTÃO toda ferramenta DEVE responder que o PxA está conectado a outra sessão do Claude (ou que a porta está ocupada por outro programa, se quem responde não é um Servidor PxA), sem derrubar o servidor; ele DEVE tentar ocupar a porta de novo a cada 5 s e assumir quando ela ficar livre. (CONE-02)
3. QUANDO o Claude chama a ferramenta de pareamento ENTÃO o servidor DEVE devolver um Código de pareamento válido por 5 minutos e de uso único. (CONE-03)
4. QUANDO o dev cola um código válido nas Configurações ENTÃO a extensão DEVE abrir uma conexão **sem token**, cuja única mensagem aceita é o pedido de pareamento com o código; o servidor DEVE responder com o token (ou o erro) e fechar essa conexão. A extensão DEVE guardar o token, reconectar autenticada e mostrar "Conectado"; o servidor DEVE guardar o token (com a `Origin` usada no pareamento) em `~/.config/pxa/` para as próximas sessões. (CONE-04)
5. QUANDO uma conexão chega com `Origin` que não é `chrome-extension://…` nem `moz-extension://…` ENTÃO o servidor DEVE recusá-la já no handshake. QUANDO uma conexão autenticada traz token inválido ou `Origin` diferente da registrada no pareamento ENTÃO o servidor DEVE recusá-la. Na conexão sem token, só são aceitos o pedido de pareamento e a sondagem do Testar (CONE-09); qualquer outra mensagem fecha a conexão. (CONE-05)
6. QUANDO o código é inválido ou expirou ENTÃO as Configurações DEVEM dizer isso e continuar "Não pareado". (CONE-06)
7. QUANDO o servidor cai ou o Claude Code fecha ENTÃO a extensão DEVE mostrar "Desconectado" e tentar reconectar sozinha (com intervalo crescente), sem pedir pareamento de novo. (CONE-07)
8. QUANDO o dev clica Desconectar ENTÃO a extensão DEVE fechar a conexão e esquecer o token (volta a "Não pareado"). (CONE-08)
9. QUANDO o dev clica Testar pareado ENTÃO as Configurações DEVEM mostrar se o servidor respondeu e em quanto tempo; sem pareamento, Testar DEVE só dizer se há um Servidor PxA na porta (sem token, sem dados). (CONE-09)
10. QUANDO uma ferramenta é chamada sem extensão conectada ENTÃO ela DEVE responder como conectar (instalar, ligar o PxA, parear). (CONE-10)
11. QUANDO a conexão fica ociosa ENTÃO ela DEVE continuar de pé no Chrome 116+ (keepalive). No Firefox o comportamento é definido pelo spike do Design; o mínimo aceito é reconectar sozinha quando o PxA de qualquer aba voltar a agir. (CONE-11)
12. QUANDO um segundo navegador pareado conecta ENTÃO o servidor DEVE ficar com a conexão mais nova e fechar a anterior com o motivo "substituída por outro navegador". (CONE-12)

**Teste Independente**: subir o servidor localmente, chamar a ferramenta de pareamento, colar o código nas Configurações e ver "Conectado"; reiniciar o servidor e ver a reconexão sem novo pareamento.

---

### P1: Ler as anotações pelo Claude ⭐ MVP

**User Story**: Como dev, quero que o Claude leia as anotações das minhas abas, com o print, para ele resolver sem eu exportar.

**Por que P1**: é o motivo da ponte (substitui o `.zip`).

**Critérios de Aceite**:

1. QUANDO o Claude chama `list_annotations` ENTÃO o servidor DEVE devolver as anotações de todas as Abas ligadas: id, número, nota, URL, seletor, componente, breakpoint, estado (aberta/resolvida) e a aba. Filtros opcionais por origem e por estado. (LER-01)
2. QUANDO o Claude chama `get_annotation(id)` ENTÃO o servidor DEVE devolver o mesmo contexto do `feedback.md` daquela anotação (CSS, HTML, erros, viewport, componente) e o print como imagem (o composto, se houver Desenho). (LER-02)
3. QUANDO o dev cria, edita, exclui, resolve ou reabre uma anotação ENTÃO o servidor DEVE refletir a mudança em até 1 segundo. (LER-03)
4. QUANDO a aba fecha, faz qualquer navegação de documento (mesmo na mesma origem: o annotator injetado some) ou o PxA é desligado ENTÃO as anotações dela DEVEM sair do servidor, a menos que outra Aba ligada da mesma origem continue enviando. (LER-04)
7. QUANDO duas Abas ligadas são da mesma origem ENTÃO o servidor DEVE identificar cada anotação por (origem, id) e listá-la **uma vez**, com a lista de abas onde ela está; vale o estado enviado por último. `get_annotation` lê esse estado; `resolve_annotation` e Reabrir DEVEM ser aplicados em **todas** as Abas ligadas da origem, para que nenhuma sobrescreva a outra no IndexedDB. Sincronizar outras edições entre abas fica fora (já é assim hoje). (LER-07)
5. QUANDO o id não existe ENTÃO `get_annotation` DEVE responder com erro claro. (LER-05)
6. QUANDO a extensão (re)conecta ENTÃO ela DEVE enviar o estado completo de todas as Abas ligadas. (LER-06)

**Teste Independente**: com duas abas ligadas, `list_annotations` traz as anotações das duas; excluir uma no Painel some da lista; `get_annotation` traz o print.

---

### P1: Destacar um elemento para o dev ⭐ MVP

**User Story**: Como dev, quero que o Claude aponte na minha tela o elemento que ele entendeu para eu confirmar com um clique.

**Por que P1**: tira a ambiguidade do "qual elemento?" e testa a ponte nos dois sentidos.

**Critérios de Aceite**:

1. QUANDO o Claude chama `highlight` com uma anotação ou um seletor (e a aba) e uma mensagem ENTÃO a página DEVE rolar até o elemento e mostrar a moldura pixel piscando e o balão com a mensagem e os botões "É esse" e "Não é". (DEST-01)
2. QUANDO o dev clica num botão ENTÃO a ferramenta DEVE devolver "sim" ou "não" e o Destaque DEVE sumir. (DEST-02)
3. QUANDO passam 2 minutos sem resposta ENTÃO a ferramenta DEVE devolver "sem resposta" e o Destaque DEVE sumir. (DEST-03)
4. QUANDO o dev aperta Esc ENTÃO o Destaque DEVE sumir e a ferramenta DEVE devolver "dispensado". (DEST-04)
5. QUANDO o seletor não acha elemento ou a aba não está ligada ENTÃO a ferramenta DEVE responder erro na hora, sem mostrar nada. (DEST-05)
6. QUANDO chega um Destaque novo com outro aberto ENTÃO o anterior DEVE sumir e devolver "substituído". (DEST-06)
7. QUANDO o elemento se move (scroll, resize) ENTÃO a moldura e o balão DEVEM acompanhá-lo. (DEST-07)
8. QUANDO o Destaque aparece ENTÃO ele DEVE ficar no Shadow DOM do PxA, marcado `data-pxa-ignore`, e não entrar em prints. (DEST-08)

**Teste Independente**: chamar `highlight` numa fixture e clicar "É esse"; a ferramenta devolve "sim".

---

### P1: Resolver uma anotação ⭐ MVP

**User Story**: Como dev, quero ver no Painel o que o Claude já resolveu, com o resumo dele, para revisar e reabrir se não ficou bom.

**Por que P1**: fecha o ciclo anotar → resolver.

**Critérios de Aceite**:

1. QUANDO o Claude chama `resolve_annotation(id, resumo)` ENTÃO a anotação DEVE ficar Resolvida com o resumo e a data. (RESO-01)
2. QUANDO uma anotação fica Resolvida ENTÃO o item do Painel DEVE aparecer riscado com o resumo, o Marcador esmaecido e, com o som ligado no Perfil, tocar o som de quest complete. (RESO-02)
3. QUANDO o dev escolhe Reabrir no ⋮ do item ENTÃO a anotação DEVE voltar a aberta, sem o resumo. (RESO-03)
4. QUANDO o dev exporta ENTÃO o `feedback.md` e o `pxa.json` DEVEM marcar as Resolvidas com o resumo, em campos **opcionais** e sem subir o `schemaVersion` (continua 1, para builds antigos do PxA ainda importarem); um `.zip` antigo, sem esses campos, continua importando. (RESO-04)
5. QUANDO a página recarrega ENTÃO o estado Resolvida DEVE continuar (IndexedDB). (RESO-05)
6. QUANDO a anotação já está Resolvida ENTÃO `resolve_annotation` DEVE atualizar o resumo, sem tocar o som de novo. (RESO-06)

**Teste Independente**: resolver pela ferramenta, ver o item riscado, recarregar, continuar riscado; Reabrir volta ao normal.

---

### P1: Tela de Configurações ⭐ MVP

**User Story**: Como dev, quero uma tela de Configurações para conectar ao Claude e decidir o que ele e a captura podem fazer.

**Por que P1**: é onde o pareamento acontece.

**Critérios de Aceite**:

1. QUANDO o dev escolhe "Configurações" no menu ⋮ do Painel ou abre as opções da extensão no navegador ENTÃO a tela DEVE abrir numa aba própria com as seções Conexão MCP, Claude pode…, Sites liberados, Captura e Perfil. (CONF-01)
2. QUANDO o dev muda qualquer ajuste ENTÃO ele DEVE valer na hora para todas as abas e continuar depois de reiniciar o navegador. (CONF-02)
3. QUANDO o dev desliga "Destacar" ou "Resolver" em Claude pode… ENTÃO a ferramenta correspondente DEVE responder ao Claude que o dev desligou essa ação. Padrão: as duas ligadas. (CONF-03)
4. QUANDO a lista de Sites liberados está vazia ENTÃO todas as Abas ligadas DEVEM ser visíveis; QUANDO tem itens ENTÃO só as origens da lista DEVEM ser enviadas ao servidor e as ferramentas DEVEM recusar as outras como "site não liberado". (SITE-01)
5. QUANDO o dev adiciona uma origem inválida ENTÃO a tela DEVE recusar com mensagem; uma origem válida é normalizada (`esquema://host[:porta]`). (SITE-02)
6. QUANDO o dev desliga Print em Captura ENTÃO as anotações novas DEVEM ser criadas sem print; CSS desligado → sem CSS; Erros desligado → o editor não mostra erros e a anotação não os guarda. Padrão: tudo ligado. (CAPT-01)
7. QUANDO o dev escolhe a janela de erros (30 s, 1 min, 5 min) ENTÃO o pedido de erros DEVE usar essa janela. Padrão: 1 min (atual). (CAPT-02)
8. QUANDO o dev muda tema ou som no Perfil das Configurações ENTÃO o Painel aberto DEVE refletir na hora, igual ao Perfil de hoje. (CONF-04)

**Teste Independente**: abrir Configurações pelo ⋮, desligar Print, anotar e ver a anotação sem print; adicionar `http://localhost:3000` aos Sites liberados e ver outra origem sumir do `list_annotations`.

---

## Casos Limite

- QUANDO o dev desliga o PxA na aba com um Destaque aberto ENTÃO o Destaque DEVE sumir e a ferramenta devolver "dispensado".
- QUANDO duas abas da mesma origem estão ligadas ENTÃO `highlight` por anotação ou seletor sem aba DEVE escolher a aba usada mais recentemente (LER-07 cobre a lista e o resolver).
- QUANDO o service worker/event page reinicia ENTÃO a extensão DEVE reconectar e reenviar o estado (LER-06) sem ação do dev.
- QUANDO o print de uma anotação é muito grande ENTÃO `get_annotation` DEVE enviá-lo mesmo assim, ou redimensionado, nunca falhar a ferramenta inteira.
- QUANDO o token salvo no servidor some (ex.: arquivo apagado) ENTÃO a extensão DEVE cair em "Não pareado" com a dica de pedir um código novo ao Claude.
- QUANDO a mensagem do Destaque é longa ENTÃO o balão DEVE limitar o tamanho e quebrar linha, sem cobrir a tela toda.

---

## Rastreabilidade de Requisitos

| ID | Story | Fase | Status |
|---|---|---|---|
| CONE-01..12 | P1: Parear | Execute | Implementada (unit + E2E `bridge.spec.ts`) |
| LER-01..07 | P1: Ler | Execute | Implementada (unit + E2E) |
| DEST-01..08 | P1: Destacar | Execute | Implementada (unit + E2E) |
| RESO-01..06 | P1: Resolver | Execute | Implementada (unit + E2E) |
| CONF-01..04, SITE-01..02, CAPT-01..02 | P1: Configurações | Execute | Implementada (unit + E2E) |

**Cobertura:** 41 requisitos, todos mapeados nas 18 tasks de `tasks.md` e implementados. Falta a verificação manual do dev (`manual-check.md`).

---

## Critérios de Sucesso

- [ ] Fluxo real verificado pelo dev no Chrome e no Firefox: parear, `list_annotations`, `get_annotation` com print, `highlight` com resposta, `resolve_annotation` visto no Painel.
- [x] `npm test`, `npm run test:e2e`, `npm run compile` e `npm run check:manifest` verdes, com testes nomeados pelos IDs.
- [x] Pacote do servidor pronto para publicar (bin, build, README de instalação), sem publicar.

---

## Notas Técnicas

- **Permissões:** `activeTab` + `scripting` + `storage` hoje. Qualquer permissão nova (ex.: `alarms` para o keepalive no Firefox) precisa de ADR em `.specs/decisions/`. `minimum_chrome_version` sobe para `116` (D9); `check:manifest` atualizado.
- **Visibilidade:** só Abas ligadas (D4): o background só fala com abas onde o annotator foi injetado; nada de host permission nova. Com só `activeTab`, o background não lê `tab.url` depois de navegar: a saída da aba vem do content script (`pagehide`) + `tabs.onRemoved`.
- **Disco no servidor:** a única coisa gravada fora do navegador é o token do pareamento (+ a `Origin` registrada), em `~/.config/pxa/`. Exceção explícita ao D4, que trata de dados de anotação.
- **Abrir Configurações pelo ⋮:** content script não chama `runtime.openOptionsPage`; vai por mensagem ao background. A página entra como `options_ui` no manifest (não é permissão).
- **Configurações:** reaproveitar o `ProfileStorage` (`storage.local`, fila ler → modificar → gravar, `onChanged`) em vez de outro armazenamento.
- **UI:** Destaque no Shadow DOM do `<pxa-root>`, escondido no print (como o resto da UI). A página de Configurações é uma página da extensão (fora da página do site), com a mesma estética pixel e os temas.
- **Scopes afetados:** `background`, `content`, `ui`, `export`, `build`, `specs` + o pacote do servidor (scope novo `mcp`, a registrar no CLAUDE.md).
- **Riscos para o Design (spike):** keepalive no Firefox; `ws://127.0.0.1` sem host permission e fora do Local Network Access no Chrome; nome do pacote npm.
