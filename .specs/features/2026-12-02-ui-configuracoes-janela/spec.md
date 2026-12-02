# Configurações em janela na página — Especificação

> Escopo **Medium** (spec breve, sem design/tasks formais). Pedido do dev em 2026-12-02, antes da fatia 2 da Ponte MCP (variantes).

## Problema

O item **Configurações** do menu ⋮ abre a página de opções numa aba nova: o dev sai da página que está anotando para ajustar porta, Claude pode…, sites ou tema. O Detector e o Changelog já abrem como janela arrastável por cima da página.

## Objetivo

Configurações abre como janela arrastável dentro da página, com o mesmo conteúdo da página de opções. A página de opções do navegador continua existindo como reserva (abrir sem nenhuma aba com o PxA ligado, por exemplo para parear antes).

## Fora do escopo

- Mudar as seções, os campos ou as regras das Configurações (CONF/SITE/CAPT da Ponte MCP continuam valendo).
- Tirar a página de opções do manifest.
- Permissão nova.

## Critérios de aceite

1. QUANDO o dev escolhe **Configurações** no menu ⋮ ENTÃO o PxA DEVE abrir a janela "Configurações do PxA" sobre a página, dentro do Shadow DOM (`data-pxa-ignore`), sem abrir aba. (JANE-01)
2. A janela DEVE ser arrastável pela barra do título, como o relatório do Detector e o Changelog, e fechar pelo × e pelo Esc. Abrir de novo com ela aberta não cria outra. (JANE-02)
3. A janela DEVE ter as mesmas seções e comportamento da página de opções (Conexão MCP, Claude pode…, Sites liberados, Captura, Perfil): cada mudança grava no Perfil na hora e vale para as outras abas e para a página de opções. (JANE-03)
4. QUANDO o status da Ponte muda (conectando, conectado, desconectado, substituída) ENTÃO a janela aberta DEVE mostrar o status novo sem reabrir. O token continua só no background: nenhuma mensagem para a aba carrega o token. (JANE-04)
5. QUANDO o dev troca o tema na janela ENTÃO a janela e o Painel DEVEM trocar juntos; a janela usa as variáveis de tema do PxA, não as da página. (JANE-05)
6. A janela DEVE ter um botão "Abrir numa aba" que abre a página de opções do navegador (reserva). (JANE-06)
7. Digitar nos campos da janela (porta, código, sites) NÃO DEVE disparar atalhos do PxA nem criar anotação; cliques dentro da janela não anotam. (JANE-07)
8. Em telas estreitas (390px) a janela DEVE caber na tela, com rolagem interna, sem cobrir o botão de fechar. (JANE-08)
9. Desligar o PxA fecha a janela. (JANE-09)

## Rastreabilidade

| ID | Status | Testes |
|---|---|---|
| JANE-01 | Verified (unit + E2E) | `settings-window.test.ts`, `controller.test.ts`, `options-ui.test.ts`, E2E `bridge.spec.ts` |
| JANE-02 | Verified (unit + E2E) | `settings-window.test.ts`, E2E `bridge.spec.ts` (arraste, Esc) |
| JANE-03 | Verified (unit + E2E) | `settings-window.test.ts`, `options-ui.test.ts`, E2E `bridge.spec.ts` |
| JANE-04 | Verified (unit + E2E) | `settings-window.test.ts`, `bridge-router.test.ts`, E2E `bridge.spec.ts` (servidor cai) |
| JANE-05 | Verified (unit + E2E) | `settings-window.test.ts`, `options-ui.test.ts`, E2E `bridge.spec.ts` |
| JANE-06 | Verified (unit + E2E) | `settings-window.test.ts`, E2E `bridge.spec.ts` |
| JANE-07 | Verified (unit + E2E) | `settings-window.test.ts` |
| JANE-08 | Verified (unit + E2E) | `settings-window.test.ts`, E2E `bridge.spec.ts` (390px) |
| JANE-09 | Verified (unit + E2E) | `settings-window.test.ts`, E2E `bridge.spec.ts` |
