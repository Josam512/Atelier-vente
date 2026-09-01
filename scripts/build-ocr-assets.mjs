/**
 * Embarque le moteur de reconnaissance dans la page autonome.
 *
 * Un fichier HTML ouvert sans serveur ne peut rien télécharger : le moteur
 * doit donc voyager avec lui. Les quatre fichiers sont gzippés puis encodés,
 * ce qui ramène neuf mégaoctets et demi à environ six.
 *
 *   node scripts/build-ocr-assets.mjs
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'public', 'ocr')

const FILES = [
  'worker.min.js',
  'tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm',
  'eng.traineddata.gz',
]

const missing = FILES.filter((f) => !existsSync(join(source, f)))
if (missing.length) {
  console.error(`Fichiers manquants dans public/ocr : ${missing.join(', ')}. Lancez npm run setup:ocr.`)
  process.exit(1)
}

const entries = []
let raw = 0
let packed = 0

for (const name of FILES) {
  const bytes = readFileSync(join(source, name))
  // Le fichier de langue est déjà compressé : le regzipper ne ferait que
  // gonfler la page.
  const alreadyCompressed = name.endsWith('.gz')
  const payload = alreadyCompressed ? bytes : gzipSync(bytes, { level: 9 })
  raw += bytes.length
  packed += payload.length
  entries.push(
    `  { name: '${name}', gzipped: ${!alreadyCompressed}, data: '${payload.toString('base64')}' },`,
  )
}

mkdirSync(join(root, 'src', 'demo'), { recursive: true })
writeFileSync(
  join(root, 'src', 'demo', 'ocr-assets.generated.ts'),
  `/**
 * Moteur de reconnaissance embarqué — GÉNÉRÉ, ne pas modifier à la main.
 *
 * Régénérer : node scripts/build-ocr-assets.mjs
 *
 * ${(raw / 1e6).toFixed(1)} Mo de moteur ramenés à ${(packed / 1e6).toFixed(1)} Mo.
 * Utilisé uniquement par la variante autonome de la preview : l'application
 * servie charge ces mêmes fichiers depuis son propre serveur.
 */

export interface EmbeddedOcrAsset {
  name: string
  /** Vrai quand le contenu doit être décompressé avant usage. */
  gzipped: boolean
  data: string
}

export const EMBEDDED_OCR_ASSETS: EmbeddedOcrAsset[] = [
${entries.join('\n')}
]
`,
)

console.log(
  `moteur embarqué : ${(raw / 1e6).toFixed(1)} Mo bruts, ${(packed / 1e6).toFixed(1)} Mo compressés`,
)
