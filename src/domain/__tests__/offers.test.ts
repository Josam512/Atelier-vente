import { describe, expect, it } from 'vitest'
import {
  applyOffers,
  emptyCondition,
  evaluateOffer,
  newOffer,
  relativeTierTargets,
  type OfferRule,
  type QuoteLineSnapshot,
  type QuoteSnapshot,
} from '../offers'

const NOW = Date.parse('2026-06-15T10:00:00Z')

const line = (o: Partial<QuoteLineSnapshot>): QuoteLineSnapshot => ({
  lineId: 'l1',
  equipment: 1,
  kind: 'verre',
  productId: 'shamir:AIA002',
  labId: 'shamir',
  category: 'progressif',
  tier: 'premium',
  quantity: 2,
  unitPriceTtc: 250,
  ...o,
})

const quote = (lines: QuoteLineSnapshot[]): QuoteSnapshot => ({ storeId: 'paris', lines, now: NOW })

const secondPairOffer = (): OfferRule =>
  newOffer({
    id: 'o1',
    name: 'Deuxième paire progressive',
    clientLabel: 'Deuxième paire offerte',
    priority: 50,
    stackable: false,
    when: { ...emptyCondition(), labIds: ['shamir'], categories: ['progressif'], tiers: ['premium'], minEquipments: 2 },
    then: [
      {
        type: 'deuxieme_paire',
        relativeTier: 'inferieure',
        allowedProductIds: [],
        allowedCategories: [],
        lensPricePct: 0,
        freeSupplementCodes: [],
        supplementOnly: false,
      },
    ],
  })

describe('gammes relatives', () => {
  it('resout la gamme inferieure, identique et superieure', () => {
    expect(relativeTierTargets('premium', 'inferieure')).toEqual(['essentiel', 'confort'])
    expect(relativeTierTargets('confort', 'identique')).toEqual(['confort'])
    expect(relativeTierTargets('essentiel', 'superieure')).toEqual(['confort', 'premium'])
    expect(relativeTierTargets('confort', 'libre')).toHaveLength(3)
  })
})

describe('offre deuxieme paire', () => {
  it('offre les verres de la deuxieme paire de gamme inferieure', () => {
    const q = quote([
      line({ lineId: 'a', equipment: 1, unitPriceTtc: 300 }),
      line({ lineId: 'b', equipment: 2, tier: 'confort', unitPriceTtc: 120 }),
    ])
    const e = evaluateOffer(secondPairOffer(), q)
    expect(e.eligible).toBe(true)
    expect(e.totalDiscountTtc).toBe(240)
    expect(e.applied[0].affectedLineIds).toEqual(['b'])
  })

  it('refuse une deuxieme paire de gamme superieure a celle prevue', () => {
    const q = quote([
      line({ lineId: 'a', equipment: 1, tier: 'confort' }),
      line({ lineId: 'b', equipment: 2, tier: 'premium' }),
    ])
    const rule = secondPairOffer()
    rule.when.tiers = ['confort']
    const e = evaluateOffer(rule, q)
    expect(e.eligible).toBe(false)
    expect(e.reasons.join(' ')).toContain('gamme prévue')
  })

  it('annonce l avantage avant meme que la deuxieme paire soit choisie', () => {
    const rule = secondPairOffer()
    rule.when.minEquipments = 1
    const e = evaluateOffer(rule, quote([line({ lineId: 'a' })]))
    expect(e.reasons.join(' ')).toContain('dès son ajout')
  })

  it('facture uniquement le supplement de traitement', () => {
    const rule = secondPairOffer()
    ;(rule.then[0] as { supplementOnly: boolean }).supplementOnly = true
    const q = quote([
      line({ lineId: 'a', equipment: 1, unitPriceTtc: 300 }),
      line({ lineId: 'b', equipment: 2, tier: 'confort', unitPriceTtc: 150 }),
      line({ lineId: 'c', equipment: 2, kind: 'traitement', tier: undefined, unitPriceTtc: 30, supplementCode: 'GUV' }),
    ])
    const e = evaluateOffer(rule, q)
    expect(e.totalDiscountTtc).toBe(240)
  })

  it('applique un prix fixe pour la deuxieme paire', () => {
    const rule = secondPairOffer()
    ;(rule.then[0] as { lensFixedPriceTtc?: number }).lensFixedPriceTtc = 49
    const q = quote([
      line({ lineId: 'a', equipment: 1 }),
      line({ lineId: 'b', equipment: 2, tier: 'confort', unitPriceTtc: 100 }),
    ])
    expect(evaluateOffer(rule, q).totalDiscountTtc).toBe(151)
  })
})

describe('conditions', () => {
  it('exige le nombre d equipements demande', () => {
    const e = evaluateOffer(secondPairOffer(), quote([line({})]))
    expect(e.eligible).toBe(false)
    expect(e.reasons[0]).toContain('2 équipement')
  })

  it('filtre par laboratoire, categorie, indice et traitement requis', () => {
    const rule = secondPairOffer()
    rule.when = { ...emptyCondition(), labIds: ['essilor'], minEquipments: 1 }
    expect(evaluateOffer(rule, quote([line({})])).reasons[0]).toContain('Laboratoire')

    rule.when = { ...emptyCondition(), minIndex: 1.67, minEquipments: 1 }
    expect(evaluateOffer(rule, quote([line({ index: 1.6 })])).reasons[0]).toContain('Indice')

    rule.when = { ...emptyCondition(), requiredSupplementCodes: ['BLZ'], minEquipments: 1 }
    expect(evaluateOffer(rule, quote([line({})])).reasons[0]).toContain('Traitement requis')
  })

  it('respecte la fenetre de validite', () => {
    const rule = secondPairOffer()
    rule.activeFrom = '2026-09-01'
    expect(evaluateOffer(rule, quote([line({})])).reasons[0]).toContain('validité')
    rule.activeFrom = '2026-01-01'
    rule.activeTo = '2026-03-01'
    expect(evaluateOffer(rule, quote([line({})])).reasons[0]).toContain('validité')
  })

  it('respecte le magasin concerne', () => {
    const rule = secondPairOffer()
    rule.when.storeIds = ['lyon']
    expect(evaluateOffer(rule, quote([line({})])).reasons[0]).toContain('Magasin')
  })
})

describe('autres avantages', () => {
  it('offre un traitement', () => {
    const rule = newOffer({
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'traitement_offert', supplementCodes: ['BLZ'] }],
    })
    const q = quote([
      line({ lineId: 'a' }),
      line({ lineId: 't', kind: 'traitement', supplementCode: 'BLZ', unitPriceTtc: 40, quantity: 2 }),
    ])
    expect(evaluateOffer(rule, q).totalDiscountTtc).toBe(80)
  })

  it('applique une remise en pourcentage sur un perimetre choisi', () => {
    const rule = newOffer({
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'remise_pct', percent: 10, appliesTo: 'verres' }],
    })
    const q = quote([line({ lineId: 'a', unitPriceTtc: 250 }), line({ lineId: 'm', kind: 'monture', unitPriceTtc: 200, quantity: 1 })])
    expect(evaluateOffer(rule, q).totalDiscountTtc).toBe(50)
  })

  it('applique un prix fixe global', () => {
    const rule = newOffer({
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'prix_fixe', totalTtc: 400 }],
    })
    const q = quote([line({ lineId: 'a', unitPriceTtc: 250 })])
    expect(evaluateOffer(rule, q).totalDiscountTtc).toBe(100)
  })
})

describe('arbitrage entre offres', () => {
  const base = quote([
    line({ lineId: 'a', equipment: 1, unitPriceTtc: 300 }),
    line({ lineId: 'b', equipment: 2, tier: 'confort', unitPriceTtc: 120 }),
  ])

  it('ecarte les offres non cumulables au profit de la plus prioritaire', () => {
    const strong = secondPairOffer()
    const weak = newOffer({
      id: 'o2',
      priority: 10,
      stackable: false,
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'remise_pct', percent: 5, appliesTo: 'devis' }],
    })
    const out = applyOffers([weak, strong], base)
    expect(out.applied).toHaveLength(1)
    expect(out.applied[0].rule.id).toBe('o1')
    expect(out.discarded[0].rule.id).toBe('o2')
    expect(out.totalDiscountTtc).toBe(240)
  })

  it('cumule les offres qui le permettent', () => {
    const a = newOffer({
      id: 'a',
      priority: 20,
      stackable: true,
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'remise_eur', amount: 30 }],
    })
    const b = newOffer({
      id: 'b',
      priority: 10,
      stackable: true,
      when: { ...emptyCondition(), minEquipments: 1 },
      then: [{ type: 'remise_eur', amount: 20 }],
    })
    const out = applyOffers([a, b], base)
    expect(out.applied).toHaveLength(2)
    expect(out.totalDiscountTtc).toBe(50)
  })

  it('ignore une offre desactivee', () => {
    const rule = secondPairOffer()
    rule.enabled = false
    expect(applyOffers([rule], base).applied).toHaveLength(0)
  })
})
