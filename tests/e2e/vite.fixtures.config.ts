import type { Plugin } from 'vite'

/** Páginas servidas com cabeçalho CSP (o `<meta>` não cobre tudo o que o cabeçalho cobre). */
const CSP: Record<string, string> = {
  '/csp.html': "style-src 'self'",
}

/** Cabeçalho `Content-Security-Policy` por arquivo no servidor de fixtures do E2E. */
function cspHeaders(): Plugin {
  return {
    name: 'pxa-fixture-csp',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const policy = CSP[(req.url ?? '').split('?')[0]!]
        if (policy) res.setHeader('Content-Security-Policy', policy)
        next()
      })
    },
  }
}

export default { plugins: [cspHeaders()] }
