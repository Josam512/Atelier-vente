import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath, URL } from 'node:url'

/**
 * Build de la preview : tout dans un seul fichier HTML, ouvrable sans serveur
 * et publiable tel quel. Pas de Worker séparé — l'analyse EDI retombe alors
 * sur le fil principal, ce que l'application sait faire.
 */
const withOcr = process.env.EMBED_OCR === '1'

export default defineConfig({
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  resolve: {
    // L'ordre compte : la règle la plus précise doit passer avant `@`.
    alias: [
      // Sans moteur embarqué, on substitue une liste vide : la page reste
      // légère et l'écran explique que la reconnaissance demande un serveur.
      ...(withOcr
        ? []
        : [
            {
              find: '@/demo/ocr-assets.generated',
              replacement: fileURLToPath(new URL('./src/demo/ocr-assets.empty.ts', import.meta.url)),
            },
          ]),
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
    ],
  },
  build: {
    target: 'es2022',
    outDir: withOcr ? 'dist-preview-ocr' : 'dist-preview',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    reportCompressedSize: false,
    rollupOptions: {
      input: fileURLToPath(
        new URL(withOcr ? './index.preview-ocr.html' : './index.preview.html', import.meta.url),
      ),
      output: { inlineDynamicImports: true },
    },
  },
})
