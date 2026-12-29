import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'

/** Vite's dev server needs inline scripts and a socket. The built app needs neither. */
const strictPolicy = {
  name: 'strict-policy',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'").replace(' ws://localhost:*', '')
}

export default defineConfig({
  main: {},
  // A sandboxed preload has to be CommonJS.
  preload: { build: { rollupOptions: { output: { format: 'cjs', entryFileNames: 'index.js' } } } },
  renderer: {
    plugins: [react(), strictPolicy],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  }
})
