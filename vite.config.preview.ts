import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath, URL } from 'node:url'

/**
 * Build de la preview : tout dans un seul fichier HTML, ouvrable sans serveur
 * et publiable tel quel. Pas de Worker séparé — l'analyse EDI retombe alors
 * sur le fil principal, ce que l'application sait faire.
 */
export default defineConfig({
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: 'es2022',
    outDir: 'dist-preview',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    reportCompressedSize: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./index.preview.html', import.meta.url)),
      output: { inlineDynamicImports: true },
    },
  },
})
