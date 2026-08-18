import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseAlfCatalog } from '../edi/alf'
import {
  ALLOCATION_STRATEGIES,
  allocatePrice,
  componentsFor,
  decomposeCatalog,
  decomposeFamily,
  type FamilyBreakdown,
} from '../decompose'
import type { LensProduct } from '../types'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let products: LensProduct[]
let breakdowns: FamilyBreakdown[]

beforeAll(() => {
  products = parseAlfCatalog(readFileSync(SAMPLE, 'utf8')).products
  breakdowns = decomposeCatalog(products)
})

describe('décomposition d’une gamme', () => {
  it('sépare le verre nu de ses suppléments', () => {
    expect(breakdowns.length).toBeGreaterThan(5)
    const b = breakdowns[0]
    expect(b.basePriceHt).toBeGreaterThan(0)
    expect(b.components.length).toBeGreaterThan(0)
  })

  it('chiffre l’amincissement en croissant avec l’indice', () => {
    const withIndexes = breakdowns.find(
      (b) => b.components.filter((c) => c.kind === 'indice' && c.reliable).length >= 2,
    )!
    const idx = withIndexes.components
      .filter((c) => c.kind === 'indice' && c.reliable)
      .sort((a, b) => Number(a.key) - Number(b.key))
    for (let i = 1; i < idx.length; i++) {
      expect(idx[i].supplementHt).toBeGreaterThanOrEqual(idx[i - 1].supplementHt)
    }
  })

  it('n’affiche jamais un supplément négatif comme fiable', () => {
    for (const b of breakdowns) {
      for (const c of b.components) {
        if (c.supplementHt < 0) expect(c.reliable).toBe(false)
      }
    }
  })

  it('indique combien de comparaisons appuient chaque supplément', () => {
    for (const b of breakdowns) {
      for (const c of b.components) {
        expect(c.samples).toBeGreaterThan(0)
        expect(c.spread).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('prend le traitement le moins cher comme base', () => {
    // Sinon tous les autres traitements ressortiraient en négatif.
    const b = breakdowns[0]
    const coatings = b.components.filter((c) => c.kind === 'traitement' && c.reliable)
    for (const c of coatings) expect(c.supplementHt).toBeGreaterThanOrEqual(0)
  })

  it('renonce quand la gamme ne contient qu’une référence', () => {
    expect(decomposeFamily([products[0]])).toBeNull()
  })

  it('retrouve les composants d’un verre précis', () => {
    const b = breakdowns.find((x) => x.components.some((c) => c.kind === 'indice'))!
    const product = products.find(
      (p) => p.family === b.family && p.design === b.design && p.index !== b.baseIndex,
    )
    if (product) {
      const parts = componentsFor(b, product)
      expect(parts.some((c) => c.kind === 'indice')).toBe(true)
    }
  })
})

describe('répartition inverse d’un prix de vente', () => {
  const input = {
    targetTtc: 400,
    baseCostHt: 120,
    components: [
      { kind: 'indice' as const, label: 'Indice 1.67', supplementHt: 34 },
      { kind: 'traitement' as const, label: 'Antireflet premium', supplementHt: 33 },
    ],
  }

  it('propose plusieurs stratégies', () => {
    expect(ALLOCATION_STRATEGIES.length).toBeGreaterThanOrEqual(4)
  })

  it('tombe juste au centime, quelle que soit la stratégie', () => {
    for (const strategy of ALLOCATION_STRATEGIES) {
      const lines = allocatePrice(input, strategy.id)
      const total = lines.reduce((s, l) => s + l.priceTtc, 0)
      expect(Math.round(total * 100) / 100).toBe(400)
    }
  })

  it('respecte les proportions du catalogue par défaut', () => {
    const lines = allocatePrice(input, 'proportionnelle')
    const verre = lines.find((l) => l.kind === 'verre')!
    const traitement = lines.find((l) => l.kind === 'traitement')!
    expect(verre.priceTtc).toBeGreaterThan(traitement.priceTtc)
    expect(verre.share).toBeGreaterThan(50)
  })

  it('déplace la valeur vers le poste mis en avant', () => {
    const parDefaut = allocatePrice(input, 'proportionnelle')
    const surTraitement = allocatePrice(input, 'traitement')
    const t0 = parDefaut.find((l) => l.kind === 'traitement')!.priceTtc
    const t1 = surTraitement.find((l) => l.kind === 'traitement')!.priceTtc
    expect(t1).toBeGreaterThan(t0)

    const surAminci = allocatePrice(input, 'amincissement')
    expect(surAminci.find((l) => l.kind === 'indice')!.priceTtc).toBeGreaterThan(
      parDefaut.find((l) => l.kind === 'indice')!.priceTtc,
    )
  })

  it('affiche le traitement à zéro quand il est offert', () => {
    const lines = allocatePrice(input, 'traitement_offert')
    expect(lines.find((l) => l.kind === 'traitement')!.priceTtc).toBe(0)
    expect(lines.reduce((s, l) => s + l.priceTtc, 0)).toBe(400)
  })

  it('ignore un supplément négatif dans la répartition', () => {
    const lines = allocatePrice(
      { ...input, components: [{ kind: 'traitement', label: 'X', supplementHt: -10 }] },
      'proportionnelle',
    )
    expect(lines.find((l) => l.kind === 'traitement')!.priceTtc).toBe(0)
  })

  it('met tout sur le verre faute de repère de coût', () => {
    const lines = allocatePrice({ targetTtc: 300, baseCostHt: 0, components: [] }, 'proportionnelle')
    expect(lines).toHaveLength(1)
    expect(lines[0].priceTtc).toBe(300)
  })
})
