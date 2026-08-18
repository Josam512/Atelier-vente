import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseAlfCatalog } from '../edi/alf'
import {
  activeRestrictions,
  areSupplementsCompatible,
  availableIndexes,
  availableSupplements,
  filterProducts,
  isStepVisible,
  newJourney,
  newStep,
  visibleSteps,
  type CatalogSlice,
  type JourneyStep,
} from '../journey'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let catalog: CatalogSlice

beforeAll(() => {
  const r = parseAlfCatalog(readFileSync(SAMPLE, 'utf8'))
  const compatibility = new Map<string, Set<string>>()
  for (const p of r.products) compatibility.set(p.id, new Set(p.supplementCodes))
  catalog = {
    products: r.products,
    supplements: r.supplements,
    compatibility,
    exclusions: new Set(r.exclusions.map((e) => (e.a < e.b ? `${e.a}|${e.b}` : `${e.b}|${e.a}`))),
  }
})

describe('visibilite conditionnelle des etapes', () => {
  const step = (conditions: JourneyStep['conditions']) => newStep({ id: 's2', conditions })

  it('affiche une etape sans condition', () => {
    expect(isStepVisible(newStep({}), {})).toBe(true)
  })

  it('n affiche l etape que si le choix precedent correspond', () => {
    const s = step([{ stepId: 's1', operator: 'est', values: ['progressif'] }])
    expect(isStepVisible(s, { s1: ['progressif'] })).toBe(true)
    expect(isStepVisible(s, { s1: ['unifocal'] })).toBe(false)
    expect(isStepVisible(s, {})).toBe(false)
  })

  it('gere parmi, n est pas, renseigne et vide', () => {
    expect(isStepVisible(step([{ stepId: 's1', operator: 'parmi', values: ['a', 'b'] }]), { s1: ['b'] })).toBe(true)
    expect(isStepVisible(step([{ stepId: 's1', operator: 'nest_pas', values: ['a'] }]), { s1: ['b'] })).toBe(true)
    expect(isStepVisible(step([{ stepId: 's1', operator: 'renseigne', values: [] }]), { s1: ['x'] })).toBe(true)
    expect(isStepVisible(step([{ stepId: 's1', operator: 'vide', values: [] }]), {})).toBe(true)
  })

  it('exige que toutes les conditions soient vraies', () => {
    const s = step([
      { stepId: 's1', operator: 'est', values: ['progressif'] },
      { stepId: 'sx', operator: 'renseigne', values: [] },
    ])
    expect(isStepVisible(s, { s1: ['progressif'] })).toBe(false)
    expect(isStepVisible(s, { s1: ['progressif'], sx: ['oui'] })).toBe(true)
  })

  it('ordonne et filtre les etapes visibles', () => {
    const j = newJourney('shamir-france', 'progressif', 'Test')
    j.steps = [
      newStep({ id: 'b', order: 2 }),
      newStep({ id: 'a', order: 1 }),
      newStep({ id: 'c', order: 3, conditions: [{ stepId: 'a', operator: 'renseigne', values: [] }] }),
    ]
    expect(visibleSteps(j, {}).map((s) => s.id)).toEqual(['a', 'b'])
    expect(visibleSteps(j, { a: ['x'] }).map((s) => s.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('restrictions declenchees par un choix', () => {
  it('restreint les valeurs autorisees d une etape ulterieure', () => {
    const j = newJourney('shamir-france', 'progressif', 'Test')
    j.steps = [
      newStep({
        id: 'gamme',
        manualOptions: [
          {
            id: 'o1',
            label: 'Premium',
            value: 'premium',
            restricts: [{ stepId: 'indice', allowedValues: ['1.6', '1.67', '1.74'] }],
          },
        ],
      }),
      newStep({ id: 'indice' }),
    ]
    const r = activeRestrictions(j, { gamme: ['premium'] }, {})
    expect([...r.indice]).toEqual(['1.6', '1.67', '1.74'])
    expect(activeRestrictions(j, {}, {}).indice).toBeUndefined()
  })
})

describe('options tirees du catalogue reel', () => {
  const ctx = { labId: 'shamir-france', supplementCodes: [] as string[] }

  it('ne propose que les indices reellement au catalogue', () => {
    const indexes = availableIndexes(catalog, { ...ctx, design: 'progressif' })
    expect(indexes.length).toBeGreaterThan(3)
    expect(indexes).toContain(1.74)
    expect(indexes.every((i) => i >= 1.5)).toBe(true)
  })

  it('restreint les produits au design et a l indice demandes', () => {
    const found = filterProducts(catalog, { ...ctx, design: 'progressif', index: 1.67 })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((p) => p.design === 'progressif' && p.index === 1.67)).toBe(true)
  })

  it('ne propose que les teintes que le laboratoire accepte sur ces verres', () => {
    const tints = availableSupplements(catalog, { ...ctx, design: 'progressif' }, 'teinte')
    expect(tints.length).toBeGreaterThan(0)
    expect(tints.every((s) => s.kind === 'teinte')).toBe(true)
  })

  it('retire les suppléments incompatibles avec un choix deja fait', () => {
    const all = availableSupplements(catalog, { ...ctx, design: 'progressif' }, 'teinte')
    const picked = all.find((s) =>
      all.some((o) => o.code !== s.code && !areSupplementsCompatible(catalog, s.code, o.code)),
    )!
    const after = availableSupplements(
      catalog,
      { ...ctx, design: 'progressif', supplementCodes: [picked.code] },
      'teinte',
    )
    // La teinte retenue reste affichable pour rester selectionnee,
    // mais toutes celles qui l'excluent disparaissent.
    expect(after.find((s) => s.code === picked.code)).toBeDefined()
    expect(after.length).toBeLessThan(all.length)
    expect(
      after.every((s) => s.code === picked.code || areSupplementsCompatible(catalog, picked.code, s.code)),
    ).toBe(true)
  })

  it('expose la compatibilite entre deux suppléments', () => {
    expect(areSupplementsCompatible(catalog, '019', '029')).toBe(false)
    expect(areSupplementsCompatible(catalog, '019', '019')).toBe(true)
  })

  it('ne retient que les verres acceptant un traitement donne', () => {
    const withBlue = filterProducts(catalog, { ...ctx, supplementCodes: ['BLZ'] })
    expect(withBlue.length).toBeGreaterThan(0)
    expect(withBlue.length).toBeLessThan(catalog.products.length)
  })
})
