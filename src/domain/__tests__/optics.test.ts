import { describe, expect, it } from 'vitest'
import {
  compareIndexes,
  decentrationFromPd,
  effectiveDiameterFromBoxing,
  estimateThickness,
} from '../thickness'
import { genericShapePoints, parseOma, shapeToSvgPath } from '../oma'
import { buildFrames, guessColumnMapping, searchFrames, splitDelimited } from '../frames'
import { recommend, suggestIndexes, type ClientProfile } from '../recommendation'
import { emptyPrescription } from '../prescription'

describe('estimation d epaisseur', () => {
  const base = { power: -6, effectiveDiameter: 55 }

  it('reduit l epaisseur quand l indice augmente', () => {
    const a = estimateThickness({ ...base, index: 1.5 })
    const b = estimateThickness({ ...base, index: 1.74 })
    expect(b.visibleThickness).toBeLessThan(a.visibleThickness)
  })

  it('epaissit avec la puissance', () => {
    const faible = estimateThickness({ power: -2, effectiveDiameter: 55, index: 1.5 })
    const forte = estimateThickness({ power: -8, effectiveDiameter: 55, index: 1.5 })
    expect(forte.visibleThickness).toBeGreaterThan(faible.visibleThickness)
  })

  it('epaissit avec le diametre utile', () => {
    const petit = estimateThickness({ power: -6, effectiveDiameter: 45, index: 1.6 })
    const grand = estimateThickness({ power: -6, effectiveDiameter: 65, index: 1.6 })
    expect(grand.visibleThickness).toBeGreaterThan(petit.visibleThickness)
  })

  it('reste dans les ordres de grandeur du métier', () => {
    // Repères d'atelier : un myope de -4.00 en 1.50 sur un calibre de 60 mm
    // tourne autour de 4 à 6 mm au bord ; un -8.00 autour de 8 à 11 mm.
    const faible = estimateThickness({ power: -4, effectiveDiameter: 60, index: 1.5 })
    expect(faible.edgeThickness).toBeGreaterThan(3.5)
    expect(faible.edgeThickness).toBeLessThan(6.5)

    const forte = estimateThickness({ power: -8, effectiveDiameter: 60, index: 1.5 })
    expect(forte.edgeThickness).toBeGreaterThan(7)
    expect(forte.edgeThickness).toBeLessThan(12)

    // Un hypermétrope épaissit au centre, pas au bord.
    const plus = estimateThickness({ power: 4, effectiveDiameter: 55, index: 1.5 })
    expect(plus.centerThickness).toBeGreaterThan(plus.edgeThickness)
  })

  it('ne renvoie jamais une épaisseur absurde sur une correction faible', () => {
    // Un -1.00 sur un petit calibre ne peut pas donner un bord épais.
    const r = estimateThickness({ power: -1, effectiveDiameter: 50, index: 1.5 })
    expect(r.visibleThickness).toBeLessThan(3)
  })

  it('se declare toujours approximative', () => {
    expect(estimateThickness({ ...base, index: 1.6 }).approximate).toBe(true)
  })

  it('chiffre le gain entre indices', () => {
    const rows = compareIndexes(base, [1.5, 1.6, 1.67, 1.74])
    expect(rows).toHaveLength(4)
    expect(rows[0].gainVsFirstMm).toBe(0)
    expect(rows[3].gainVsFirstMm).toBeGreaterThan(0)
    expect(rows[3].gainVsFirstPct).toBeGreaterThan(0)
  })

  it('deduit le diametre utile des cotes boxing', () => {
    expect(effectiveDiameterFromBoxing({ a: 52, b: 34 })).toBeCloseTo(62.1, 1)
    expect(effectiveDiameterFromBoxing({ ed: 58 })).toBe(58)
    expect(effectiveDiameterFromBoxing({ a: 52 })).toBeNull()
  })

  it('deduit le decentrement de l ecart pupillaire', () => {
    expect(decentrationFromPd({ a: 52, dbl: 18, pd: 62 })).toBe(8)
    expect(decentrationFromPd({ a: 52, dbl: 18 })).toBeNull()
  })
})

describe('formes OMA / VCA', () => {
  const radii = Array.from({ length: 36 }, (_, i) => 2600 + Math.round(300 * Math.cos((2 * Math.PI * i) / 36)))
  const file = ['REQ=TRCFMT', 'JOB=12345', 'FRAM=SILHOUETTE', 'MODEL=5515', 'DBL=17', `R=${radii.join(';')}`, `L=${radii.join(';')}`].join('\n')

  it('lit les rayons et reconstruit un contour', () => {
    const shape = parseOma(file, 'test.oma')
    expect(shape.right).toHaveLength(36)
    expect(shape.left).toHaveLength(36)
    expect(shape.frameBrand).toBe('SILHOUETTE')
    expect(shape.frameModel).toBe('5515')
    expect(shape.dbl).toBe(17)
  })

  it('deduit les cotes boxing du contour', () => {
    const shape = parseOma(file)
    expect(shape.a).toBeGreaterThan(50)
    expect(shape.b).toBeGreaterThan(40)
    expect(shape.ed).toBeGreaterThan(50)
  })

  it('produit un trace SVG ferme', () => {
    const path = shapeToSvgPath(parseOma(file).right)
    expect(path.startsWith('M')).toBe(true)
    expect(path.endsWith('Z')).toBe(true)
  })

  it('ignore commentaires et lignes vides', () => {
    const shape = parseOma('// commentaire\n\nDBL=18\n')
    expect(shape.dbl).toBe(18)
    expect(shape.right).toHaveLength(0)
  })

  it('genere des formes generiques exploitables', () => {
    const points = genericShapePoints('rectangle', 52)
    expect(points).toHaveLength(180)
    const xs = points.map((p) => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(52, 0)
  })
})

describe('catalogue montures', () => {
  const csv = [
    'Marque;Modele;Reference;Coloris;Calibre;A;B;Pont;EAN;Prix HT',
    'Silhouette;Titan Minimal;5515;Or;52;52;32;17;9007974123456;149,50',
    'LINDBERG;Air Titanium;2077;Noir;50;50;33;19;5701234567890;210',
  ].join('\n')

  it('detecte le separateur et les colonnes', () => {
    const { headers, rows, delimiter } = splitDelimited(csv)
    expect(delimiter).toBe(';')
    expect(rows).toHaveLength(2)
    const mapping = guessColumnMapping(headers)
    expect(mapping.brand).toBe(0)
    expect(mapping.reference).toBe(2)
    expect(mapping.dbl).toBe(7)
    expect(mapping.gtin).toBe(8)
  })

  it('construit les montures avec leurs mensurations', () => {
    const { headers, rows } = splitDelimited(csv)
    const { frames, skipped } = buildFrames(rows, guessColumnMapping(headers))
    expect(skipped).toBe(0)
    expect(frames).toHaveLength(2)
    expect(frames[0].brand).toBe('Silhouette')
    expect(frames[0].a).toBe(52)
    expect(frames[0].dbl).toBe(17)
    expect(frames[0].priceHt).toBe(149.5)
  })

  it('recherche par marque, modele ou code barres', () => {
    const { headers, rows } = splitDelimited(csv)
    const { frames } = buildFrames(rows, guessColumnMapping(headers))
    expect(searchFrames(frames, 'lindberg')).toHaveLength(1)
    expect(searchFrames(frames, '9007974123456')).toHaveLength(1)
    expect(searchFrames(frames, 'inexistant')).toHaveLength(0)
  })
})

describe('recommandation', () => {
  const profile = (o: Partial<ClientProfile> = {}): ClientProfile => ({
    firstName: '',
    lastName: '',
    age: null,
    needs: [],
    ...o,
  })

  it('ne recommande rien sans donnees', () => {
    const r = recommend(profile(), emptyPrescription())
    expect(r.confidence).toBe('aucune')
    expect(r.family).toBeUndefined()
    expect(r.missing).toContain('la correction')
  })

  it('ne colle pas un progressif a un enfant myope', () => {
    const rx = emptyPrescription()
    rx.od.sphere = -2
    rx.og.sphere = -2
    const r = recommend(profile({ age: 5 }), rx)
    expect(r.design).toBe('unifocal')
    expect(r.family).toBe('unifocal')
  })

  it('propose un progressif quand l ordonnance porte une addition', () => {
    const rx = emptyPrescription()
    rx.od.sphere = 1
    rx.od.addition = 2
    rx.og.sphere = 1
    rx.og.addition = 2
    const r = recommend(profile({ age: 52 }), rx)
    expect(r.design).toBe('progressif')
    expect(r.confidence).toBe('solide')
  })

  it('reste indicatif tant que l age manque', () => {
    const rx = emptyPrescription()
    rx.od.sphere = -3
    expect(recommend(profile(), rx).confidence).toBe('indicative')
  })

  it('conseille un indice proportionne a la puissance', () => {
    expect(suggestIndexes(null)).toEqual([])
    expect(suggestIndexes(-1)).toEqual([1.5, 1.6])
    expect(suggestIndexes(-5)).toEqual([1.6, 1.67])
    expect(suggestIndexes(-9)).toEqual([1.74, 1.67])
  })

  it('met en avant les traitements repondant aux besoins declares', () => {
    const rx = emptyPrescription()
    rx.od.sphere = -3
    const r = recommend(profile({ age: 30, needs: ['ecran', 'exterieur'] }), rx)
    expect(r.highlights).toContain('lumiere_bleue')
    expect(r.highlights).toContain('photochromique')
  })
})
