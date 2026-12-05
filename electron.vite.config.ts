import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: { '@shared': resolve('shared') }
    },
    build: {
      outDir: 'out/main',
      lib: { entry: resolve('electron/main/index.ts') }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: { '@shared': resolve('shared') }
    },
    build: {
      outDir: 'out/preload',
      lib: { entry: resolve('electron/preload/index.ts') }
    }
  },
  renderer: {
    root: 'src',
    resolve: {
      alias: {
        '@shared': resolve('shared'),
        '@': resolve('src')
      }
    },
    plugins: [react()],
    build: {
      outDir: resolve('out/renderer'),
      minify: 'esbuild',
      rollupOptions: { input: resolve('src/index.html') }
    }
  }
})
