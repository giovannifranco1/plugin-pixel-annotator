import { describe, expect, test } from 'vitest'
import { defaultProfile, normalizeProfile } from '@/lib/profile'

const NEW = { bridgePort: 7357, claude: { highlight: true, resolve: true, preview: true, variants: 4 }, sites: [] as string[], capture: { shot: true, css: true, errors: true, errorWindowMs: 60_000 }, workMode: 'markdown' as const, locale: 'en' as const }

describe('perfil', () => {
  test('SOM-01 perfil padrão: som desligado, tema Padrão', () => {
    expect(defaultProfile()).toEqual({ version: 1, theme: 'padrao', sound: false, ...NEW })
  })

  test('TEMA-02 perfil válido passa intacto', () => {
    expect(normalizeProfile({ version: 1, theme: 'noite', sound: true, ...NEW })).toEqual({ version: 1, theme: 'noite', sound: true, ...NEW })
  })

  test('TEMA-02 perfil corrompido descarta só o campo inválido', () => {
    expect(normalizeProfile({ theme: 'arco-íris', sound: true })).toEqual({ version: 1, theme: 'padrao', sound: true, ...NEW })
    expect(normalizeProfile({ theme: 'noite', sound: 1 })).toEqual({ version: 1, theme: 'noite', sound: false, ...NEW })
  })

  test('TEMA-01 perfil da 1ª versão (XP, conquistas, tema CRT) vira tema Padrão e perde o resto', () => {
    const old = { version: 1, xp: 120, achievements: { 'primeiro-pixel': 'x' }, stats: { annotations: 3 }, theme: 'crt', sound: true }
    expect(normalizeProfile(old)).toEqual({ version: 1, theme: 'padrao', sound: true, ...NEW })
  })

  test('lixo total vira o padrão', () => {
    for (const raw of [undefined, null, 42, 'x', [1, 2]]) expect(normalizeProfile(raw)).toEqual(defaultProfile())
  })
})

describe('perfil: última versão vista do Changelog', () => {
  test('NOVI-08 perfil padrão não tem versão vista', () => {
    expect(defaultProfile().lastSeenVersion).toBeUndefined()
  })

  test('NOVI-10 versão vista válida passa intacta', () => {
    expect(normalizeProfile({ theme: 'noite', sound: true, lastSeenVersion: '1.2.0' })).toEqual({ version: 1, theme: 'noite', sound: true, lastSeenVersion: '1.2.0', ...NEW })
  })

  test('NOVI-13 versão vista inválida é tratada como ausente', () => {
    for (const lastSeenVersion of [12, '', 'abc', '1.x.0', null]) {
      expect(normalizeProfile({ theme: 'padrao', sound: false, lastSeenVersion }).lastSeenVersion).toBeUndefined()
    }
  })
})

describe('perfil: configurações da ponte', () => {
  test('CONF-02 perfil antigo (só tema e som) ganha os padrões novos', () => {
    expect(normalizeProfile({ version: 1, theme: 'noite', sound: true })).toEqual({ version: 1, theme: 'noite', sound: true, ...NEW })
  })

  test('CONF-03 claude.highlight/resolve inválidos voltam a true', () => {
    expect(normalizeProfile({ claude: { highlight: 'x', resolve: 0 } }).claude).toEqual({ highlight: true, resolve: true, preview: true, variants: 4 })
    expect(normalizeProfile({ claude: 5 }).claude).toEqual({ highlight: true, resolve: true, preview: true, variants: 4 })
    expect(normalizeProfile({ claude: { highlight: false, resolve: 'x' } }).claude).toEqual({ highlight: false, resolve: true, preview: true, variants: 4 })
  })

  test('SEGC-03 claude.preview: padrão ligado; inválido volta a true; perfil antigo ganha o padrão', () => {
    expect(defaultProfile().claude.preview).toBe(true)
    expect(normalizeProfile({ claude: { preview: false } }).claude.preview).toBe(false)
    for (const preview of ['false', 0, null]) expect(normalizeProfile({ claude: { preview } }).claude.preview).toBe(true)
    expect(normalizeProfile({ claude: { highlight: false, resolve: false } }).claude).toEqual({ highlight: false, resolve: false, preview: true, variants: 4 })
  })

  test('QTDE-02/GERA-01 claude.variants: padrão 4 (pedido do dev); aceita 2–4; 1 (agora é o "Gerar variantes" desligado) e inválido voltam a 4', () => {
    expect(defaultProfile().claude.variants).toBe(4)
    expect(normalizeProfile({ claude: { variants: 1 } }).claude.variants).toBe(4)
    for (const v of [2, 3, 4]) expect(normalizeProfile({ claude: { variants: v } }).claude.variants).toBe(v)
    for (const v of [0, 5, 2.5, '3', null]) expect(normalizeProfile({ claude: { variants: v } }).claude.variants).toBe(4)
  })

  test('SITE-02 sites normaliza, descarta inválidos e repetidos', () => {
    const p = normalizeProfile({ sites: ['https://Example.com/path', 'https://example.com', 'lixo', 5, 'http://localhost:3000/x'] })
    expect(p.sites).toEqual(['https://example.com', 'http://localhost:3000'])
    expect(normalizeProfile({ sites: 'x' }).sites).toEqual([])
  })

  test('CAPT-02 errorWindowMs fora de 30s/1min/5min volta a 1min', () => {
    for (const v of [30_000, 60_000, 300_000]) expect(normalizeProfile({ capture: { errorWindowMs: v } }).capture.errorWindowMs).toBe(v)
    for (const v of [1000, '60000', null]) expect(normalizeProfile({ capture: { errorWindowMs: v } }).capture.errorWindowMs).toBe(60_000)
    expect(normalizeProfile({ capture: { shot: false, css: 'x', errors: false } }).capture).toEqual({ shot: false, css: true, errors: false, errorWindowMs: 60_000 })
  })

  test('CONE-01 bridgePort fora de 1024–65535 volta a 7357', () => {
    for (const v of [1024, 65535, 8000]) expect(normalizeProfile({ bridgePort: v }).bridgePort).toBe(v)
    for (const v of [80, 1023, 65536, 7357.5, '8000', null]) expect(normalizeProfile({ bridgePort: v }).bridgePort).toBe(7357)
  })

  test('MODO-01 Modo de trabalho: padrão Copiar (markdown); Claude MCP é gravado; inválido volta ao padrão', () => {
    expect(defaultProfile().workMode).toBe('markdown')
    expect(normalizeProfile({ workMode: 'claude' }).workMode).toBe('claude')
    expect(normalizeProfile({ workMode: 'channel' }).workMode).toBe('markdown')
    expect(normalizeProfile({ workMode: 'telepatia' }).workMode).toBe('markdown')
    expect(normalizeProfile({ sendMode: 'channel' })).not.toHaveProperty('sendMode')
  })

  test('IDIO-01 idioma: padrão inglês; Português é gravado; inválido volta ao inglês', () => {
    expect(defaultProfile().locale).toBe('en')
    expect(normalizeProfile({ locale: 'pt' }).locale).toBe('pt')
    for (const v of ['es', 'pt-BR', 1, null]) expect(normalizeProfile({ locale: v }).locale).toBe('en')
  })
})
