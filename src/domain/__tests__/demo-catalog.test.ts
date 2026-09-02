/**
 * Le catalogue embarqué dans la preview est un extrait, pas le fichier entier.
 * Un extrait pris « au fil des références » donnait une démonstration qui
 * paraissait oublier des traitements — Blue Shield, Glacier Sun — simplement
 * parce qu'ils n'étaient tombés dans aucune des références retenues.
 * L'extraction couvre désormais chaque traitement ; ce test l'exige.
 */

import { describe, expect, it, beforeAll } from 'vitest'
import { gunzipSync } from 'node:zlib'
import { parseAlfCatalog, type AlfParseResult } from '../edi/alf'
import { emptySelection, poolFor, treatmentOptions } from '../lensChoice'
import { DEMO_CATALOG_GZIP_BASE64 } from '@/demo/catalog.generated'

let demo: AlfParseResult

beforeAll(() => {
  const text = gunzipSync(Buffer.from(DEMO_CATALOG_GZIP_BASE64, 'base64')).toString('latin1')
  demo = parseAlfCatalog(text, { fileName: 'demo.CV' })
}, 60000)

describe('catalogue de démonstration', () => {
  it('propose chaque traitement associé à un verre', () => {
    const associated = new Set<string>()
    for (const p of demo.products) for (const c of Object.keys(p.supplementPrices)) associated.add(c)
    const treatments = demo.supplements.filter(
      (s) => s.kind === 'traitement' && s.active && associated.has(s.code),
    )
    const reachable = new Set<string>()
    for (const g of new Set(demo.products.map((p) => p.family))) {
      if (!g) continue
      const pool = poolFor(demo.products, { ...emptySelection(), gamme: g })
      for (const o of treatmentOptions(pool, demo.supplements)) reachable.add(o.code)
    }
    const forgotten = treatments.filter((s) => !reachable.has(s.code)).map((s) => `${s.code}=${s.label}`)
    expect(forgotten).toEqual([])
  })

  it('retient les traitements que l’opticien cite comme manquants', () => {
    const pool = poolFor(demo.products, { ...emptySelection(), gamme: 'Alite Rx' })
    const labels = treatmentOptions(pool, demo.supplements).map((o) => o.label)
    for (const attendu of [
      'Glacier Blue Shield UV',
      'Glacier Sun UV',
      'Glacier+',
      'Glacier+ UV',
      'BLUE ZERO',
      'HC',
      'HMC',
      'POLARISANT',
    ]) {
      expect(labels).toContain(attendu)
    }
  })
})
