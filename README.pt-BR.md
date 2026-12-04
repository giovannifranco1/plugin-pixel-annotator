<p align="center">
  <img src="media/icon.png" alt="Ícone do PixelAnnotator: alfinete rosa em pixel art" width="96">
</p>

<h1 align="center">PixelAnnotator (PxA)</h1>

<p align="center"><a href="README.md">English</a> · <b>Português</b></p>

<p align="center">
  Aponte, anote e mande pro Claude Code: feedback visual em lote, com tela, componente e print de cada ajuste
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-%E2%89%A5_116-4285F4?logo=googlechrome&logoColor=fff" alt="Chrome 116 ou mais novo">
  <img src="https://img.shields.io/badge/Firefox-%E2%89%A5_128-FF7139?logo=firefoxbrowser&logoColor=fff" alt="Firefox 128 ou mais novo">
  <img src="https://img.shields.io/badge/Manifest-V3-1a1226" alt="Manifest V3">
  <a href="https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest"><img src="https://img.shields.io/github/v/release/giovannifranco1/plugin-pixel-annotator?label=version" alt="Última versão"></a>
  <img src="https://img.shields.io/badge/permissões-activeTab_%2B_scripting_%2B_storage_%2B_alarms-ff3e7f" alt="Permissões: activeTab, scripting, storage e alarms">
  <a href="https://www.npmjs.com/package/pxa-mcp"><img src="https://img.shields.io/npm/v/pxa-mcp?label=pxa-mcp&color=cb3837&logo=npm" alt="pxa-mcp no npm"></a>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="Licença: MIT">
</p>

<p align="center">
  <img src="media/hero.png" alt="PxA no site pxa.com: quatro anotações feitas no desktop, no tablet e no mobile, com marcadores numerados nas cores de cada tela, o destaque de hover com tag e tamanho e o painel lateral listando cada anotação com o ícone e a largura da tela" width="900">
</p>

<p align="center"><sub>Anotações feitas em 1440px 🖥️, 820px 📟 e 390px 📱. Vistos no desktop, os marcadores do tablet e do mobile aparecem esmaecidos.</sub></p>

> [!NOTE]
> Pedir ajuste visual pro Claude costuma virar "esse botão aqui, nessa tela, quebrando no celular". O PxA resolve isso na própria página: você clica nos elementos, escreve o que precisa mudar, e cada anotação já leva o **seletor**, o **componente React/Vue**, a **largura da tela em px** (📱 mobile, 📟 tablet, 🖥️ desktop) e um **print recortado**. No fim, você copia um markdown compacto (ou exporta um `.zip`) pro Claude Code ou, no **modo Claude MCP**, manda direto pra sessão dele com um clique e acompanha o trabalho na própria página.

---

## Instalação

O PxA ainda não está nas lojas, mas instala em dois minutos, sem precisar de nada além do navegador.

| Navegador | Download |
|---|---|
| Chrome, Edge, Brave, Arc | [**pixel-annotator-chrome.zip**](https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest/download/pixel-annotator-chrome.zip) |
| Firefox 128 ou mais novo | [**pixel-annotator-firefox.zip**](https://github.com/giovannifranco1/plugin-pixel-annotator/releases/latest/download/pixel-annotator-firefox.zip) |

Os links baixam sempre a versão mais recente. As anteriores ficam na página de [Releases](https://github.com/giovannifranco1/plugin-pixel-annotator/releases).

Se o link der erro 404, a release com os zips ainda não foi publicada. Enquanto isso, gere o build pelos passos de [Para desenvolvedores](#para-desenvolvedores).

### Chrome, Edge, Brave e Arc

1. Baixe o `pixel-annotator-chrome.zip` e **descompacte** (duplo clique no arquivo).
2. Mova a pasta `pixel-annotator-chrome` para um lugar fixo, como Documentos. O navegador lê a extensão dessa pasta: se ela for apagada, o PxA some.
3. Abra a página de extensões digitando na barra de endereço:
   - Chrome e Arc: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
4. Ligue o **Modo do desenvolvedor** (no canto superior direito; no Edge, fica na barra lateral).
5. Clique em **Carregar sem compactação** e escolha a pasta `pixel-annotator-chrome`.
6. Clique no ícone de quebra-cabeça 🧩 da barra e fixe o PxA 📌.

### Firefox

1. Baixe o `pixel-annotator-firefox.zip`. Não precisa descompactar.
2. Digite `about:debugging#/runtime/this-firefox` na barra de endereço.
3. Clique em **Carregar extensão temporária…** e escolha o `pixel-annotator-firefox.zip`.
4. Clique no ícone de quebra-cabeça 🧩 da barra e fixe o PxA 📌.

> [!IMPORTANT]
> No Firefox, a extensão carregada assim some quando o navegador fecha. Para usar de novo, repita os passos 2 e 3.

### Atualizar para uma versão nova

- **Chrome e derivados:** baixe e descompacte o zip novo, substitua o conteúdo da pasta `pixel-annotator-chrome` e clique em ↻ no card do PxA em `chrome://extensions`.
- **Firefox:** carregue o zip novo como no passo 3.

### Para desenvolvedores

Para gerar o build a partir do código, é preciso ter Node 22 ou mais novo:

```bash
npm install
npm run build          # Chrome → .output/chrome-mv3
npm run build:firefox  # Firefox → .output/firefox-mv3
npm run zip            # zip do Chrome → .output/
npm run zip:firefox    # zip do Firefox → .output/
```

Carregue `.output/chrome-mv3` ou `.output/firefox-mv3/manifest.json` como nos passos acima. Depois de mudar o código, rode o build de novo e recarregue a extensão.

As releases saem sozinhas: o workflow `.github/workflows/release.yml` roda a cada tag de versão (criada pelo `git flow release finish`), gera os dois zips e anexa na release do GitHub. Para uma tag que já existe, rode o workflow **Release** pela aba Actions informando a tag.

## Como usar

> [!TIP]
> A interface vem em **inglês** por padrão. Para usar em português, abra o ⋮ do Painel → **Settings** → **Profile** → **Language** e escolha **Português**. Troca na hora, em todas as abas, sem perder anotações. Os nomes de botão deste README estão em português; os prints mostram a interface em inglês.

1. Abra a página que quer ajustar (o seu `localhost` ou qualquer site) e **clique no ícone do PxA**. O painel aparece e o modo anotação liga.
2. Passe o mouse: o elemento sob o cursor fica destacado com a tag e o tamanho (`button 120×40`).
3. **Clique no elemento**, escreva o que precisa mudar e aperte **Enter**. Shift+Enter quebra a linha e Esc cancela. O clique não dispara nada da página: nenhum link navega e nenhum botão é acionado.

   <img src="media/editor.png" alt="Editor de nota aberto sobre os botões See example e Docs de um card, com o elemento destacado" width="800">

4. Repita em quantos elementos quiser, inclusive em outras larguras. Abra o modo responsivo do DevTools (`Cmd+Shift+M` / `Ctrl+Shift+M`) e cada anotação guarda a largura em que foi feita.
5. Mande pro Claude Code. No modo **Copiar** (o padrão):
   - **Copiar markdown:** o resumo compacto vai para a área de transferência. É só colar no Claude Code. O botão de prancheta em cada anotação copia só ela.
   - **Exportar .zip** (menu de ações ⋮ no cabeçalho do painel): `feedback.md` completo com os prints em `shots/` e o `pxa.json`, que outro PxA consegue importar. Descompacte na pasta do projeto e peça *"resolve o feedback.md"*.

   No modo **Claude MCP** (seletor **Modo** no Painel), cada anotação vai direto pra sessão do Claude Code: veja [Modo Claude MCP](#modo-claude-mcp).
6. Clique no ícone de novo para sair. As anotações continuam salvas no site (veja *Nada se perde no refresh* em Recursos).

## Recursos

- **Marcadores numerados** sobre cada elemento anotado, na cor da tela em que você anotou: verde no mobile, amarelo no tablet e azul no desktop. Quando a largura atual é de outra categoria, o marcador fica esmaecido.
- **Contexto capturado em cada anotação:**
  - URL e rota
  - seletor CSS único, que ignora classes geradas por CSS-in-JS e CSS modules
  - largura e altura do viewport, breakpoint Tailwind (`base sm md lg xl 2xl`), DPR e orientação
  - CSS relevante, só o que difere do padrão do navegador
  - HTML do elemento
  - print recortado com o elemento contornado
- **Componente React e Vue:** nome do componente e cadeia de pais (`ClienteCard ← ClienteList ← Dashboard`). O arquivo de origem aparece quando o framework o expõe: Vue 2/3 e React até a versão 18 em dev.
- **Painel estilo quest log:** clique num item para rolar até o elemento, e use o ⋮ de cada item para **Editar**, **Desenhar no print** ou **Excluir**. A numeração nunca é reaproveitada.
- **Pensado para o mobile:** abaixo de 768px o painel se recolhe numa barra com o contador, para não cobrir a página. O ícone de exportar continua à mão.

  <img src="media/mobile.png" alt="Site pxa.com em 390px com dois marcadores verdes e o painel recolhido numa barra no rodapé" width="300">

- **Funciona em SPA:** ao trocar de rota sem reload, os marcadores mostram só as anotações da rota atual e o painel mantém todas.
- **UI isolada:** tudo roda em Shadow DOM, acima de qualquer `z-index`. O CSS da página não afeta o PxA e o CSS do PxA não afeta a página.
- **Diversão (tudo opcional, nada bloqueia o fluxo):**
  - **Mascote:** um alfinete pixel no cabeçalho do painel que fica feliz quando você anota, leva susto em anotação mobile, faz festa ao exportar e dorme depois de 60s parado. Com *reduzir movimento* ligado no sistema, ele só troca de quadro.
  - **Sons 8-bit:** desligados por padrão; ligue no alto-falante do painel. Gerados na hora com Web Audio, sem arquivos.
  - **Temas:** Padrão (claro, rosa) e Noite (escuro), em Configurações. As cores dos marcadores (mobile/tablet/desktop) não mudam.
  - **Segredo:** com o modo ligado, tente o Konami code. 🎮
- **Inglês ou português:** a interface, o markdown copiado, o `feedback.md`, o pedido mandado ao Claude e o Changelog seguem o idioma escolhido em Configurações → **Idioma** (inglês por padrão).
- **Nada se perde no refresh:** as anotações (com os prints) ficam salvas no próprio site. Recarregue, navegue ou feche o navegador: ao clicar no ícone de novo, tudo volta. Elas só saem com **Limpar tudo** ou excluindo uma a uma.
- **Erros do console junto da nota:** ao clicar para anotar, o PxA pega os erros de console e as falhas de rede do último minuto (`console.error`, exceções, promises rejeitadas, `fetch`/XHR com status ≥ 400 ou sem resposta). O editor mostra a lista e você remove o que não tem a ver antes de salvar. No painel o item ganha o selo `⚠ N`.
- **Desenho no print:** **Desenhar no print**, no ⋮ do item, abre o print num editor com pincel, seta, círculo e X, em rosa, amarelo ou ciano. Ctrl/Cmd+Z desfaz e Esc fecha sem salvar. O traço é pixelado, em blocos de 2px.

## Modo Claude MCP

Em vez de copiar e colar, o PxA conversa direto com o Claude Code por um servidor MCP local, o [`pxa-mcp`](https://www.npmjs.com/package/pxa-mcp). Você anota, clica na seta e o Claude recebe o pedido com o print. Enquanto ele trabalha, a anotação mostra um loading. Quando ele termina, aparece o resumo do que fez e um check verde no elemento.

<p align="center">
  <img src="media/claude.png" alt="Painel no modo Claude MCP com três anotações: a #1 resolvida, riscada, com o resumo do Claude e um balão para pedir ajuste; a #2 com três pontos de loading enquanto o Claude trabalha; a #3 com o brilho de Gerar variantes e a seta de enviar. Na página, o número 1 está verde com um check sobre o botão Install free" width="900">
</p>

### Instalar e conectar

Precisa do [Claude Code](https://docs.claude.com/claude-code) e do Node 20 ou mais novo. É uma vez só, e vale para todos os projetos.

1. Cadastre o servidor no Claude Code. O `npx` baixa o pacote do npm na hora, nada é instalado no seu projeto:

   ```bash
   claude mcp add pxa --scope user -- npx -y pxa-mcp
   ```

2. Abra o Claude Code (em qualquer projeto) e digite `/pxa:connect`. Ele mostra um código como `PXA-4F9K`.
3. No PxA, abra o ⋮ do Painel → **Configurações** (*Settings*) → **Conexão MCP** (*MCP connection*), cole o código e clique em **Parear** (*Pair*). O pareamento fica salvo para as próximas sessões.

Pronto: no Painel, troque o **Modo** para **Claude MCP**. O mascote do Claude no cabeçalho mostra a conexão: ponto verde conectado, amarelo conectando, vermelho sem conexão.

> [!TIP]
> Se a seta de enviar não fizer nada chegar na sessão, use **Copiar pedido** no aviso do envio e cole no Claude Code. Portas, variáveis de ambiente, segurança e o modo canal estão em [`packages/pxa-mcp/README.md`](packages/pxa-mcp/README.md).

### Como usar

1. Anote os elementos como sempre.
2. Clique na **seta** da anotação para mandar só ela, ou em **Enviar pro Claude** no rodapé para mandar todas as abertas. A seta vira três pontos enquanto o Claude trabalha, e isso continua mesmo quando o dev server recarrega a página depois que ele edita o código.
3. Quando o Claude resolve, a anotação fica riscada com o resumo dele e o número na página fica verde com um check.
4. Não gostou? Clique no **balão** ao lado e escreva o ajuste. Ele fica salvo com a seta de volta: mande quando quiser. O que já foi pro Claude não se edita mais, só ganha outra nota por cima.

**Variantes.** Ligue o brilho no canto do campo de nota (ou **Gerar variantes** no ⋮ da anotação) e o Claude propõe de 2 a 4 versões antes de mexer no código. Elas aparecem ao vivo na página: alterne com as teclas `1`–`4` (`0` volta ao original) e clique em **Escolher**, **Regerar** (pede outras) ou **Cancelar**. A recomendada é sempre a **A**. Quantas gerar fica em Configurações → **Variantes padrão**.

<p align="center">
  <img src="media/variants.png" alt="Seletor de variantes aberto ao lado do rodapé de um card, com três opções: A Highlighted example (recomendada, aplicada ao vivo, deixando o botão See example roxo), B Purple outline e C Docs as a link, e os botões Original, Regenerate, Cancel e Choose (interface em inglês)" width="900">
</p>

**Prévia de CSS.** O Claude pode aplicar CSS ao vivo na página para você aprovar antes de ele ir para o código: **OK** mantém, **Cancelar** tira e **Ajustar…** devolve um pedido em texto. A Prévia é só visual. Ela fica com o selo **Prévia** no Painel até o Claude resolver a anotação ou a página recarregar. Funciona em páginas com CSP, e dá para desligar em Configurações → **Pré-visualizar CSS**.

<p align="center">
  <img src="media/preview.png" alt="Janela Claude preview ao lado do botão Install free, já num rosa mais escuro com sombra, com a mensagem Darker pink, with a solid shadow underneath. Look good? e os botões Cancel, Adjust e OK (interface em inglês)" width="900">
</p>

**Projeto sem recarga automática?** O servidor avisa o Claude para rodar o build do seu projeto depois de editar e antes de marcar como resolvida, para a mudança chegar na página.

## Em equipe

- **Apresentar:** o item do menu de ações (⋮) passa pelas anotações uma a uma, como slides, numa call de revisão. A página escurece em volta do elemento e um cartão mostra a nota. Use → ou Espaço para avançar, ← para voltar, Home/End para ir à primeira/última e Esc para sair. Anotações de outra rota aparecem com o print e a rota; se a largura da tela for de outra categoria, o cartão avisa (*anotada em 📱 390px, você está em 🖥️ 1440px*).
- **Importar .zip** (menu de ações ⋮): abra o `.zip` que um colega exportou e os marcadores dele aparecem na sua página. As anotações importadas ganham números novos e guardam o original (`#3 de staging.app.com`). Se o `.zip` veio de outro site, o PxA avisa e importa mesmo assim. Importar o mesmo arquivo de novo não duplica nada. Elemento que o seletor não acha fica marcado como *elemento não encontrado* no painel, sem marcador. Só exports feitos a partir desta versão (com `pxa.json`) podem ser importados.

## O que o Claude Code recebe

**Copiar markdown:** 2 linhas por ajuste. O exemplo abaixo está em português; com a interface em inglês, os títulos e rótulos saem em inglês e a data em ISO (`2026-12-04 14:32`).

```markdown
# PxA · localhost:3000 · 2 ajustes visuais

- **#1** botões saindo pra fora do card
  📱 390px `base` · `/dashboard?tab=2` · `ClienteCard` `src/components/ClienteCard.tsx:42` · `[data-testid="cliente-card"] > div.card-footer`
- **#2** padding maior em cima
  🖥️ 1440px `xl` · `/dashboard` · `h1.page-title`
```

**Exportar .zip:** `pxa-feedback-AAAA-MM-DD-HHmm.zip`, com um `feedback.md` completo, os prints em `shots/01.png`, `shots/02.png`, … e o `pxa.json` (os mesmos dados para máquina, com versão de esquema, usado pelo Importar). Anotação com desenho leva o print desenhado em `shots/NN.png` e o original em `shots/NN-original.png`.

````markdown
## #1 · 📱 mobile · 390px (`base`) · `/dashboard?tab=2`

- **Componente:** `ClienteCard` ← `ClientesList` ← `DashboardPage` (React)
- **Seletor:** `[data-testid="cliente-card"] > div.card-footer`
- **Viewport:** 390×844 · DPR 3 · retrato
- **Print:** ![#1](shots/01.png)

**Nota:**

```text
botões saindo pra fora do card
```

**CSS relevante:**

```css
display: flex;
width: 420px;
gap: 16px;
padding: 8px;
```
````

Com erros anexados, a anotação ganha uma seção **Erros no console** e o markdown compacto ganha `⚠ N erros` na linha de metadados:

````markdown
**Erros no console:**

```text
14:30:05 console.error: TypeError: cliente is undefined ×3
14:30:08 rede: GET http://localhost:3000/api/clientes → 404
```
````

## Permissões e privacidade

- Pede só **`activeTab`**, **`scripting`**, **`storage`** e **`alarms`**. O PxA não lê nenhum site até você clicar no ícone naquela aba. O `storage` guarda suas preferências (tema, som, modo) e o pareamento com o Claude Code, no próprio navegador. O `alarms` acorda o background a cada 30 s para a conexão com o Claude Code não cair quando você sai da aba. Nenhuma das duas gera aviso na instalação.
- Nada sai do seu computador. Não há conta nem telemetria. O `.zip` é baixado direto e o markdown vai só para a sua área de transferência. No modo Claude MCP, as anotações vão só para o `pxa-mcp` rodando na sua máquina (`127.0.0.1`), com um token de pareamento.
- As anotações ficam salvas no **IndexedDB do próprio site** (banco `pxa-annotator`), no seu navegador. Por ser da origem do site, o JavaScript dele consegue ler esse banco: evite anotar dado sensível em site de terceiros. Se o navegador bloquear o IndexedDB, o PxA volta a guardar só na memória da aba e avisa antes de sair.
- Em páginas onde extensões não podem rodar (`chrome://`, lojas de extensão, visualizador de PDF), o ícone mostra um **!**.
- **Erros do console:** o registro começa quando você clica no ícone, não antes. Guarda no máximo 50 erros e, da rede, só método, URL e status, **nunca** corpo nem headers. A URL perde a query string e o fragmento, mas tokens que estejam **no caminho** da URL continuam lá: revise a lista no editor antes de salvar. Se a página bloquear o script (CSP, página especial), a anotação sai sem erros.
- **Importar** lê o `.zip` no próprio navegador, com limite de 50 MB no arquivo e 100 MB descompactados.

## Como funciona

São três partes, todas injetadas sob demanda quando você clica no ícone:

- **Background:** liga e desliga o modo e tira o print da aba (`tabs.captureVisibleTab`). As capturas entram numa fila, por causa do limite do navegador.
- **Annotator** (content script, isolated world): a UI em Shadow DOM, o estado das anotações, a captura de contexto, o recorte do print e o export (com [fflate](https://github.com/101arrowz/fflate)).
- **Probe** (main world): lê os internals do React (`__reactFiber$…`) e do Vue (`__vueParentComponent`, `__vue__`) que o content script não enxerga, e responde por `CustomEvent`. Se não houver framework ou a leitura falhar em 300ms, a anotação sai sem componente. Ele também envolve `console.error`, `fetch` e `XMLHttpRequest` (sempre chamando o que já estava lá, como Sentry) para o registro de erros.

Feito com [WXT](https://wxt.dev) e TypeScript, sem framework de UI.

## Desenvolvimento

```bash
npm run dev              # Chrome com recarga automática
npm run dev:firefox      # Firefox com recarga automática
npm test                 # testes unitários (Vitest)
npm run test:e2e         # E2E no Chromium com a extensão carregada (Playwright)
npm run compile          # checagem de tipos
npm run check:manifest   # confere que os builds pedem só activeTab + scripting + storage + alarms
npm run screenshots      # regenera os prints dos READMEs (media/)
npm run icons            # regenera os ícones pixel art
```

A lógica pura fica em `lib/`, com testes em `tests/unit/`. A extensão fica em `entrypoints/` e os testes E2E e as páginas de teste em `tests/e2e/`. As specs que guiaram o projeto (spec, design, tasks e decisões) estão em `.specs/`.

Todo texto visível passa por `defineMessages(en, pt)` (`lib/i18n.ts`): cada módulo declara os dois idiomas e lê o texto na hora de montar a UI. Os testes de unidade rodam em português (`tests/unit/setup.ts`) e os E2E também, com `tests/e2e/idioma.spec.ts` cobrindo o inglês padrão e a troca ao vivo.

## Roadmap

- **M1 — Modo Anotação** ✅ (este README)
- **Equipe e Claude** ✅: apresentação, desenho no print, importar sessão e erros do console
- **M2 — Ponte com o Claude Code** ✅: modo Claude MCP com o [`pxa-mcp`](https://www.npmjs.com/package/pxa-mcp), Prévia de CSS e variantes
- **Idioma** ✅: interface e export em inglês (padrão) ou português

## Licença

[MIT](LICENSE)
