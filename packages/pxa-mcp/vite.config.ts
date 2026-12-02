import { defineConfig } from 'vite'

// Bundle único executável. Arquivos fora do pacote (lib/bridge-protocol.ts) são embutidos;
// as dependências de runtime ficam externas.
export default defineConfig({
  build: {
    ssr: 'src/index.ts',
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node20',
    rollupOptions: {
      output: { entryFileNames: 'index.mjs', banner: '#!/usr/bin/env node' },
    },
  },
  ssr: {
    noExternal: true,
    external: ['@modelcontextprotocol/sdk', 'ws', 'zod'],
  },
})
