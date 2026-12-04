import { describe, expect, test } from 'vitest'
import { setLocale } from '@/lib/i18n'
import { renderCompactMarkdown, renderMarkdown, section } from '@/lib/markdown'
import { annotation, TWO } from './fixtures/annotations'
import type { VariantRound } from '@/lib/types'

const meta = { origin: 'localhost:3000', generatedAt: new Date(2026, 10, 13, 14, 32) }

function fencesBalanced(md: string): boolean {
  const lines = md.split('\n')
  let open: string | null = null
  for (const line of lines) {
    const m = /^(`{3,})(.*)$/.exec(line)
    if (!m) continue
    if (open === null) open = m[1] ?? null
    else if (m[1] === open && m[2] === '') open = null
  }
  return open === null
}

describe('markdown', () => {
  test('EXPO-02 snapshot com links de imagem', () => {
    expect(renderMarkdown(TWO, meta)).toMatchSnapshot()
  })

  test('EXPO-02 cabeçalho tem origem, data dd/MM/yyyy HH:mm, total e instrução', () => {
    const md = renderMarkdown(TWO, meta)
    expect(md).toContain('# Feedback PxA — localhost:3000')
    expect(md).toContain('- **Gerado em:** 13/11/2026 14:32')
    expect(md).toContain('- **Anotações:** 2')
    expect(md).toContain('**Para o Claude Code:**')
    expect(md).toContain('---\n\n## #1 ')
  })

  test('RESO-04 feedback.md mostra Resolvida com o resumo, sem emoji', () => {
    const resolved = { ...TWO[0]!, resolution: { summary: 'padding corrigido', at: '2026-12-02T10:00:00.000Z' } }
    const md = renderMarkdown([resolved, TWO[1]!], meta)
    expect(md).toMatch(/## #1 .*\n\n\*\*Resolvida\*\* \(2026-12-02\): padding corrigido\n/)
    expect(md.match(/Resolvida/g)).toHaveLength(1)
    expect(renderCompactMarkdown([resolved], meta)).toContain('**Resolvida** (2026-12-02): padding corrigido')
    expect(renderCompactMarkdown([TWO[1]!], meta)).not.toContain('Resolvida')
  })

  test('EXPO-02 omite componente quando null', () => {
    const md = renderMarkdown([TWO[1]!], meta)
    expect(md).not.toContain('**Componente:**')
    expect(md).not.toContain('**Arquivo:**')
    expect(renderMarkdown([TWO[0]!], meta)).toContain('- **Componente:** `ClienteCard` ← `ClientesList` ← `DashboardPage` (React)')
  })

  test('EXPO-03 copiar é compacto: 2 linhas por anotação com nota, tela, rota, componente e seletor', () => {
    expect(renderCompactMarkdown(TWO, meta)).toBe(
      [
        '# PxA · localhost:3000 · 2 ajustes visuais',
        '',
        '- **#1** botões saindo pra fora do card',
        '  📱 390px `base` · `/dashboard?tab=2` · `ClienteCard` `src/components/ClienteCard.tsx:42` · `[data-testid="cliente-card"] > div.card-footer`',
        '- **#2** padding maior em cima',
        '  🖥️ 1440px `xl` · `/dashboard` · `h1.page-title`',
        '',
      ].join('\n'),
    )
  })

  test('EXPO-03 copiar não leva CSS, HTML, viewport detalhado nem print', () => {
    const md = renderCompactMarkdown(TWO, meta)
    for (const cut of ['CSS', 'HTML', '```', 'DPR', 'Print', 'shots/', 'Viewport']) expect(md, cut).not.toContain(cut)
  })

  test('EXPO-03 nota com várias linhas continua dentro do item', () => {
    const md = renderCompactMarkdown([annotation(1, { note: 'linha 1\nlinha 2', component: null })], meta)
    expect(md).toContain('- **#1** linha 1\n  linha 2\n  📱 390px')
    expect(md).toContain('# PxA · localhost:3000 · 1 ajuste visual')
  })

  test('caso limite: nota com crases continua cercada', () => {
    const md = renderMarkdown([annotation(1, { note: 'use ```js``` aqui' })], meta)
    expect(md).toContain('````text\nuse ```js``` aqui\n````')
    expect(fencesBalanced(md)).toBe(true)
  })

  test('EXPO-02 mostra "(truncado em 2.000 caracteres)" só quando truncado', () => {
    expect(renderMarkdown([TWO[1]!], meta)).toContain('(truncado em 2.000 caracteres)')
    expect(renderMarkdown([TWO[0]!], meta)).not.toContain('truncado')
  })

  const at = (h: number, m: number, sec: number) => new Date(2026, 10, 14, h, m, sec).toISOString()
  const errors = [
    { kind: 'console' as const, message: 'TypeError: x is undefined', at: at(14, 30, 5), count: 3 },
    { kind: 'exception' as const, message: 'Uncaught ReferenceError: foo', at: at(14, 30, 6), count: 1, source: 'http://localhost:3000/main.js:42' },
    { kind: 'rejection' as const, message: 'Error: timeout', at: at(14, 30, 7), count: 1 },
    { kind: 'network' as const, message: 'GET http://localhost:3000/api/x → 404', at: at(14, 30, 8), count: 1, method: 'GET', url: 'http://localhost:3000/api/x', status: 404 },
  ]

  test('ERRO-05 seção "Erros no console" em bloco text, com horário, tipo, origem e ×N', () => {
    const md = renderMarkdown([annotation(1, { errors })], meta)
    expect(md).toContain([
      '**Erros no console:**',
      '',
      '```text',
      '14:30:05 console.error: TypeError: x is undefined ×3',
      '14:30:06 erro: Uncaught ReferenceError: foo (http://localhost:3000/main.js:42)',
      '14:30:07 promise rejeitada: Error: timeout',
      '14:30:08 rede: GET http://localhost:3000/api/x → 404',
      '```',
    ].join('\n'))
    expect(fencesBalanced(md)).toBe(true)
  })

  test('ERRO-05 sem erros, sem seção (export do M1 inalterado)', () => {
    expect(renderMarkdown(TWO, meta)).not.toContain('Erros no console')
  })

  test('ERRO-05 compacto ganha só "⚠ N erros" na linha de metadados', () => {
    const md = renderCompactMarkdown([annotation(1, { errors, component: null }), annotation(2, { errors: [errors[0]!], component: null })], meta)
    expect(md).toContain('· `[data-testid="cliente-card"] > div.card-footer` · ⚠ 4 erros\n')
    expect(md).toContain('· ⚠ 1 erro\n')
    expect(md).not.toContain('TypeError')
  })

  test('DESE-03 print com Desenho aponta o composto e cita o original', () => {
    const drawing = { strokes: [], block: 2, composite: new Blob() }
    expect(renderMarkdown([annotation(3, { drawing })], meta)).toContain('- **Print:** ![#3](shots/03.png) (com desenho; original em `shots/03-original.png`)')
  })

  test('IMPO-03 anotação importada diz de onde veio', () => {
    const md = renderMarkdown([annotation(4, { importedFrom: { origin: 'https://staging.app.com', number: 3 } })], meta)
    expect(md).toContain('- **Importada de:** `staging.app.com` (#3)')
  })

  test('LER-02 section com print anexado troca o link do arquivo por "imagem anexada"', () => {
    const drawing = { strokes: [], block: 2, composite: new Blob() }
    expect(section(annotation(1, { shotPartial: true }), { print: 'attached' })).toContain('- **Print:** imagem anexada (print parcial)\n')
    expect(section(annotation(3, { drawing }), { print: 'attached' })).toContain('- **Print:** imagem anexada (com desenho)\n')
    expect(section(annotation(2, { shot: null }), { print: 'attached' })).toContain('- **Print:** indisponível')
    expect(section(annotation(2), { print: 'too-big' })).toContain('- **Print:** não enviado (grande demais)')
    expect(section(annotation(1))).toContain('](shots/01.png)')
  })

  describe('variantes', () => {
    const at = (h: number, m: number) => new Date(2026, 11, 2, h, m).toISOString()
    const A = { label: 'Mais ar', why: 'padding maior no rodapé', css: '.card-footer { padding: 16px; }' }
    const B = { label: 'Compacto', why: 'menos espaço', css: '.card-footer {\n  padding: 4px;\n}' }
    const C = { label: 'Quebra', why: 'botões empilhados', css: '.card-footer { flex-wrap: wrap; }' }
    const rounds: VariantRound[] = [
      { at: at(10, 0), requested: 2, variants: [A, B, C], outcome: { kind: 'regerar' } },
      { at: at(10, 7), requested: 2, variants: [A, B], outcome: { kind: 'escolhida', index: 1 } },
    ]

    test('AJUS-02 ajustes pedidos depois do envio: seção numerada com o resumo; no compacto, o último', () => {
      const followUps = [{ note: 'mais largo', at: '2026-12-03T10:00:00.000Z', after: 'centralizei' }, { note: 'agora azul', at: '2026-12-03T11:00:00.000Z' }]
      const md = section(annotation(1, { followUps }))
      expect(md).toContain('**Ajustes pedidos depois do envio** (o último é o pedido atual; a nota acima é o pedido original):\n\n1. Depois de "centralizei": mais largo\n2. agora azul\n')
      expect(section(annotation(1))).not.toContain('Ajustes pedidos')
      expect(renderCompactMarkdown([annotation(1, { followUps, component: null })], meta)).toContain('  Ajuste pedido: agora azul')
    })

    test('QTDE-03 linha "Variantes pedidas" só quando o dev pediu mais de 1', () => {
      expect(section(annotation(1, { variantCount: 3 }))).toContain('- **Variantes pedidas:** 3 (obrigatório: proponha 3 variantes com propose_variants antes de mexer no código; não pergunte ao dev, ele escolhe no PxA)\n') // GERA-04
      expect(section(annotation(1))).not.toContain('Variantes')
      expect(section(annotation(1, { variantCount: 1 }))).not.toContain('Variantes')
      expect(renderCompactMarkdown([annotation(1, { variantCount: 3, component: null })], meta)).toContain('· `[data-testid="cliente-card"] > div.card-footer` · 3 variantes pedidas\n')
      expect(renderCompactMarkdown([annotation(1)], meta)).not.toContain('variantes')
    })

    test('HIST-03 seção Variantes lista as rodadas com rótulo, porquê, CSS em bloco e escolhida', () => {
      const md = section(annotation(1, { variantCount: 2, variantRounds: rounds }))
      expect(md).toContain([
        '### Variantes',
        '',
        '**Rodada 1** · 02/12/2026 10:00 · 3 variantes (o dev pediu 2) · pediu outras',
        '',
        '**A — Mais ar:** padding maior no rodapé',
        '',
        '```css',
        '.card-footer { padding: 16px; }',
        '```',
        '',
        '**B — Compacto:** menos espaço',
        '',
        '```css',
        '.card-footer {',
        '  padding: 4px;',
        '}',
        '```',
        '',
        '**C — Quebra:** botões empilhados',
        '',
        '```css',
        '.card-footer { flex-wrap: wrap; }',
        '```',
        '',
        '**Rodada 2** · 02/12/2026 10:07 · 2 variantes · escolhida: B',
        '',
        '**A — Mais ar:** padding maior no rodapé',
        '',
        '```css',
        '.card-footer { padding: 16px; }',
        '```',
        '',
        '**B — Compacto (escolhida):** menos espaço',
        '',
      ].join('\n'))
      expect(md.indexOf('### Variantes')).toBeGreaterThan(md.indexOf('**HTML'))
      expect(md.endsWith('```\n\n---')).toBe(true)
      expect(fencesBalanced(md)).toBe(true)
      expect(renderMarkdown([annotation(1, { variantRounds: rounds })], meta)).toContain('### Variantes')
    })

    test('HIST-03 desfechos sem escolha aparecem por extenso', () => {
      const one = (outcome: VariantRound['outcome']) => section(annotation(1, { variantRounds: [{ at: at(9, 5), requested: 1, variants: [A], outcome }] }))
      expect(one({ kind: 'nenhuma' })).toContain('**Rodada 1** · 02/12/2026 09:05 · 1 variante · ficou com o original\n')
      expect(one({ kind: 'sem resposta' })).toContain('· 1 variante · sem resposta\n')
      expect(one({ kind: 'dispensado' })).toContain('· 1 variante · dispensada\n')
      expect(one({ kind: 'substituído' })).toContain('· 1 variante · substituída por outra rodada\n')
      expect(one({ kind: 'regerar' })).toContain('· 1 variante · pediu outras\n') // REGE-01
    })

    test('HIST-03 CSS com crases continua cercado', () => {
      const tricky = { label: 'A `x`', why: 'por **isso**', css: '.a::before { content: "```" }' }
      const md = section(annotation(1, { variantRounds: [{ at: at(9, 0), requested: 1, variants: [tricky], outcome: { kind: 'nenhuma' } }] }))
      expect(md).toContain('````css\n.a::before { content: "```" }\n````')
      expect(fencesBalanced(md)).toBe(true)
    })

    test('HIST-05 section (texto do get_annotation) leva as rodadas anteriores', () => {
      expect(section(annotation(1, { variantRounds: rounds }), { print: 'attached' })).toContain('**B — Compacto (escolhida):** menos espaço')
    })

    test('HIST-03 compacto resume as rodadas sem CSS', () => {
      const md = renderCompactMarkdown([annotation(1, { variantRounds: rounds })], meta)
      expect(md).toContain('\n  **Variantes:** 2 rodadas · última: escolhida B "Compacto"\n')
      expect(md).not.toContain('padding: 4px')
      const single = renderCompactMarkdown([annotation(1, { variantRounds: [rounds[0]!] })], meta)
      expect(single).toContain('\n  **Variantes:** 1 rodada · última: pediu outras\n')
    })

    test('HIST-03 sem rodadas, sem seção (export anterior inalterado)', () => {
      expect(renderMarkdown(TWO, meta)).not.toContain('Variantes')
    })
  })
})

test('IDIO-05 export em inglês: título, data en-US e instrução para o Claude', () => {
  setLocale('en')
  try {
    const md = renderMarkdown(TWO, meta)
    expect(md).toContain('# PxA feedback — localhost:3000')
    expect(md).toContain('- **Generated at:**')
    expect(md).toContain('2026-11-13 14:32')
    expect(md).toContain('- **Annotations:** 2')
    expect(md).toContain('**For Claude Code:**')
    expect(md).not.toContain('Gerado em')
    expect(fencesBalanced(md)).toBe(true)
  } finally {
    setLocale('pt')
  }
})
