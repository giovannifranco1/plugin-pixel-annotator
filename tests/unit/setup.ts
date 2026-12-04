import { setLocale } from '@/lib/i18n'

// IDIO-01: a interface nasce em inglês, mas a suíte foi escrita conferindo os textos em português.
// Os testes rodam em `pt`; os testes de idioma trocam para `en` e voltam.
setLocale('pt')
