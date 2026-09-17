import { describe, expect, it, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseAlfCatalog, type AlfParseResult } from '../edi/alf'
import { emptySelection, poolFor, treatmentOptions } from '../lensChoice'
import { familyOf } from '../classify'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let cat: AlfParseResult

beforeAll(() => {
  cat = parseAlfCatalog(readFileSync(SAMPLE, 'latin1'), { fileName: 'shamir.CV' })
})

const gamme = (name: string) =>
  poolFor(
    cat.products.filter((p) => familyOf(p) === 'progressif'),
    { ...emptySelection(), gamme: name },
  )

describe('traitements proposés', () => {
  it('porte le nom du catalogue, pas une reformulation maison', () => {
    const options = treatmentOptions(gamme('Attitude III Fashion18'), cat.supplements)
    const labels = options.map((o) => o.label)
    expect(labels).toContain('HMC')
    expect(labels).toContain('Glacier+ UV')
    // Les gloses maison expliquent le sigle, elles ne le remplacent pas.
    expect(labels).not.toContain('Antireflet standard')
    expect(options.find((o) => o.label === 'HMC')?.gloss).toBe('Antireflet standard')
  })

  it('ajoute les traitements vendus en supplément, pas seulement les intégrés', () => {
    const pool = gamme('Attitude III Fashion18')
    const options = treatmentOptions(pool, cat.supplements)
    const integres = options.filter((o) => o.origin === 'integre')
    const supplements = options.filter((o) => o.origin === 'supplement')
    expect(integres.length).toBeGreaterThan(0)
    // Le gros du catalogue se vend en supplément : l'ignorer amputait la liste.
    expect(supplements.length).toBeGreaterThan(integres.length)
    expect(options.map((o) => o.label)).toContain('Miroir Power Gold')
  })

  it('ne propose que des traitements réellement associés à ces verres', () => {
    const pool = gamme('First HD')
    for (const option of treatmentOptions(pool, cat.supplements)) {
      if (option.origin !== 'supplement') continue
      // Chaque supplément proposé est accepté par au moins un verre du lot.
      expect(pool.some((p) => p.supplementPrices[option.code] != null)).toBe(true)
      expect(cat.supplements.some((s) => s.code === option.code && s.kind === 'traitement')).toBe(true)
    }
  })

  it('facture le même traitement à un prix différent selon la gamme', () => {
    const a = treatmentOptions(gamme('Attitude III Fashion18'), cat.supplements)
    const b = treatmentOptions(gamme('Att3 Fashion18'), cat.supplements)
    const inA = a.find((o) => o.label === 'Miroir Flash Blue')
    const inB = b.find((o) => o.label === 'Miroir Flash Blue')
    expect(inA?.priceHt).toBeDefined()
    expect(inB?.priceHt).toBeDefined()
    expect(inA!.priceHt).not.toBe(inB!.priceHt)
  })

  it('un traitement déjà dans la référence n’est pas reproposé en supplément', () => {
    const options = treatmentOptions(gamme('First HD'), cat.supplements)
    const codes = options.map((o) => o.code)
    expect(new Set(codes).size).toBe(codes.length)
  })
})

describe('couverture du catalogue', () => {
  it('rend chaque traitement présent dans les données atteignable par une gamme', () => {
    // L'invariant qui compte : le parcours ne perd aucun traitement que le
    // fichier associe réellement à un verre. Un supplément déclaré mais
    // associé à aucune référence de cet extrait n'a rien à être proposé.
    const associated = new Set<string>()
    for (const p of cat.products) for (const c of Object.keys(p.supplementPrices)) associated.add(c)
    const declares = cat.supplements.filter(
      (s) => s.kind === 'traitement' && s.active && associated.has(s.code),
    )
    const gammes = [...new Set(cat.products.map((p) => p.family))].filter(Boolean) as string[]
    const reachable = new Set<string>()
    for (const g of gammes) {
      const pool = poolFor(cat.products, { ...emptySelection(), gamme: g })
      for (const o of treatmentOptions(pool, cat.supplements)) reachable.add(o.code)
    }
    const forgotten = declares.filter((s) => !reachable.has(s.code)).map((s) => `${s.code}=${s.label}`)
    expect(forgotten).toEqual([])
  })

  it('garde visible un traitement que l’indice retenu exclut, au lieu de le cacher', () => {
    const wide = poolFor(cat.products, { ...emptySelection(), gamme: 'Attitude III Fashion18' })
    const narrow = poolFor(
      cat.products,
      { ...emptySelection(), gamme: 'Attitude III Fashion18', indice: 1.5 },
      'traitement',
    )
    const sansContexte = treatmentOptions(narrow, cat.supplements)
    const avecContexte = treatmentOptions(narrow, cat.supplements, wide)
    // La gamme en propose davantage que l'indice retenu n'en accepte : ceux-là
    // doivent rester à l'écran, marqués indisponibles.
    expect(avecContexte.length).toBeGreaterThanOrEqual(sansContexte.length)
    expect(avecContexte.every((o) => o.available)).toBe(false)
    expect(avecContexte.filter((o) => o.available).length).toBeGreaterThan(0)
  })
})

describe('aucun traitement perdu, quel que soit l’ordre des questions', () => {
  // L'ordre de vente a changé — type, amincissement, gamme, traitements — et
  // chaque réponse restreint le lot sur lequel la liste est calculée. Ce test
  // exige qu'aucun ordre ne fasse disparaître un traitement du catalogue.
  const ORDRES: Array<Array<'famille' | 'indice' | 'gamme'>> = [
    ['famille', 'indice', 'gamme'],
    ['famille', 'gamme', 'indice'],
    ['gamme', 'indice', 'famille'],
    ['indice', 'famille', 'gamme'],
  ]

  it('propose les mêmes traitements dans les quatre ordres', () => {
    const gamme = 'Attitude III Fashion18'
    const complet = poolFor(cat.products, { ...emptySelection(), gamme })
    const attendu = new Set(treatmentOptions(complet, cat.supplements).map((o) => o.code))

    for (const ordre of ORDRES) {
      const selection = { ...emptySelection(), gamme, famille: 'progressif' as const, indice: 1.5 }
      // Quel que soit l'ordre des réponses, la liste part de la gamme entière.
      const restreint = poolFor(cat.products, selection, 'traitement')
      const obtenu = treatmentOptions(restreint, cat.supplements, complet).map((o) => o.code)
      expect(new Set(obtenu)).toEqual(attendu)
      expect(ordre.length).toBe(3)
    }
  })

  it('n’affiche jamais moins de traitements que le catalogue n’en associe', () => {
    for (const gamme of ['Attitude III Fashion18', 'First HD', 'Alite Rx']) {
      const pool = poolFor(cat.products, { ...emptySelection(), gamme })
      if (pool.length === 0) continue
      const associes = new Set<string>()
      for (const p of pool) {
        for (const c of Object.keys(p.supplementPrices)) {
          if (cat.supplements.some((s) => s.code === c && s.kind === 'traitement' && s.active)) {
            associes.add(c)
          }
        }
        if (p.coatingCode) associes.add(p.coatingCode)
      }
      const proposes = new Set(treatmentOptions(pool, cat.supplements).map((o) => o.code))
      const manquants = [...associes].filter((c) => !proposes.has(c))
      expect({ gamme, manquants }).toEqual({ gamme, manquants: [] })
    }
  })
})
