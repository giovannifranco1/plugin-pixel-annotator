# Changelog do PxA

O que mudou em cada versão. A mais nova fica em cima.

## 1.5.1 — 2026-12-03
- **Modo Claude MCP**: mande anotações direto pra sessão do Claude Code com o servidor `pxa-mcp` (npm).
- O Claude marca a anotação como Resolvida, com o resumo do que fez; o balão pede um ajuste por cima.
- Loading na anotação enquanto o Claude trabalha, mesmo quando a página recarrega.
- **Prévia de CSS** ao vivo na página: OK, Cancelar ou Ajustar….
- **Variantes**: o Claude propõe de 2 a 4 versões e você escolhe ao vivo (teclas 1–4).
- Configurações em janela na página: conexão, modo e o que o Claude pode fazer.
- **Changelog** no menu de ações: o que mudou em cada versão.
- A conexão com o Claude não cai mais ao trocar de aba; o som volta sozinho se travar.
- Versão da extensão corrigida (a 1.5.0 saiu marcada como 1.2.0).

## 1.2.0 — 2026-11-16
- Clicar numa anotação feita em outra rota leva até a URL onde ela foi feita e foca o elemento.
- O menu de ações fecha ao clicar fora dele.

## 1.1.0 — 2026-11-14
- Anotações salvas no site: não somem mais no refresh.
- **Detector**: lista cores, fontes e espaçamentos da página e aponta os que fogem do padrão.
- **Lupa**: zoom pixel com a cor em hex; clique copia.
- **Apresentar**: passa pelas anotações uma a uma (← → e Esc).
- Erros do console e de rede entram na anotação.
- Desenhar no print da anotação (pincel, seta e círculo).
- Importar o `.zip` exportado por outro PxA.
- Mascote, sons e os temas Padrão e Noite.
- Menu ⋮ no cabeçalho e em cada anotação.
- Importar `.zip` no Firefox/Zen corrigido.

## 1.0.0 — 2026-11-13
- Modo Anotação: marque qualquer elemento de qualquer site com uma nota.
- Captura de contexto: seletor, componente React/Vue, viewport, print e CSS.
- Painel com a lista de anotações (ir até, editar, excluir).
- Exportar `.zip` (feedback.md + prints) e copiar markdown para o Claude Code.
