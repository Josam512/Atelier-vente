/**
 * Les traitements proposés dépendent du verre retenu.
 *
 * Le contexte portait bien la référence choisie, mais le filtre l'ignorait :
 * les options affichées étaient l'union de celles de tout le catalogue. Le même
 * jeu de trente traitements s'affichait donc sur n'importe quel verre — y
 * compris sur un afocal, auquel le laboratoire n'en associe aucun.
 */

import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseAlfCatalog, type AlfParseResult } from '../edi/alf'
import { availableSupplements, filterProducts, type CatalogSlice } from '../journey'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let cat: AlfParseResult
let slice: CatalogSlice
let labId: string

beforeAll(() => {
  cat = parseAlfCatalog(readFileSync(SAMPLE, 'latin1'), { fileName: 'shamir.CV' })
  labId = cat.products[0].labId
  slice = {
    products: cat.products,
    supplements: cat.supplements,
    exclusions: new Set(cat.exclusions.map((e) => (e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`))),
    compatibility: new Map(cat.products.map((p) => [p.id, new Set(p.supplementCodes)])),
  } as CatalogSlice
})

const proposes = (productId: string, kind: 'traitement' | 'teinte') =>
  availableSupplements(slice, { labId, productId, supplementCodes: [] }, kind).map(
    (s) => s.code,
  )

describe('options proposées sur un verre précis', () => {
  it('ne propose que ce que le laboratoire associe à ce verre', () => {
    const ecarts: string[] = []
    for (const p of cat.products) {
      for (const kind of ['traitement', 'teinte'] as const) {
        const attendu = cat.supplements
          .filter((s) => s.kind === kind && s.active && p.supplementPrices[s.code] != null)
          .map((s) => s.code)
          .sort()
        const obtenu = proposes(p.id, kind).sort()
        if (obtenu.join('|') !== attendu.join('|')) {
          ecarts.push(`${p.commercialName} (${kind}) : ${obtenu.length} proposés / ${attendu.length} associés`)
        }
      }
    }
    expect(ecarts.slice(0, 5)).toEqual([])
  })

  it('ne propose aucun traitement sur un verre qui n’en accepte pas', () => {
    const codesTraitement = new Set(
      cat.supplements.filter((s) => s.kind === 'traitement').map((s) => s.code),
    )
    // Un afocal accepte des teintes, mais aucun traitement : c'est justement
    // le cas où l'union de tout le catalogue se voyait le plus.
    const sansTraitement = cat.products.find(
      (p) =>
        p.design === 'afocal' &&
        Object.keys(p.supplementPrices).every((c) => !codesTraitement.has(c)),
    )
    expect(sansTraitement).toBeDefined()
    expect(proposes(sansTraitement!.id, 'traitement')).toEqual([])
    // Et il garde bien ses teintes : on n'a pas coupé trop large.
    expect(proposes(sansTraitement!.id, 'teinte').length).toBeGreaterThan(0)
  })

  it('ne propose pas le même jeu d’options à deux verres différents', () => {
    // C'est tout le sujet : deux références n'ont pas les mêmes traitements.
    const jeux = new Set(
      cat.products.slice(0, 200).map((p) => proposes(p.id, 'traitement').sort().join('|')),
    )
    expect(jeux.size).toBeGreaterThan(1)
  })

  it('restreint le lot au verre retenu dès que la référence est connue', () => {
    const p = cat.products[10]
    const lot = filterProducts(slice, { labId, productId: p.id, supplementCodes: [] })
    expect(lot).toHaveLength(1)
    expect(lot[0].id).toBe(p.id)
  })
})
