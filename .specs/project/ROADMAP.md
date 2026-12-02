# Roadmap

**Milestone atual:** M1 — MVP Modo Anotação
**Status:** Implementado — aguardando verificação manual do dev (Firefox + fluxo real com o Claude Code)

---

## M1 — MVP Modo Anotação

**Objetivo:** Dá para anotar uma página em qualquer site, no Chrome e no Firefox, exportar e o Claude Code resolver a partir do export.
**Alvo:** Extensão carregável em modo dev nos dois navegadores, com todos os critérios P1 da spec verificados.

### Features

**Modo Anotação** - IMPLEMENTADA, verificação manual pendente (`.specs/features/2026-11-13-modo-anotacao/`, checklist em `manual-check.md`)

- Ativar/desativar pelo ícone e marcar elementos com nota
- Captura de contexto (URL, seletor, componente React/Vue, viewport/breakpoint, print, CSS)
- Painel quest log (listar, editar, excluir)
- Export `.zip` + copiar markdown

---

## M2 — Ponte com o Claude Code

**Objetivo:** O Claude Code lê as anotações direto da extensão, sem download.

### Features

**Servidor MCP local do PxA** - 1ª fatia IMPLEMENTADA em 2026-12-02, aguardando verificação manual e commit (`.specs/features/2026-12-02-ponte-mcp/`: servidor `pxa-mcp` + pareamento + Configurações + `list_annotations`/`get_annotation`/`resolve_annotation` + `highlight`). 2ª fatia IMPLEMENTADA em 2026-12-02, aguardando verificação manual e commit (`.specs/features/2026-12-02-mcp-variantes/`: `preview_css` + `propose_variants` com variantes 1–4, Misturar…, rodadas na anotação e no export, folha construída em `adoptedStyleSheets`). Próxima fatia: `ghost_overlay`; depois `annotate`. O desenho abaixo é a direção original; o que valeu está no spec/design da feature (ex.: sem ADR de transporte porque nenhuma permissão nova entrou; modelo push sem leitura com a aba fechada).

- **Ponte:** `npx pxa-mcp` fala stdio com o Claude Code e abre WebSocket em `127.0.0.1`; o background da extensão conecta com token de pareamento e checagem de `Origin`. Modelo **push** (a extensão manda cada mudança; o Claude lê mesmo com a aba fechada). Native Messaging fica como alternativa.
- **Básico:** `list_annotations`, `get_annotation` (print como imagem no resultado), `resolve_annotation` (item riscado + som de quest complete).
- **Claude agindo na página (o dev curtiu muito):**
  - `highlight(selector, msg)`: moldura pixel piscando + balão "é este aqui?".
  - `preview_css(selector, css)`: aplica o CSS ao vivo, só visual, via `<style data-pxa-ignore>` (sobrevive a re-render; style inline não), e o dev aprova no painel antes do Claude editar o código.
  - `ghost_overlay(id)`: print antigo semitransparente sobre a página atual, com slider de antes/depois.
  - `annotate(selector, nota)`: o Claude também anota ("quest log reverso"); precisa diferenciar visualmente das anotações do dev.
- **Variantes 1–4 (ideia do dev):** seletor `Variantes: [1] [2] [3] [4]` na anotação (padrão 1). O Claude chama `propose_variants(id, [{ label, css, porquê }])`; no painel, cartões tipo "escolha seu power-up", teclas `1`–`4` alternam ao vivo e `0` volta ao original; **Escolher** devolve a escolha ao Claude; **Misturar…** pede uma nova rodada ("cor do B com o espaçamento do C"). As escolhidas e as rejeitadas ficam salvas na anotação. Só CSS no 1º corte (`preview_dom` com texto/atributos depois). Custo ≈ N× tokens.
- **Tela de Settings (ideia do dev):** página de opções da extensão (`entrypoints/options/`) + item "Settings" no menu ⋮. Amplia o Perfil (`pxa:profile`) em vez de criar outro armazenamento. Seções:
  - **Conexão MCP:** status (conectado/reconectando), código de pareamento mostrado pelo servidor no terminal, Testar/Desconectar, **sites liberados** (o Claude só alcança essas origens).
  - **Claude:** variantes padrão (a anotação sobrescreve), "Claude pode…" por ferramenta (destacar, pré-visualizar ligados; anotar, recarregar aba desligados), pedir aprovação antes de editar.
  - **Captura:** print, CSS, erros do console, janela de erros.
  - **Perfil:** tema, som, mascote (já existe).
- **Ordem sugerida do 1º corte:** Settings + conexão → `highlight` → `preview_css` com variantes → `ghost_overlay`. `annotate` na segunda leva. (Feitos: Settings + conexão, `highlight`, `preview_css` com variantes; o `<style data-pxa-ignore>` acima virou folha construída, ver spike no design das Variantes.)
- **Antes de implementar:** ADR do transporte e de qualquer permissão nova em `.specs/decisions/`; confirmar se o WebSocket para localhost dispensa permissão no Firefox; o service worker MV3 só fica vivo com WebSocket a partir do Chrome 116 (mínimo hoje é 95).
**Configurações em janela na página** - FEITA em 2026-12-02 (`.specs/features/2026-12-02-ui-configuracoes-janela/`: ⋮ → Configurações abre janela arrastável, como Detector e Changelog; página de opções fica de reserva)
**Persistência de anotações por origem** - FEITA em 2026-11-14 (PERS-01, IndexedDB do site, pedido do dev)
**Changelog na extensão** - FEITA em 2026-11-16 (`.specs/features/2026-11-16-changelog/`: item Changelog no menu de ações + ponto de novidade)

### Sugestões (não pedidas pelo dev — avaliar antes de planejar)

- Atalho de teclado (`Alt+Shift+A`, via `commands` do manifest) para alternar o Modo Anotação. Removido do MVP (era ATAL-01) em 2026-11-13.

---

## Considerações Futuras

- Pet pixel art que reage a erros do console
- Raio-X responsivo (prints em vários breakpoints com 1 clique)
- Marcar anotação como resolvida + sons de "quest complete"
- Publicação na Chrome Web Store e AMO
