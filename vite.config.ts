import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// The styles go into the page itself, so nobody sees it bare while a new version is still spreading.
const stylesInside: Plugin = {
  name: 'styles-inside',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = Object.values(bundle).find((f) => f.fileName === 'index.html')
    for (const [name, file] of Object.entries(bundle)) {
      if (!name.endsWith('.css') || file.type !== 'asset' || page?.type !== 'asset') continue
      const link = new RegExp(`<link[^>]+${name.split('/').pop()}"[^>]*>`)
      const html = String(page.source)
      if (!link.test(html)) throw new Error('stylesheet link not found')
      page.source = html.replace(link, () => `<style>${String(file.source)}</style>`)
      delete bundle[name]
    }
  },
}

export default defineConfig({
  root: 'web',
  plugins: [react(), stylesInside],
  build: { target: 'es2022', outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  worker: { format: 'es' },
  test: { root: '.', include: ['tests/**/*.test.ts'], testTimeout: 60000 },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
