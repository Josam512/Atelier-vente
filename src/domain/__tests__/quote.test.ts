import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseAlfCatalog } from '../edi/alf'
import { defaultPricingSettings, emptyScopedRules, type ProductOverride } from '../pricing'
import { emptyCondition, newOffer } from '../offers'
import { emptyQuote, lensLine, priceQuote, supplementLine, type PricingContext } from '../quote'
import type { LensProduct, Supplement } from '../types'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let progressif: LensProduct
let unifocal: LensProduct
let tint: Supplement

beforeAll(() => {
  const r = parseAlfCatalog(readFileSync(SAMPLE, 'utf8'))
  progressif = r.products.filter((p) => p.design === 'progressif' && p.listPriceHt).sort(
    (a, b) => b.listPriceHt! - a.listPriceHt!,
  )[0]
  unifocal = r.products.filter((p) => p.design === 'unifocal' && p.listPriceHt)[0]
  tint = r.supplements.find((s) => s.code === '031')!
})

const ctx = (over: Partial<PricingContext> = {}): PricingContext => ({
  settings: { ...defaultPricingSettings(), rounding: 'aucun', globalCoefficient: 2.5 },
  scoped: emptyScopedRules(),
  overrides: new Map<string, ProductOverride>(),
  offers: [],
  now: Date.parse('2026-06-15T10:00:00Z'),
  ...over,
})

describe('devis construit sur le catalogue reel', () => {
  it('chiffre une paire de progressifs a partir du tarif EDI', () => {
    const q = emptyQuote()
    q.lines = [lensLine(progressif, 1)]
    const priced = priceQuote(q, ctx())
    expect(priced.lines[0].quantity).toBe(2)
    expect(priced.lines[0].missingPrice).toBe(false)
    expect(priced.totals.grossTtc).toBeGreaterThan(0)
    expect(priced.totals.marginEur).toBeGreaterThan(0)
  })

  it('choisit la zone tarifaire correspondant a la correction', () => {
    const multi = { ...progressif }
    multi.priceZones = [
      { diameter: '65', sphereMin: -6, sphereMax: 6, cylinderMax: 2, priceHt: 100 },
      { diameter: '75', sphereMin: -13, sphereMax: 12, cylinderMax: 6, priceHt: 220 },
    ]
    const faible = lensLine(multi, 1, { sphere: -2, cylinder: -1 })
    const forte = lensLine(multi, 1, { sphere: -11, cylinder: -4 })
    expect(faible.listPriceHt).toBe(100)
    expect(forte.listPriceHt).toBe(220)
  })

  it('applique remise categorie et coefficient produit sur la meme ligne', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    const overrides = new Map<string, ProductOverride>([
      [progressif.id, { productId: progressif.id, coefficient: 3, updatedAt: 0 }],
    ])
    const q = emptyQuote()
    q.lines = [lensLine(progressif, 1)]
    const priced = priceQuote(q, ctx({ scoped, overrides }))
    expect(priced.lines[0].discountPct).toBe(12)
    expect(priced.lines[0].coefficient).toBe(3)
  })

  it('additionne verres et teinte', () => {
    const q = emptyQuote()
    q.lines = [lensLine(progressif, 1), supplementLine(tint, 1, tint.defaultPriceHt ?? null)]
    const priced = priceQuote(q, ctx())
    expect(priced.lines).toHaveLength(2)
    expect(priced.totals.grossTtc).toBeGreaterThan(priceQuote({ ...q, lines: [q.lines[0]] }, ctx()).totals.grossTtc)
  })

  it('signale une ligne sans tarif fournisseur sans casser le devis', () => {
    const orphan: LensProduct = { ...progressif, id: 'x:1', priceZones: [], listPriceHt: undefined }
    const q = emptyQuote()
    q.lines = [lensLine(orphan, 1)]
    const priced = priceQuote(q, ctx())
    expect(priced.totals.missingPriceCount).toBe(1)
    expect(priced.totals.grossTtc).toBe(0)
  })

  it('applique une offre deuxieme paire sur le devis complet', () => {
    const offer = newOffer({
      priority: 50,
      stackable: false,
      when: { ...emptyCondition(), categories: ['progressif'], minEquipments: 2 },
      then: [
        {
          type: 'deuxieme_paire',
          relativeTier: 'libre',
          allowedProductIds: [],
          allowedCategories: [],
          lensPricePct: 0,
          freeSupplementCodes: [],
          supplementOnly: false,
        },
      ],
    })
    const q = emptyQuote()
    q.equipments = [
      { rank: 1, label: 'Équipement principal' },
      { rank: 2, label: 'Deuxième paire' },
    ]
    q.lines = [lensLine(progressif, 1), lensLine(unifocal, 2)]
    const priced = priceQuote(q, ctx({ offers: [offer] }))
    expect(priced.offers.applied).toHaveLength(1)
    expect(priced.totals.offersDiscountTtc).toBeGreaterThan(0)
    expect(priced.totals.netTtc).toBeLessThan(priced.totals.grossTtc)
  })

  it('ne descend jamais le net sous zero', () => {
    const offer = newOffer({
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'remise_eur', amount: 100000 }],
    })
    const q = emptyQuote()
    q.lines = [lensLine(progressif, 1)]
    const priced = priceQuote(q, ctx({ offers: [offer] }))
    expect(priced.totals.netTtc).toBe(0)
  })

  it('regroupe les lignes par equipement', () => {
    const q = emptyQuote()
    q.lines = [lensLine(progressif, 1), lensLine(unifocal, 2)]
    const priced = priceQuote(q, ctx())
    expect(priced.byEquipment.get(1)).toHaveLength(1)
    expect(priced.byEquipment.get(2)).toHaveLength(1)
  })
})
