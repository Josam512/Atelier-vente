/**
 * Génère le catalogue de démonstration embarqué dans la preview.
 *
 *   node scripts/build-demo-catalog.mjs <chemin/vers/ALF_STD_FR.CV.txt>
 *
 * Retient, pour chaque combinaison gamme × design × indice, de quoi couvrir
 * tout ce que le verrier propose dessus : chaque traitement intégré, et chaque
 * supplément associé. Prendre « les quatre premières références » suffisait à
 * remplir le catalogue mais pas à le représenter — un Blue Shield ou un
 * Glacier Sun disparaissait de la démonstration parce qu'il ne tombait pas
 * dans les quatre références retenues, et le parcours semblait l'oublier.
 *
 * Le résultat est ensuite gzippé et encodé en base64 : onze mégaoctets de
 * catalogue réel tiennent dans quelques centaines de kilooctets de page.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) {
  console.error('Usage : node scripts/build-demo-catalog.mjs <catalogue.CV.txt>')
  process.exit(1)
}

/** Plancher de références par combinaison, même quand une seule suffirait. */
const MIN_PER_BUCKET = 4
const text = new TextDecoder('iso-8859-1').decode(readFileSync(source))
const lines = text.split(/\r?\n/).filter(Boolean)

/** Gamme commerciale, lue dans la description quand elle est exploitable. */
const familyOf = (fields) => {
  const description = fields[46] ?? ''
  const head = description.split(',')[0].trim()
  const name = head && !/^verre\s/i.test(head) ? head : (fields[9] ?? '')
  return name.split(/\s+\d\.\d+/)[0].trim()
}

/** Suppléments associés à chaque référence, lus dans les enregistrements 19. */
const associationsOf = new Map()
for (const line of lines) {
  const f = line.split(';')
  if (f[0] !== '19' || f[1] !== '02') continue
  const set = associationsOf.get(f[3]) ?? new Set()
  set.add(f[2])
  associationsOf.set(f[3], set)
}

/**
 * Libellés des traitements, lus dans la table des suppléments du fichier.
 * Ils servent à reconnaître le traitement déjà intégré au nom d'une référence
 * — « Alite Rx 1.5 Glacier+ UV » — sans recopier ici une table de sigles qui
 * dériverait du catalogue.
 */
const treatmentLabels = []
for (const line of lines) {
  const f = line.split(';')
  if (f[0] !== '15' || f[1] !== '03') continue
  const code = f[2]
  const label = (f[8] ?? '').trim()
  // Famille EDI 05 : traitement. Les teintes et prestations ne renomment pas
  // une référence de la même façon.
  if (!code || !label || f[11] !== '05') continue
  treatmentLabels.push({ code, needle: label.toLowerCase() })
}

/** Ce que la référence apporte : ses suppléments, et son traitement intégré. */
const coverageOf = (code, name) => {
  const set = new Set(associationsOf.get(code) ?? [])
  const haystack = name.toLowerCase()
  for (const t of treatmentLabels) {
    if (haystack.includes(t.needle)) set.add(`integre:${t.code}`)
  }
  return set
}

const buckets = new Map()
for (const line of lines) {
  const f = line.split(';')
  if (f[0] !== '10' || f[1] !== '01') continue
  const key = `${familyOf(f)}|${f[11]}|${f[18]}`
  const bucket = buckets.get(key) ?? []
  // Le nom porte le traitement intégré : deux références au même nom nu mais
  // au traitement différent doivent rester distinguables.
  bucket.push({ code: f[2], name: `${f[9] ?? ''} ${f[46] ?? ''}` })
  buckets.set(key, bucket)
}

/**
 * Couverture par recouvrement glouton : on garde d'abord la référence qui
 * apporte le plus de suppléments encore absents, et on recommence jusqu'à ce
 * que la combinaison n'ait plus rien de neuf à offrir.
 */
const keep = new Set()
for (const bucket of buckets.values()) {
  const sorted = bucket.slice().sort((a, b) => a.code.localeCompare(b.code))
  const covered = new Set()
  const chosen = new Set()
  for (;;) {
    let best = null
    let bestGain = 0
    for (const entry of sorted) {
      if (chosen.has(entry.code)) continue
      let gain = 0
      for (const c of coverageOf(entry.code, entry.name)) if (!covered.has(c)) gain++
      if (gain > bestGain) {
        best = entry
        bestGain = gain
      }
    }
    if (!best) break
    chosen.add(best.code)
    for (const c of coverageOf(best.code, best.name)) covered.add(c)
  }
  // Un plancher, pour garder de la variété de noms commerciaux même quand une
  // seule référence suffit à couvrir les suppléments de la combinaison.
  for (const entry of sorted) {
    if (chosen.size >= MIN_PER_BUCKET) break
    chosen.add(entry.code)
  }
  for (const code of chosen) keep.add(code)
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
