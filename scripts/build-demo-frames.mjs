/**
 * Embarque un catalogue montures dans la preview.
 *
 *   node scripts/build-demo-frames.mjs <chemin/vers/CATALOGUE.CM.txt>
 *
 * Le fichier est gzippé puis encodé en base64 : quatre cent soixante
 * kilooctets d'EDI tiennent dans quelques dizaines de kilooctets de page, et
 * l'opticien trouve son catalogue déjà chargé au premier lancement.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) {
  console.error('Usage : node scripts/build-demo-frames.mjs <catalogue.CM.txt>')
  process.exit(1)
}

const raw = readFileSync(source)
// Le fichier reste tel quel : c'est le parseur qui décide de son encodage.
const compressed = gzipSync(raw, { level: 9 })
const base64 = compressed.toString('base64')
const count = readFileSync(source, 'latin1')
  .split(/\r?\n/)
  .filter((l) => /^3[01];/.test(l)).length

const target = fileURLToPath(new URL('../src/demo/frames.generated.ts', import.meta.url))
mkdirSync(fileURLToPath(new URL('../src/demo', import.meta.url)), { recursive: true })
writeFileSync(
  target,
  `/**
 * Catalogue montures de démonstration — GÉNÉRÉ, ne pas modifier à la main.
 *
 * ${count} montures, avec leurs côtes, coloris, tarifs et code-barres réels.
 *
 * Régénérer : node scripts/build-demo-frames.mjs <catalogue.CM.txt>
 *
 * Gzippé puis encodé en base64 : ${(raw.length / 1e3).toFixed(0)} Ko deviennent ${(compressed.length / 1e3).toFixed(0)} Ko.
 */

export const DEMO_FRAMES_COUNT = ${count}
export const DEMO_FRAMES_NAME = ${JSON.stringify(source.split('/').pop())}
export const DEMO_FRAMES_GZIP_BASE64 =
  '${base64}'
`,
)

console.log(
  `${count} montures · ${(raw.length / 1e3).toFixed(0)} Ko bruts · ${(compressed.length / 1e3).toFixed(0)} Ko compressés`,
)
