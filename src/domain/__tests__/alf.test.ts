import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { detectEdiFormat, parseAlfCatalog, type AlfParseResult } from '../edi/alf'
import { categoryOf, tierOf } from '../classify'

/**
 * L'extrait est genere depuis le vrai catalogue Shamir livre avec le projet :
 * meme entete, memes suppléments, memes incompatibilites, et 325 references
 * couvrant tous les designs et tous les indices.
 */
const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')

let result: AlfParseResult

beforeAll(() => {
  result = parseAlfCatalog(readFileSync(SAMPLE, 'utf8'), { fileName: 'SHAMIR_ALF_EXTRAIT.CV.txt' })
})

describe('detection de format', () => {
  it('reconnait un fichier ALF', () => {
    expect(detectEdiFormat(readFileSync(SAMPLE, 'utf8').slice(0, 2000))).toBe('alf')
  })
  it('reconnait un CSV generique', () => {
    expect(detectEdiFormat('marque;modele;reference\nA;B;C')).toBe('csv')
  })
})

describe('entete fournisseur', () => {
  it('lit le laboratoire et la devise', () => {
    expect(result.lab.name).toBe('SHAMIR FRANCE')
    expect(result.lab.id).toBe('shamir-france')
    expect(result.lab.currency).toBe('EUR')
    expect(result.lab.ediHeader?.version).toBe('V11R18')
  })
})

describe('references verre', () => {
  it('lit toutes les fiches sans ligne ignoree', () => {
    expect(result.products.length).toBe(325)
    expect(result.report.counts.skippedLines).toBe(0)
  })

  it('classe les designs a partir du code fournisseur', () => {
    const designs = new Set(result.products.map((p) => p.design))
    expect(designs).toContain('progressif')
    expect(designs).toContain('unifocal')
    expect(designs).toContain('bifocal')
    expect(designs).toContain('degressif')
    expect(designs).toContain('afocal')
  })

  it('couvre toute la gamme d indices, 1.74 compris', () => {
    const indexes = [...new Set(result.products.map((p) => p.index))].sort()
    expect(indexes).toEqual([1.5, 1.53, 1.56, 1.59, 1.6, 1.67, 1.74, 1.8])
  })

  it('lit matiere, Abbe et protection UV', () => {
    const poly = result.products.find((p) => p.index === 1.59)!
    expect(poly.material).toBe('polycarbonate')
    expect(poly.abbe).toBe(30)
    const trivex = result.products.find((p) => p.index === 1.53)!
    expect(trivex.material).toBe('trivex')
    expect(result.products.every((p) => p.uvNm == null || p.uvNm >= 320)).toBe(true)
  })

  it('reconstruit le nom commercial complet depuis la description', () => {
    // Le libelle fournisseur est abrege, la description porte le nom complet.
    const abbreviated = result.products.find((p) => /^Att3 /.test(p.rawName))
    if (abbreviated) {
      expect(abbreviated.commercialName).toMatch(/^Attitude III/)
      expect(abbreviated.family).toMatch(/^Attitude III/)
      expect(abbreviated.family).not.toMatch(/\d\.\d/)
    }
    // Quand la description est une phrase marketing generique, on garde le libelle.
    const generic = result.products.find((p) => /^Verre /i.test(p.description ?? ''))
    if (generic) expect(generic.commercialName).toBe(generic.rawName)
  })

  it('ne confond pas une déclinaison avec une gamme', () => {
    // Une gamme est une ligne de produit, pas une variante de traitement.
    // « Attitude III Fashion18 Poly Transitions Gen8 Brun HC » appartient à la
    // gamme « Attitude III Fashion18 » : matière, photochromie, teinte et
    // traitement n'en font pas partie.
    const familles = new Map<string, number>()
    for (const p of result.products) {
      const f = p.family ?? '—'
      familles.set(f, (familles.get(f) ?? 0) + 1)
    }
    // Sur cet extrait, une extraction correcte donne quelques dizaines de
    // gammes, pas une par référence.
    expect(familles.size).toBeLessThan(result.products.length / 3)

    for (const famille of familles.keys()) {
      expect(famille).not.toMatch(/\d\.\d/)
      expect(famille).not.toMatch(/\b(HC|HMC|Gla\+|Glacier|Pola|Transitions|PhotoV|AFog)\b/i)
    }
  })

  it('distingue deux references par ailleurs identiques', () => {
    const progressifs = result.products.filter((p) => p.design === 'progressif' && p.index === 1.5)
    const names = new Set(progressifs.map((p) => p.displayName))
    // Sans la gamme dans le libelle, toutes ces references s'appelleraient
    // « Progressif 1.5 » et seraient indiscernables a l'ecran.
    expect(names.size).toBeGreaterThan(1)
  })

  it('ne montre jamais un code fournisseur au client', () => {
    for (const p of result.products.slice(0, 60)) {
      expect(p.displayName).not.toContain(p.supplierCode)
      expect(p.displayName.length).toBeGreaterThan(8)
    }
  })
})

describe('tarifs', () => {
  it('trouve un tarif HT pour chaque reference', () => {
    const missing = result.products.filter((p) => p.listPriceHt == null)
    expect(missing).toHaveLength(0)
    expect(result.report.warnings).toHaveLength(0)
  })

  it('donne des tarifs coherents avec le marche verrier', () => {
    const progressifs = result.products.filter((p) => p.design === 'progressif' && p.listPriceHt != null)
    const unifocaux = result.products.filter((p) => p.design === 'unifocal' && p.listPriceHt != null)
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const pAvg = avg(progressifs.map((p) => p.listPriceHt!))
    const uAvg = avg(unifocaux.map((p) => p.listPriceHt!))
    expect(pAvg).toBeGreaterThan(uAvg)
    expect(pAvg).toBeGreaterThan(50)
    expect(pAvg).toBeLessThan(400)
  })

  it('conserve le detail des zones de puissance', () => {
    const withZones = result.products.filter((p) => p.priceZones.length > 1)
    expect(withZones.length).toBeGreaterThan(0)
    const z = withZones[0].priceZones
    expect(z.every((zone) => zone.priceHt > 0)).toBe(true)
  })

  it('conserve les plages de puissance disponibles', () => {
    const rx = result.products.find((p) => p.powerRanges.length > 0)!
    const range = rx.powerRanges[0]
    expect(range.gamme.length).toBeGreaterThan(0)
    expect(typeof range.sphereMin === 'number' || range.sphereMin === undefined).toBe(true)
  })
})

describe('suppléments et compatibilites', () => {
  it('lit les trois familles de suppléments', () => {
    const kinds = new Set(result.supplements.map((s) => s.kind))
    expect(kinds).toContain('teinte')
    expect(kinds).toContain('traitement')
    expect(kinds).toContain('prestation')
    expect(result.supplements.length).toBe(131)
  })

  it('reconnait filtre bleu, photochromique et polarisant', () => {
    expect(result.supplements.find((s) => s.code === 'BLZ')?.blueFilter).toBe(true)
    expect(result.supplements.find((s) => s.code === 'PHO')?.photochromic).toBe(true)
    expect(result.supplements.find((s) => s.code === 'POL')?.polarized).toBe(true)
  })

  it('lit la majoration tarifaire reelle de chaque supplement', () => {
    const perce = result.supplements.find((s) => s.code === '73')!
    expect(perce.label).toContain('Perce')
    expect(perce.defaultPriceHt).toBe(9.5)
    const miroir = result.supplements.find((s) => s.code === '158')!
    expect(miroir.defaultPriceHt).toBeGreaterThan(15)
  })

  it('distingue un traitement inclus d un traitement sans tarif', () => {
    const inclus = result.supplements.find((s) => s.code === 'GUV')!
    expect(inclus.defaultPriceHt).toBe(0)
  })

  it('relie chaque verre a ses suppléments compatibles et a leur majoration', () => {
    const withLinks = result.products.filter((p) => p.supplementCodes.length > 0)
    expect(withLinks.length).toBeGreaterThan(300)
    expect(result.report.counts.associations).toBeGreaterThan(5000)

    // Chaque code compatible porte sa majoration HT, y compris zero.
    for (const p of withLinks) {
      for (const code of p.supplementCodes) {
        expect(typeof p.supplementPrices[code]).toBe('number')
      }
    }

    const perce = withLinks.find((p) => p.supplementPrices['73'] != null)!
    expect(perce.supplementPrices['73']).toBe(9.5)
  })

  it('lit les incompatibilites entre suppléments, dans les deux sens', () => {
    expect(result.exclusions.length).toBe(3319)
    const pair = result.exclusions.find((e) => e.a === '019' && e.b === '029')
    expect(pair).toBeDefined()
  })
})

describe('classification commerciale', () => {
  it('range chaque reference dans une categorie de prix', () => {
    for (const p of result.products) {
      expect(categoryOf(p)).toBeTruthy()
      expect(['essentiel', 'confort', 'premium']).toContain(tierOf(p))
    }
  })

  it('monte en gamme avec l indice et le traitement', () => {
    const basic = result.products.find((p) => p.index === 1.5 && p.coatingCode === 'HC')
    const top = result.products.find((p) => (p.index ?? 0) >= 1.67 && p.coatingCode === 'GUV')
    if (basic) expect(tierOf(basic)).toBe('essentiel')
    if (top) expect(tierOf(top)).toBe('premium')
  })
})

describe('performance', () => {
  it('analyse l extrait en moins d une seconde', () => {
    const text = readFileSync(SAMPLE, 'utf8')
    const t0 = performance.now()
    parseAlfCatalog(text)
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
