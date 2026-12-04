import { describe, expect, test } from 'vitest'
import { copyPrompt } from '@/lib/send-prompt'
import { setLocale } from '@/lib/i18n'

const O = 'http://localhost:3000'

describe('send-prompt', () => {
  test('ENVI-03 uma anotação: pedido no singular com número e origem', () => {
    expect(copyPrompt(O, [3])).toBe('Pega no PxA a anotação #3 de http://localhost:3000 e resolve.')
  })

  test('ENVI-03 várias abertas: pedido no plural com os números em ordem', () => {
    expect(copyPrompt(O, [4, 1, 3])).toBe('Pega no PxA as anotações abertas de http://localhost:3000 (#1, #3, #4) e resolve uma por uma.')
  })

  test('IDIO-05 pedido em inglês segue o idioma', () => {
    setLocale('en')
    try {
      expect(copyPrompt(O, [3])).toBe('Fetch annotation #3 from http://localhost:3000 in PxA and resolve it.')
      expect(copyPrompt(O, [2, 1])).toBe('Fetch the open annotations from http://localhost:3000 in PxA (#1, #2) and resolve them one by one.')
    } finally {
      setLocale('pt')
    }
  })
})
