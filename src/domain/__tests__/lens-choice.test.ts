import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseAlfCatalog } from '../edi/alf'
import {
  coatingOptions,
  emptySelection,
  gammeOptions,
  indexOptions,
  optionOf,
  optionOptions,
  poolFor,
  resolveProducts,
  secondPairCandidates,
  secondPairIndexes,
} from '../lensChoice'
import type { LensProduct } from '../types'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let products: LensProduct[]

beforeAll(() => {
  products = parseAlfCatalog(readFileSync(SAMPLE, 'utf8')).products
})

describe('dimensions du choix', () => {
  it('propose des gammes réelles, pas des déclinaisons', () => {
    const options = gammeOptions(products)
    expect(options.length).toBeLessThan(products.length / 3)
    // Une gamme ne porte ni indice ni traitement dans son nom.
    for (const o of options) {
      expect(o.value).not.toMatch(/\d\.\d/)
      expect(o.value).not.toMatch(/\b(HC|HMC|Glacier|Pola|Transitions)\b/i)
    }
  })

  it('nomme les traitements comme le catalogue', () => {
    const options = coatingOptions(products)
    expect(options.length).toBeGreaterThan(1)
    for (const o of options) expect(o.label.length).toBeGreaterThan(1)
  })

  it('distingue clair, photochromique, polarisé et teinté', () => {
    const kinds = new Set(optionOptions(products).map((o) => o.value))
    expect(kinds.has('clair')).toBe(true)
    expect(kinds.size).toBeGreaterThan(1)
  })

  it('ne dépend pas de l’ordre des réponses', () => {
    const gamme = gammeOptions(products)[0].value
    const parGamme = poolFor(products, { ...emptySelection(), gamme })
    const indice = indexOptions(parGamme)[0].value

    const ordreA = resolveProducts(products, { ...emptySelection(), gamme, indice })
    const ordreB = resolveProducts(products, { ...emptySelection(), indice, gamme })
    expect(ordreA.map((p) => p.id).sort()).toEqual(ordreB.map((p) => p.id).sort())
  })

  it('réduit le catalogue à mesure que les réponses arrivent', () => {
    const gamme = gammeOptions(products)[0].value
    const large = poolFor(products, emptySelection())
    const apresGamme = poolFor(products, { ...emptySelection(), gamme })
    const indice = indexOptions(apresGamme)[0].value
    const apresIndice = poolFor(products, { ...emptySelection(), gamme, indice })
    expect(apresGamme.length).toBeLessThan(large.length)
    expect(apresIndice.length).toBeLessThanOrEqual(apresGamme.length)
  })

  it('ne propose que des options réellement atteignables', () => {
    const gamme = gammeOptions(products)[0].value
    const pool = poolFor(products, { ...emptySelection(), gamme }, 'indice')
    for (const o of indexOptions(pool)) {
      expect(o.products.every((p) => (p.family ?? 'Autres') === gamme)).toBe(true)
    }
  })
})

describe('deuxième paire', () => {
  const progressif = () => products.find((p) => p.design === 'progressif' && p.index != null)!

  it('n’équipe jamais une deuxième paire en verre sans correction', () => {
    for (const intent of ['identique', 'solaire', 'bureau'] as const) {
      const found = secondPairCandidates(products, { first: progressif(), intent, index: null })
      expect(found.every((p) => p.design !== 'afocal')).toBe(true)
    }
  })

  it('propose un progressif quand la première paire est progressive', () => {
    const found = secondPairCandidates(products, { first: progressif(), intent: 'identique', index: null })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((p) => p.design === 'progressif')).toBe(true)
    expect(found.every((p) => optionOf(p) === 'clair')).toBe(true)
  })

  it('propose du solaire, du photochromique ou du polarisé pour une paire soleil', () => {
    const found = secondPairCandidates(products, { first: progressif(), intent: 'solaire', index: null })
    expect(found.every((p) => optionOf(p) !== 'clair')).toBe(true)
  })

  it('reste dans le laboratoire de la première paire', () => {
    const first = progressif()
    const found = secondPairCandidates(products, { first, intent: 'identique', index: null })
    expect(found.every((p) => p.labId === first.labId)).toBe(true)
  })

  it('permet de retenir le même amincissement', () => {
    const first = progressif()
    const indexes = secondPairIndexes(products, { first, intent: 'identique' })
    expect(indexes).toContain(first.index)
    const found = secondPairCandidates(products, { first, intent: 'identique', index: first.index! })
    expect(found.every((p) => p.index === first.index)).toBe(true)
  })
})
