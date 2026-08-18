/**
 * Génère le catalogue de démonstration embarqué dans la preview.
 *
 *   node scripts/build-demo-catalog.mjs <chemin/vers/ALF_STD_FR.CV.txt>
 *
 * Retient quatre références par combinaison gamme × design × indice, ce qui
 * couvre tout le catalogue commercial sans en embarquer l'intégralité, puis
 * gzippe et encode en base64 : onze mégaoctets de catalogue réel tiennent
 * dans sept cents kilooctets de page.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) {
  console.error('Usage : node scripts/build-demo-catalog.mjs <catalogue.CV.txt>')
  process.exit(1)
}

const PER_BUCKET = 4
const text = new TextDecoder('iso-8859-1').decode(readFileSync(source))
const lines = text.split(/\r?\n/).filter(Boolean)

/** Gamme commerciale, lue dans la description quand elle est exploitable. */
const familyOf = (fields) => {
  const description = fields[46] ?? ''
  const head = description.split(',')[0].trim()
  const name = head && !/^verre\s/i.test(head) ? head : (fields[9] ?? '')
  return name.split(/\s+\d\.\d+/)[0].trim()
}

const buckets = new Map()
for (const line of lines) {
  const f = line.split(';')
  if (f[0] !== '10' || f[1] !== '01') continue
  const key = `${familyOf(f)}|${f[11]}|${f[18]}`
  const bucket = buckets.get(key) ?? []
  bucket.push(f[2])
  buckets.set(key, bucket)
}

const keep = new Set()
for (const codes of buckets.values()) {
  for (const code of codes.sort().slice(0, PER_BUCKET)) keep.add(code)
}

const header = []
const supplements = []
const exclusions = []
const rest = []
for (const line of lines) {
  const f = line.split(';')
  if (f[0] === '00' || f[0] === '01' || f[0] === '90') header.push(line)
  else if (f[0] === '15') supplements.push(line)
  else if (f[0] === '16') exclusions.push(line)
  else if (['10', '11', '12'].includes(f[0]) && keep.has(f[2])) rest.push(line)
  else if (f[0] === '19' && keep.has(f[3])) rest.push(line)
}

const extract = [...header.slice(0, 5), ...supplements, ...exclusions, ...rest].join('\n') + '\n'
const raw = Buffer.from(extract, 'utf8')
const compressed = gzipSync(raw, { level: 9 })
const base64 = compressed.toString('base64')

const target = fileURLToPath(new URL('../src/demo/catalog.generated.ts', import.meta.url))
mkdirSync(fileURLToPath(new URL('../src/demo', import.meta.url)), { recursive: true })
writeFileSync(
  target,
  `/**
 * Catalogue de démonstration — GÉNÉRÉ, ne pas modifier à la main.
 *
 * Extrait du catalogue livré par le verrier : ${keep.size} références couvrant
 * toutes les gammes, tous les designs et tous les indices, avec leurs tarifs,
 * leurs suppléments et leurs compatibilités réelles.
 *
 * Régénérer : node scripts/build-demo-catalog.mjs <catalogue.CV.txt>
 *
 * Gzippé puis encodé en base64 : ${(raw.length / 1e6).toFixed(1)} Mo deviennent ${(compressed.length / 1e6).toFixed(1)} Mo.
 */

export const DEMO_CATALOG_REFERENCES = ${keep.size}
export const DEMO_CATALOG_GZIP_BASE64 =
  '${base64}'
`,
)

console.log(
  `${keep.size} références · ${(raw.length / 1e6).toFixed(2)} Mo bruts · ${(compressed.length / 1e6).toFixed(2)} Mo compressés`,
)
