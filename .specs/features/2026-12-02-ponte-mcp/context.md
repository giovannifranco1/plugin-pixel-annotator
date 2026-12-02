# Ponte MCP — Contexto e decisões

Feature do M2 (ROADMAP). Ideias e direção discutidas com o dev em 2026-12-02 (ver ROADMAP, item "Servidor MCP local do PxA").

## Fatiamento (dev)

- **Fatia 1 (esta spec):** servidor MCP + pareamento + Configurações + ler anotações + resolver + destacar elemento.
- **Fatia 2 (spec própria, depois da 1 verde):** `preview_css` com variantes 1–4 + `ghost_overlay`. `annotate` (quest log reverso) fica para depois da fatia 2.

Defaults do processo mantidos (Complex): grill + discovery, revisores de spec e plano, subagentes com TDD, /simplify, suíte completa, commit perguntando.

## Decisões do grill (fatia 1)

| # | Decisão | Escolha do dev | Alternativas descartadas |
|---|---|---|---|
| D1 | Onde vive o servidor | **Pacote npm publicado** (`npx …`). Durante o desenvolvimento roda pelo caminho local; publicar é ação externa, só no release e com confirmação do dev. | Pasta no repo sem publicar; repo separado. |
| D2 | Pareamento | **Código via Claude:** a tool de pareamento devolve um código curto, o dev cola nas Configurações; token salvo nos dois lados, sem parear de novo. | Aprovar na extensão; sem pareamento (só `Origin`). |
| D3 | Duas sessões do Claude Code | **Uma por vez:** o primeiro servidor fica com a porta; os outros respondem que o PxA está conectado a outra sessão. | Hub compartilhado; porta por sessão. |
| D4 | O que o Claude enxerga | **Só abas com o PxA ligado.** A extensão manda o estado, o servidor guarda só em memória. Nada vai para disco fora do navegador. | Espelho em disco (`~/.pxa/`). |
| D5 | Resolver | **Fica marcada como resolvida** com o resumo do Claude: item riscado, Marcador esmaecido, som de quest complete; o dev pode reabrir; entra no export marcada. | Pedir aprovação antes; remover da lista. |
| D6 | Seções das Configurações | **Conexão MCP, Claude pode…, Sites liberados, Captura** + Perfil (já existe). | Só Conexão. |
| D7 | Destacar (`highlight`) | **Com resposta Sim/Não:** moldura pixel piscando + balão com botões "É esse" / "Não é"; a tool espera até 2 min e devolve a resposta. | Só apontar; apontar e deixar clicar outro. |
| D8 | Nome da tela | **Configurações** (UI em PT-BR). | Settings. |
| D9 | Chrome mínimo | **116** (WebSocket mantém o service worker vivo com keepalive). | Manter 95. |

## Abordagem de transporte (aprovada na conversa)

WebSocket em `127.0.0.1` aberto pelo servidor MCP (que fala stdio com o Claude Code); o background da extensão conecta. Native Messaging descartado por exigir manifesto instalado no SO, diferente por navegador, e permissão `nativeMessaging`.

## Riscos a resolver no Design (spike)

- **Firefox:** o background MV3 é event page com timer de inatividade (30s padrão) que só reinicia com **evento de extensão**; não há documentação de que mensagens de WebSocket contem. Hipóteses: reconectar ao acordar (mensagem do content script, `storage.onChanged`), ou `alarms` (permissão nova → ADR). Fonte: discussões da Mozilla (bug 1770696, discourse "How to stop a background script from going idle in MV3?").
- **Chrome:** keepalive a cada 20s mantém o service worker (Chrome 116+, doc oficial "Use WebSockets in service workers"). Falta confirmar se `ws://127.0.0.1` a partir da extensão dispensa host permission e não cai no Local Network Access.
- **Pacote npm:** nome, conta e processo de release; build do servidor separado do WXT.
