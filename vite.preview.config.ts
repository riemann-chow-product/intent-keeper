import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * Browser-only preview of the real renderer, wired to mock data instead of the
 * Electron preload bridge. Used for design work and screenshots:
 *   npm run preview:ui  →  http://localhost:5199/?mock=cockpit
 * Views: cockpit | policy | active | report | ledger | settings | gate
 */
export default defineConfig({
  root: `${root}src`,
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': `${root}shared`,
      '@': `${root}src`
    }
  },
  server: {
    port: 5199,
    strictPort: true
  },
  build: {
    outDir: `${root}out/preview`,
    emptyOutDir: true
  }
})
