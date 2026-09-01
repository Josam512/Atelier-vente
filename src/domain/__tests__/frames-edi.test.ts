import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { isFrameCatalog, parseFrameCatalog, type FrameImportResult } from '../edi/frames'
import { searchFrames } from '../frames'
import { effectiveDiameterFromBoxing } from '../thickness'

/** Extrait du vrai catalogue Safilo France livré avec le projet. */
const SAMPLE = resolve(__dirname, '../../../samples/SAFILO_CM_EXTRAIT.CM.txt')
let result: FrameImportResult

beforeAll(() => {
  result = parseFrameCatalog(readFileSync(SAMPLE, 'utf8'), { fileName: 'SAFILO_CM_EXTRAIT.CM.txt' })
})

describe('reconnaissance du format', () => {
  it('distingue un catalogue montures', () => {
    expect(isFrameCatalog(readFileSync(SAMPLE, 'utf8').slice(0, 2000))).toBe(true)
  })
  it('ne confond pas avec un catalogue verres', () => {
    expect(isFrameCatalog('10;01;AFO102;1;20221230\n11;01;AFO102;1;Stock')).toBe(false)
  })
})

describe('en-tête', () => {
  it('lit fournisseur, devise et version', () => {
    expect(result.header.supplierName).toContain('SAFILO')
    expect(result.header.currency).toBe('EUR')
    expect(result.header.version).toContain('V11R18')
  })
})

describe('fiches montures', () => {
  it('lit toutes les références sans ligne ignorée', () => {
    expect(result.frames.length).toBeGreaterThan(400)
    expect(result.counts.skippedLines).toBe(0)
  })

  it('retrouve les marques du groupe', () => {
    expect(result.brands).toContain('POLAROID')
    expect(result.brands).toContain('CARRERA')
    expect(result.brands.length).toBeGreaterThan(10)
  })

  it('lit marque, modèle, coloris et code coloris', () => {
    const frame = result.frames.find((f) => f.model && f.color && f.colorCode)!
    expect(frame.brand.length).toBeGreaterThan(1)
    expect(frame.model.length).toBeGreaterThan(1)
    expect(frame.colorCode!.length).toBeGreaterThan(0)
  })

  it('lit la côte A, le pont et la longueur de branche', () => {
    expect(result.counts.withSizeA).toBe(result.counts.frames)
    expect(result.counts.withBridge).toBe(result.counts.frames)
    const frame = result.frames[0]
    expect(frame.a).toBeGreaterThan(35)
    expect(frame.a).toBeLessThan(70)
    expect(frame.dbl).toBeGreaterThan(10)
    expect(frame.dbl).toBeLessThan(30)
    expect(frame.templeLength).toBeGreaterThan(100)
  })

  it('signale honnêtement l’absence de côte B', () => {
    expect(result.counts.withHeightB).toBe(0)
    expect(result.warnings.join(' ')).toContain('côte B')
  })

  it('convertit le tarif exprimé en centimes', () => {
    const priced = result.frames.filter((f) => f.priceHt != null)
    expect(priced.length).toBe(result.counts.frames)
    for (const f of priced.slice(0, 50)) {
      expect(f.priceHt!).toBeGreaterThan(5)
      expect(f.priceHt!).toBeLessThan(2000)
    }
  })

  it('lit le code-barres et la photo fournisseur', () => {
    expect(result.counts.withGtin).toBe(result.counts.frames)
    expect(result.frames[0].gtin).toMatch(/^\d{12,13}$/)
    expect(result.frames[0].imageUrl).toMatch(/^https:\/\//)
  })
})

describe('second dialecte : Andy Brook', () => {
  const ANDY = resolve(__dirname, '../../../samples/ANDYBROOK_CM_EXTRAIT.CM.txt')
  let andy: FrameImportResult

  beforeAll(() => {
    andy = parseFrameCatalog(readFileSync(ANDY, 'utf8'), { fileName: 'ANDYBROOK_CM_EXTRAIT.CM.txt' })
  })

  it('reconnaît le fichier comme un catalogue montures', () => {
    expect(isFrameCatalog(readFileSync(ANDY, 'utf8').slice(0, 2000))).toBe(true)
  })

  it('lit les fiches malgré un numéro d’enregistrement différent', () => {
    // Safilo publie en 31, Andy Brook en 30 : le dialecte est détecté.
    expect(andy.frames.length).toBeGreaterThan(400)
    expect(andy.counts.skippedLines).toBe(0)
  })

  it('lit marque, modèle, coloris et code coloris', () => {
    const frame = andy.frames[0]
    expect(frame.brand).toMatch(/Brook/i)
    expect(frame.model.length).toBeGreaterThan(1)
    expect(frame.colorCode).toMatch(/^C/)
    expect(frame.color!.length).toBeGreaterThan(1)
  })

  it('lit la côte A et le pont', () => {
    expect(andy.counts.withSizeA).toBe(andy.counts.frames)
    expect(andy.counts.withBridge).toBe(andy.counts.frames)
    for (const f of andy.frames.slice(0, 40)) {
      expect(f.a!).toBeGreaterThan(35)
      expect(f.a!).toBeLessThan(70)
      expect(f.dbl!).toBeGreaterThan(10)
      expect(f.dbl!).toBeLessThan(30)
    }
  })

  it('lit un tarif exprimé en euros, pas en centimes', () => {
    // Safilo publie 5800 pour 58 €, Andy Brook publie 14.90 pour 14,90 €.
    for (const f of andy.frames.slice(0, 40)) {
      expect(f.priceHt!).toBeGreaterThan(5)
      expect(f.priceHt!).toBeLessThan(500)
    }
  })

  it('écarte une longueur de branche invraisemblable', () => {
    // Ce fournisseur inscrit parfois 60 dans la colonne branche.
    for (const f of andy.frames) {
      if (f.templeLength != null) {
        expect(f.templeLength).toBeGreaterThanOrEqual(100)
        expect(f.templeLength).toBeLessThanOrEqual(160)
      }
    }
  })

  it('lit le code-barres', () => {
    expect(andy.frames[0].gtin).toMatch(/^\d{12,14}$/)
  })
})

describe('exploitation dans la vente', () => {
  it('retrouve une monture par marque, modèle ou code-barres', () => {
    const frame = result.frames[0]
    expect(searchFrames(result.frames, frame.model).length).toBeGreaterThan(0)
    expect(searchFrames(result.frames, frame.gtin!).length).toBeGreaterThan(0)
    expect(searchFrames(result.frames, frame.brand).length).toBeGreaterThan(0)
  })

  it('ne peut pas déduire le diamètre utile sans la côte B', () => {
    const frame = result.frames[0]
    expect(effectiveDiameterFromBoxing({ a: frame.a, b: frame.b })).toBeNull()
    // Avec une hauteur saisie à la main, le calcul redevient possible.
    expect(effectiveDiameterFromBoxing({ a: frame.a, b: 34 })).toBeGreaterThan(frame.a!)
  })
})
