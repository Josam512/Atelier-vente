import { describe, expect, it } from 'vitest'
import {
  computePrice,
  defaultPricingSettings,
  emptyScopedRules,
  pickPriceZone,
  roundPrice,
  type PriceInput,
  type ProductOverride,
} from '../pricing'

const input = (over: Partial<PriceInput> = {}): PriceInput => ({
  productId: 'shamir:AIA002',
  labId: 'shamir',
  category: 'progressif',
  listPriceHt: 132,
  ...over,
})

const settings = () => ({ ...defaultPricingSettings(), rounding: 'aucun' as const, globalCoefficient: 2.5 })

describe('cascade de remises', () => {
  it('applique la remise categorie avant la remise globale', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    const r = computePrice(input(), { ...settings(), globalDiscountPct: 5 }, scoped)
    expect(r.discountPct).toBe(12)
    expect(r.discountOrigin).toBe('categorie')
    expect(r.calculatedCostHt).toBe(116.16)
  })

  it('laisse la remise produit primer sur toutes les autres', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    scoped.labDiscountPct.shamir = 20
    const override: ProductOverride = { productId: 'shamir:AIA002', discountPct: 30, updatedAt: 0 }
    const r = computePrice(input(), settings(), scoped, override)
    expect(r.discountPct).toBe(30)
    expect(r.discountOrigin).toBe('produit')
  })

  it('utilise la remise laboratoire faute de remise categorie', () => {
    const scoped = emptyScopedRules()
    scoped.labDiscountPct.shamir = 10
    const r = computePrice(input(), settings(), scoped)
    expect(r.discountOrigin).toBe('laboratoire')
    expect(r.calculatedCostHt).toBe(118.8)
  })

  it('honore la remise sous-categorie', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    scoped.subCategoryDiscountPct['shamir|progressif|premium_1.67'] = 15
    const r = computePrice(input({ subCategory: 'premium_1.67' }), settings(), scoped)
    expect(r.discountPct).toBe(15)
    expect(r.discountOrigin).toBe('sous_categorie')
  })
})

describe('prix de revient force', () => {
  it('court-circuite toute remise', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    const override: ProductOverride = { productId: 'shamir:AIA002', costHtOverride: 80, updatedAt: 0 }
    const r = computePrice(input(), settings(), scoped, override)
    expect(r.calculatedCostHt).toBe(116.16)
    expect(r.retainedCostHt).toBe(80)
    expect(r.sellingPriceHt).toBe(200)
  })

  it('accepte un tarif fournisseur saisi a la main quand l EDI n en donne pas', () => {
    const override: ProductOverride = { productId: 'x', listPriceHtOverride: 100, updatedAt: 0 }
    const r = computePrice(input({ productId: 'x', listPriceHt: null }), settings(), emptyScopedRules(), override)
    expect(r.listPriceIsManual).toBe(true)
    expect(r.retainedCostHt).toBe(100)
    expect(r.missingPrice).toBe(false)
  })

  it('signale un prix manquant plutot que d en inventer un', () => {
    const r = computePrice(input({ listPriceHt: null }), settings(), emptyScopedRules())
    expect(r.missingPrice).toBe(true)
    expect(r.sellingPriceTtc).toBeNull()
    expect(r.marginEur).toBeNull()
  })
})

describe('coefficients', () => {
  it('choisit le niveau le plus precis', () => {
    const scoped = emptyScopedRules()
    scoped.categoryCoefficient.progressif = 3
    scoped.labCoefficient.shamir = 2
    const base = computePrice(input(), settings(), scoped)
    expect(base.coefficient).toBe(3)
    expect(base.coefficientOrigin).toBe('categorie')

    const withProduct = computePrice(input(), settings(), scoped, {
      productId: 'shamir:AIA002',
      coefficient: 4,
      updatedAt: 0,
    })
    expect(withProduct.coefficient).toBe(4)
    expect(withProduct.coefficientOrigin).toBe('produit')
  })

  it('calcule marge et taux de marge', () => {
    const scoped = emptyScopedRules()
    scoped.categoryDiscountPct.progressif = 12
    const r = computePrice(input(), settings(), scoped)
    expect(r.retainedCostHt).toBe(116.16)
    expect(r.sellingPriceHt).toBe(290.4)
    expect(r.marginEur).toBe(174.24)
    expect(r.marginPct).toBe(60)
  })

  it('respecte un prix de vente TTC impose', () => {
    const r = computePrice(input(), { ...settings(), vatRate: 20 }, emptyScopedRules(), {
      productId: 'shamir:AIA002',
      sellingPriceTtcOverride: 300,
      updatedAt: 0,
    })
    expect(r.priceForced).toBe(true)
    expect(r.sellingPriceTtc).toBe(300)
    expect(r.sellingPriceHt).toBe(250)
  })
})

describe('arrondis commerciaux', () => {
  it('arrondit a l euro', () => expect(roundPrice(249.37, 'entier')).toBe(249))
  it('arrondit en 9', () => expect(roundPrice(247.2, 'x9')).toBe(249))
  it('arrondit en 9,90', () => expect(roundPrice(250.4, 'x90')).toBe(249.9))
  it('arrondit au multiple de 5', () => expect(roundPrice(247.2, 'multiple5')).toBe(245))
  it('arrondit au multiple de 10', () => expect(roundPrice(247.2, 'multiple10')).toBe(250))
  it('laisse le prix intact', () => expect(roundPrice(247.23, 'aucun')).toBe(247.23))

  it('applique l arrondi au TTC dans la chaine complete', () => {
    const r = computePrice(input(), { ...settings(), rounding: 'x90', roundOn: 'ttc' }, emptyScopedRules())
    expect(r.sellingPriceTtc).toBe(395.9)
  })
})

describe('zones tarifaires', () => {
  const zones = [
    { sphereMin: -6, sphereMax: 6, cylinderMax: 2, priceHt: 100 },
    { sphereMin: -6, sphereMax: 6, cylinderMax: 4, priceHt: 140 },
    { sphereMin: -13, sphereMax: 12, cylinderMax: 6, priceHt: 190 },
  ]

  it('retient la zone correspondant a la correction', () => {
    expect(pickPriceZone(zones, -2, -1)?.priceHt).toBe(100)
    expect(pickPriceZone(zones, -2, -3)?.priceHt).toBe(140)
    expect(pickPriceZone(zones, -10, -1)?.priceHt).toBe(190)
  })

  it('retient la zone la moins chere sans correction connue', () => {
    expect(pickPriceZone(zones, null, null)?.priceHt).toBe(100)
  })

  it('retient la zone la plus large hors plage', () => {
    expect(pickPriceZone(zones, -20, -8)?.priceHt).toBe(190)
  })
})
