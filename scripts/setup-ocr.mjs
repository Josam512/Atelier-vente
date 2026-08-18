/**
 * Installe le moteur de reconnaissance de texte dans `public/ocr`.
 *
 * Ces fichiers pèsent près de dix mégaoctets et proviennent de paquets npm
 * déjà verrouillés : les copier à l'installation vaut mieux que les versionner.
 * L'application les sert depuis sa propre origine, sans jamais dépendre d'un
 * CDN — ce qui compte pour une boutique dont la connexion est capricieuse, et
 * pour une image d'ordonnance qui ne doit pas quitter le poste.
 *
 * Lancé automatiquement après `npm install`.
 */

import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, 'public', 'ocr')

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'tesseract-core-simd-lstm.wasm'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]

const missing = files.filter(([from]) => !existsSync(join(root, from)))
if (missing.length) {
  // Une installation partielle ne doit pas faire échouer le projet entier :
  // l'application se lance, seule la reconnaissance restera indisponible.
  console.warn(
    `[ocr] ${missing.length} fichier(s) introuvable(s) — la reconnaissance de texte sera indisponible.`,
  )
  process.exit(0)
}

mkdirSync(target, { recursive: true })
for (const [from, to] of files) copyFileSync(join(root, from), join(target, to))
console.log(`[ocr] moteur installé dans public/ocr (${files.length} fichiers)`)
