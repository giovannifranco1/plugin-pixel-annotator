# Idioma da interface — Especificação

> **Status:** Concluída (2026-12-04), branch `feature/ui-idioma`, para a release 1.6.0.

## Problema

O PxA nasceu em português: painel, Configurações, toasts, export e Changelog. Para o time e para quem instala pelas lojas, o padrão precisa ser inglês, sem perder o português para quem prefere.

## Decisões do dev (2026-12-03)

| Pergunta | Resposta |
|---|---|
| Hotfix ou feature? | Feature + release 1.6.0. |
| Escopo | Interface + export. O `/pxa:connect` e os textos do `pxa-mcp` que citam a tela também. |
| Padrão | Inglês fixo (não segue o idioma do navegador). |

## Requisitos

| ID | Requisito | Status |
|---|---|---|
| IDIO-01 | Perfil ganha `locale` (`en` ou `pt`), padrão `en`; valor inválido volta a `en`. | Verified |
| IDIO-02 | Configurações → Perfil → **Language / Idioma**: seletor com English e Português (cada um no próprio nome). Grava na hora. | Verified |
| IDIO-03 | Trocar o idioma vale na hora em todas as abas: o PxA se desmonta e monta de novo no idioma novo, com as mesmas anotações, aberto se estava aberto e com a janela de Configurações aberta se estava. A página de opções se recria. | Verified |
| IDIO-04 | Todo texto visível da extensão (painel, editor, menus, toasts, tooltips, `aria-label`, janelas de Variantes/Prévia/Destaque, Raio-X, Configurações) existe nos dois idiomas. Português sem mudança. | Verified |
| IDIO-05 | Export no idioma escolhido: markdown copiado, `feedback.md` e o pedido mandado ao Claude. Datas em ISO no inglês (`2026-12-03 14:32`) e `dd/MM/aaaa` no português. | Verified |
| IDIO-06 | Changelog do menu em inglês (`CHANGELOG.en.md`) ou português (`CHANGELOG.md`), conforme o idioma. As duas versões têm as mesmas versões. | Verified |
| IDIO-07 | Manifesto (descrição da extensão) em inglês. | Verified |
| IDIO-08 | `pxa-mcp` 0.2.0: mensagens que citam rótulos da extensão (pareamento, porta ocupada, ação desligada, prompt `connect`) mostram o rótulo em inglês e em português. | Verified |

## Fora do escopo

- Detectar o idioma do navegador.
- Outros idiomas além de inglês e português.
- Traduzir specs, docs internas e comentários do código.

## Critérios de aceite

- Instalação nova abre em inglês.
- Trocar para Português em Configurações muda o painel aberto na hora, sem perder anotações.
- Testes de unidade continuam em `pt` (setup global) e cada módulo traduzido tem teste em `en`; os E2E rodam em `pt` e um E2E próprio cobre o padrão inglês e a troca ao vivo.
