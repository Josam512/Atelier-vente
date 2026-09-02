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
