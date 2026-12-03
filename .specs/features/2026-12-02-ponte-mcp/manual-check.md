# Ponte MCP (fatia 1) — Checklist manual (dev)

Tudo que roda em Chromium está coberto por `npm test` e `npm run test:e2e` (`bridge.spec.ts`). Este checklist cobre o que só dá para ver à mão: o **Firefox/Zen** (o Playwright não carrega extensões no Firefox, então o keepalive de lá só se prova aqui) e o uso real com o Claude Code.

## Preparação

```bash
npm install
npm run build          # .output/chrome-mv3
npm run build:firefox  # .output/firefox-mv3
npm run build:mcp      # packages/pxa-mcp/dist/index.mjs
claude mcp add pxa -- node <caminho-do-repo>/packages/pxa-mcp/dist/index.mjs
```

Abra uma sessão nova do Claude Code (para subir o servidor). Tenha à mão uma página com anotações (ex.: um `localhost` seu) em duas abas da mesma origem.

- Chrome: `chrome://extensions` → Modo do desenvolvedor → Carregar sem compactação → `.output/chrome-mv3`.
- Firefox/Zen: `about:debugging#/runtime/this-firefox` → Este Firefox → Carregar extensão temporária → `.output/firefox-mv3/manifest.json`.

Rode o roteiro abaixo uma vez no Chrome e uma vez no Firefox/Zen (um navegador por vez, exceto no item "dois navegadores").

## Roteiro (Chrome e Firefox/Zen)

### Parear (CONE-01..06, CONE-10)

- [ ] Sem parear, pedir ao Claude "lista as anotações do PxA": a resposta explica como conectar (instalar, ligar, parear).
- [ ] Ligar o PxA numa aba. Pedir "conecta no PxA": o Claude mostra o código `PXA-XXXX` e o passo a passo.
- [ ] No ⋮ do Painel, abrir **Configurações** → **Conexão MCP**. Colar um código errado: mensagem de código inválido, continua "Não pareado".
- [ ] Colar o código certo e clicar **Parear**: mostra **Conectado**.
- [ ] Usar o mesmo código de novo (após novo pareamento) mostra "já foi usado"; um código com mais de 5 minutos mostra "expirado".
- [ ] **Testar** mostra "Servidor respondeu em N ms".
- [ ] Reiniciar a sessão do Claude Code: a tela passa por "Desconectado · reconectando…" e volta a **Conectado** sem novo pareamento (CONE-07).
- [ ] `ls -l ~/.config/pxa/token.json` mostra permissão `-rw-------`.

### Listar e ler (LER-01..07)

- [ ] "Lista as anotações do PxA": traz as anotações das abas ligadas, com número, estado, seletor e abas. Duas abas da mesma origem listam cada anotação **uma vez**.
- [ ] Criar, editar e excluir uma anotação no Painel: a lista do Claude muda em até 1 segundo.
- [ ] "Mostra a anotação N": o Claude recebe o contexto completo (como o `feedback.md`) **e o print**. Com Desenho, vem o print composto.
- [ ] Pedir um id inexistente: erro claro.
- [ ] Filtros: pedir só as `resolvida` e só de uma origem.

### Destaque (DEST-01..08)

- [ ] "Destaca a anotação N para eu confirmar": a página rola até o elemento, moldura pixel piscando e balão com a mensagem. Clicar **É esse**: o Claude recebe `sim` e o Destaque some.
- [ ] Repetir e clicar **Não é**: `não`.
- [ ] Repetir e apertar **Esc**: `dispensado`.
- [ ] Repetir e esperar 2 minutos: `sem resposta` e o Destaque some.
- [ ] Pedir um Destaque e, antes de responder, pedir outro na mesma aba: o primeiro devolve `substituído`.
- [ ] Rolar a página e redimensionar a janela com o Destaque aberto: moldura e balão acompanham o elemento.
- [ ] O Destaque não aparece num print (criar uma anotação com ele aberto) e fica no Shadow DOM.
- [ ] Seletor que não existe: o Claude recebe o erro na hora e nada aparece.

### Resolver e Reabrir (RESO-01..06, LER-07)

- [ ] Com o som ligado no Perfil, "resolve a anotação N com o resumo X": o item do Painel fica **riscado** com o resumo, o Marcador esmaece e toca o som de quest complete.
- [ ] Recarregar a página: continua riscado.
- [ ] Pedir para resolver de novo com outro resumo: o resumo muda e o som **não** toca.
- [ ] Exportar o `.zip`: `feedback.md` e `pxa.json` marcam a Resolvida com o resumo.
- [ ] Abrir o ⋮ do item → **Reabrir** numa aba: a anotação volta a aberta, sem o resumo. Na **outra aba da mesma origem** o mesmo vale, e ela não sobrescreve a primeira.

### Ociosidade e abas (CONE-11, LER-04)

- [ ] Deixar **uma** aba com o PxA ligado e nenhuma interação por **2 minutos**; depois pedir ao Claude para listar as anotações. Deve funcionar sem reparear (no Firefox/Zen é o ponto principal deste teste; se falhar, anotar o tempo até cair).
- [ ] Fechar a aba ligada e pedir a lista: as anotações dela saíram (o Claude avisa que não há aba ligada).
- [ ] Ligar o PxA de novo numa aba: as anotações voltam à lista, e a tela de Configurações mostra **Conectado** (reconexão pelo ícone).
- [ ] Navegar a aba para outro documento (mesmo na mesma origem): as anotações dela saem da lista até ligar o PxA de novo.

### Dois navegadores (CONE-12)

- [ ] Parear o Chrome e depois o Firefox/Zen (cada um com um código novo). Observar e anotar o que acontece com o Chrome: o servidor guarda um único token/`Origin`, então o pareamento novo pode invalidar o anterior (o Chrome passaria a ser negado em vez de "substituído"). Ver a nota em Resultado.
- [ ] Se os dois ficarem pareados (mesma `Origin`, como dois perfis do mesmo navegador), a conexão mais nova fica e a tela do outro mostra **Substituída por outro navegador**.
- [ ] Clicar **Reconectar** no navegador substituído: ele volta a ser o ativo e o outro mostra a substituição.

### Sites liberados (SITE-01..02)

- [ ] Em Configurações → **Sites liberados**, adicionar `http://localhost:3000` (ou a origem do seu teste): só essa origem aparece em `list_annotations`; pedir `get_annotation` de outra origem retorna "site não liberado".
- [ ] Digitar `foo` ou `localhost`: recusado com "Use uma origem como http://localhost:3000".
- [ ] Remover a origem pelo ✕: lista vazia, todas as abas ligadas voltam a aparecer ("Todas as abas com o PxA ligado").

### Claude pode… (CONF-03)

- [ ] Desligar **Destacar elemento**: `highlight` responde que o dev desligou a ação. Religar.
- [ ] Desligar **Resolver anotações**: `resolve_annotation` responde que o dev desligou a ação. Religar.

### Captura (CAPT-01..02)

- [ ] Desligar **Print**: uma anotação nova sai sem print (miniatura ausente; `get_annotation` sem imagem).
- [ ] Desligar **CSS**: a anotação nova sai sem CSS.
- [ ] Desligar **Erros do console**: o editor não lista erros e a anotação não os guarda.
- [ ] Mudar a **Janela de erros** (30 s, 1 min, 5 min): o editor passa a pegar erros dessa janela.
- [ ] Religar os três.

### Configurações: abrir e persistir (CONF-01..04)

- [ ] Abrir pelo **⋮ do Painel → Configurações**: abre numa aba própria com Conexão MCP, Claude pode…, Sites liberados, Captura e Perfil.
- [ ] Abrir pelas **opções da extensão do navegador** (Chrome: `chrome://extensions` → Detalhes → Opções da extensão; Firefox: `about:addons` → PixelAnnotator → Preferências): mesma tela.
- [ ] Mudar o **Tema** e o **Som** no Perfil com um Painel aberto em outra aba: o Painel reflete na hora.
- [ ] Fechar e reabrir o navegador, abrir Configurações: os ajustes continuam (no Firefox temporário, a extensão precisa ser carregada de novo; o pareamento e os ajustes devem ter sido mantidos se o `id` da extensão for o mesmo).
- [ ] **Porta:** mudar para outra (ex.: 7400) sem mudar o servidor: **Testar** diz "Nenhum servidor PxA na porta 7400". Subir o servidor com `PXA_PORT=7400` e **Testar** de novo: responde.
- [ ] **Desconectar:** volta a "Não pareado"; o Claude passa a responder "sem extensão conectada".

### Temas

- [ ] Repetir a leitura da tela de Configurações, do Destaque e do item Resolvido nos dois temas (Padrão e Noite): texto legível, contraste do balão, moldura visível, riscado do item visível.

## Só Firefox/Zen

- [ ] Em `about:debugging`, abrir o console do background da extensão: sem erro de CSP ao conectar em `ws://127.0.0.1:7357`.
- [ ] Origem da conexão (`moz-extension://…`) aceita pelo servidor: o log do servidor (stderr) mostra "extensão conectada".
- [ ] Com **duas** abas ligadas, fechar uma e esperar 2 minutos: a conexão continua (a aba restante mantém o keepalive).

## Resultado

(preencher pelo dev)
