// Validation du parseur ALF contre le vrai catalogue Shamir.
// Usage : node scripts/check-catalog.mjs <chemin/vers/ALF_STD_FR.CV.txt>
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ts = require('typescript')

function loadTs(path) {
  const src = readFileSync(path, 'utf8')
  const out = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return out
}

const code = loadTs(new URL('../src/domain/edi/alf.ts', import.meta.url).pathname)
const mod = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

const file = process.argv[2]
const buf = readFileSync(file)
const text = new TextDecoder('iso-8859-1').decode(buf)
console.log('fichier', file, (buf.length / 1e6).toFixed(1), 'Mo')

const t0 = Date.now()
const res = mod.parseAlfCatalog(text, { fileName: 'ALF_STD_FR.CV.txt', fileSize: buf.length })
console.log('parse en', Date.now() - t0, 'ms')
console.log('labo   :', res.lab.name, res.lab.id, res.lab.currency, JSON.stringify(res.lab.ediHeader))
console.log('compte :', res.report.counts)
console.log('alertes:', res.report.warnings)

const byDesign = {}
for (const p of res.products) byDesign[p.design] = (byDesign[p.design] || 0) + 1
console.log('designs:', byDesign)

const withPrice = res.products.filter((p) => p.listPriceHt != null)
console.log('avec tarif :', withPrice.length, '/', res.products.length)
const prices = withPrice.map((p) => p.listPriceHt).sort((a, b) => a - b)
console.log('tarif HT min/med/max :', prices[0], prices[Math.floor(prices.length / 2)], prices.at(-1))

for (const design of ['unifocal', 'progressif', 'degressif', 'bifocal', 'afocal']) {
  const sample = res.products.filter((p) => p.design === design).slice(0, 2)
  for (const p of sample) {
    console.log(
      ` ${design.padEnd(11)} ${p.supplierCode.padEnd(7)} idx=${String(p.index).padEnd(5)} ${String(p.material).padEnd(14)} abbe=${String(p.abbe).padEnd(4)} tarif=${p.listPriceHt} zones=${p.priceZones.length} sup=${p.supplementCodes.length}`,
    )
    console.log(`             → ${p.displayName}`)
  }
}

const sup = res.supplements
console.log('suppléments par type :', sup.reduce((a, s) => ((a[s.kind] = (a[s.kind] || 0) + 1), a), {}))
for (const c of ['BLZ', 'GUV', '031', '73', '158', 'POL', 'PHO']) {
  const s = sup.find((x) => x.code === c)
  if (s) console.log(`  ${c.padEnd(4)} ${s.kind.padEnd(11)} ${s.label.padEnd(28)} prix=${s.defaultPriceHt} [${s.priceMinHt}..${s.priceMaxHt}] catSol=${s.solarCategory} blue=${s.blueFilter} photo=${s.photochromic}`)
}
console.log('exclusions:', res.exclusions.length, res.exclusions.slice(0, 3))
