import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath, URL } from 'node:url'

/**
 * Build de la preview : tout dans un seul fichier HTML, ouvrable sans serveur
 * et publiable tel quel. Pas de Worker séparé — l'analyse EDI retombe alors
 * sur le fil principal, ce que l'application sait faire.
 *
 * Le moteur de reconnaissance est toujours embarqué. Livrer deux fichiers,
 * l'un avec et l'autre sans, revenait à livrer un piège : ouvrir le mauvais
 * donnait une erreur réseau incompréhensible au moment de photographier une
 * ordonnance. Un seul fichier, qui marche.
 */

export default defineConfig({
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  resolve: {
    // L'ordre compte : la règle la plus précise doit passer avant `@`.
    alias: [{ find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) }],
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
