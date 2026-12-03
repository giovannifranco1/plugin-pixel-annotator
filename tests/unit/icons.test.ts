import { describe, expect, test } from 'vitest'
import { CATEGORY_PIXEL_ICON, CHEVRON_DOWN, CLAUDE_MASCOT, CLIPBOARD, CLAUDE_PALETTE, MENU, pixelIcon, SEND, SPARKLE, SPEAKER_OFF, SPEAKER_ON } from '@/entrypoints/annotator.content/ui/icons'

describe('ícones pixel art', () => {
  test('desenha a grade como SVG nítido, juntando pixels vizinhos da mesma cor', () => {
    const svg = pixelIcon(['KK.', '.PK'])
    expect(svg.getAttribute('width')).toBe('3') // 1 pixel da arte = 1px
    expect(svg.getAttribute('viewBox')).toBe('0 0 3 2')
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    const rects = Array.from(svg.querySelectorAll('rect')).map((r) => ['x', 'y', 'width', 'fill'].map((a) => r.getAttribute(a)).join(' '))
    // Contorno em currentColor: segue a cor do texto do botão, que muda com o tema (escuro no Padrão, claro no Noite).
    expect(rects).toEqual(['0 0 2 currentColor', '1 1 1 #ff3e7f', '2 1 1 currentColor'])
  })

  test('ícones são grades quadradas só com cores da paleta', () => {
    for (const icon of [MENU, CHEVRON_DOWN, SPEAKER_ON, SPEAKER_OFF, SPARKLE, SEND, CLIPBOARD, ...Object.values(CATEGORY_PIXEL_ICON)]) {
      expect(icon.every((row) => row.length === icon.length)).toBe(true)
      expect(icon.join('')).toMatch(/^[.KPGLMBDS]+$/)
    }
  })
})

describe('ícones da Ponte', () => {
  test('GERA-01 brilho: estrela grande e pequena de quatro pontas, em rosa da marca', () => {
    expect(SPARKLE.join('')).toMatch(/^[.P]+$/)
    expect(SPARKLE[4]).toBe('PPPPPPPPP...') // braço horizontal da estrela grande
  })

  test('GERA-02 avião de papel: só contorno (segue o tema), simétrico, ponta à direita', () => {
    expect(SEND.join('')).toMatch(/^[.K]+$/)
    expect([...SEND].reverse()).toEqual(SEND)
    expect(SEND[5]!.endsWith('KK')).toBe(true)
  })

  test('MODO-07 mascote do Claude Code: 18×10 em laranja, olhos vazados, quatro pernas (cada linha da arte do terminal vale duas: o caractere é mais alto que largo)', () => {
    const art = [
      '...CCCCCCCCCCCC...',
      '...CC.CCCCCC.CC...',
      '.CCCCCCCCCCCCCCCC.',
      '...CCCCCCCCCCCC...',
      '....C.C....C.C....',
    ]
    expect(CLAUDE_MASCOT).toEqual(art.flatMap((row) => [row, row]))
    expect(CLAUDE_PALETTE.C).toBe('#d97757')
    expect(pixelIcon(CLAUDE_MASCOT, 1, CLAUDE_PALETTE).getAttribute('viewBox')).toBe('0 0 18 10')
  })
})
