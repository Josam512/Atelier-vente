import { describe, expect, it } from 'vitest'
import {
  availableDiameter,
  estimateEyeThickness,
  estimatePairThickness,
  meridianPower,
  opticalCenter,
  thicknessAssumptions,
  type FrameGeometry,
} from './frameThickness'

const round50: FrameGeometry = { hbox: 50, vbox: 50, dbl: 18, genericShape: 'ronde', mount: 'cercle' }
// Centré : demi-écart = (A + pont) / 2, aucun décentrement.
const centered = { monoPd: (50 + 18) / 2, height: 25 }

const eye = (sphere: number, index = 1.5, extra: Partial<Parameters<typeof estimateEyeThickness>[0]> = {}) =>
  estimateEyeThickness({
    eye: 'od',
    rx: { sphere },
    index,
    frame: round50,
    centration: centered,
    ...extra,
  })

describe('épaisseur par œil dans la monture', () => {
  it('un plan reste uniforme', () => {
    const r = eye(0)
    expect(r.centerThickness).toBe(r.maxEdge.thickness)
    expect(r.minEdge).toBe(r.centerThickness)
  })

  it('−4,00 en 1,5 dans un rond de 50 : bord autour de 4,5 mm', () => {
    const r = eye(-4)
    expect(r.centerThickness).toBe(2)
    expect(r.visible.where).toBe('bord')
    expect(r.maxEdge.thickness).toBeGreaterThan(4.2)
    expect(r.maxEdge.thickness).toBeLessThan(5)
  })

  it('+4,00 en 1,5 : centre autour de 3,6 mm, bord au minimum du cerclé', () => {
    const r = eye(4)
    expect(r.visible.where).toBe('centre')
    expect(r.centerThickness).toBeGreaterThan(3.3)
    expect(r.centerThickness).toBeLessThan(4)
    expect(r.minEdge).toBeCloseTo(1, 1)
  })

  it('un indice plus élevé amincit et allège', () => {
    const r15 = eye(-6, 1.5)
    const r167 = eye(-6, 1.67)
    expect(r167.maxEdge.thickness).toBeLessThan(r15.maxEdge.thickness - 1)
    expect(r167.weightGrams).toBeLessThan(r15.weightGrams)
  })

  it('pupille côté nasal : le bord temporal épaissit en myopie', () => {
    const r = estimateEyeThickness({
      eye: 'od',
      rx: { sphere: -4 },
      index: 1.5,
      frame: round50,
      centration: { monoPd: 30, height: 25 },
    })
    expect(r.temporalEdge).toBeGreaterThan(r.nasalEdge + 1)
    expect(r.maxEdge.position).toBe('temporal')
  })

  it('le grand calibre se paie : rectangle de 56 plus épais qu’un rond de 46', () => {
    const big: FrameGeometry = { hbox: 56, vbox: 40, dbl: 16, genericShape: 'rectangle', mount: 'cercle' }
    const small: FrameGeometry = { hbox: 46, vbox: 46, dbl: 20, genericShape: 'ronde', mount: 'cercle' }
    const c = { monoPd: 31, height: null }
    const a = estimateEyeThickness({ eye: 'od', rx: { sphere: -5 }, index: 1.6, frame: big, centration: c })
    const b = estimateEyeThickness({ eye: 'od', rx: { sphere: -5 }, index: 1.6, frame: small, centration: c })
    expect(a.maxEdge.thickness).toBeGreaterThan(b.maxEdge.thickness + 1)
  })

  it('cylindre d’axe 180 : la puissance forte est verticale, haut et bas épaissis', () => {
    const r = estimateEyeThickness({
      eye: 'od',
      rx: { sphere: 0, cylinder: -3, axis: 180 },
      index: 1.5,
      frame: round50,
      centration: centered,
    })
    expect(meridianPower({ sphere: 0, cylinder: -3, axis: 180 }, 90)).toBeCloseTo(-3)
    expect(meridianPower({ sphere: 0, cylinder: -3, axis: 180 }, 0)).toBeCloseTo(0)
    expect(['haut', 'bas']).toContain(r.maxEdge.position)
    expect(r.nasalEdge).toBeLessThan(r.maxEdge.thickness - 1)
  })

  it('cylindre positif ou négatif : même verre, même épaisseur', () => {
    const minus = estimateEyeThickness({
      eye: 'od',
      rx: { sphere: -2, cylinder: -1.5, axis: 30 },
      index: 1.6,
      frame: round50,
      centration: centered,
    })
    const plus = estimateEyeThickness({
      eye: 'od',
      rx: { sphere: -3.5, cylinder: 1.5, axis: 120 },
      index: 1.6,
      frame: round50,
      centration: centered,
    })
    expect(plus.maxEdge.thickness).toBeCloseTo(minus.maxEdge.thickness, 1)
    expect(plus.centerThickness).toBeCloseTo(minus.centerThickness, 1)
  })

  it('un nylor demande plus de matière au bord : le centre d’un positif monte', () => {
    const cercle = eye(3)
    const nylor = eye(3, 1.5, { frame: { ...round50, mount: 'nylor' } })
    expect(nylor.minEdge).toBeCloseTo(2, 1)
    expect(nylor.centerThickness).toBeCloseTo(cercle.centerThickness + 1, 1)
  })

  it('diamètre minimal : rond de 50 centré → 52 mm ; décentré → plus', () => {
    expect(eye(-2).minimumBlankSize).toBe(52)
    const dec = estimateEyeThickness({
      eye: 'od',
      rx: { sphere: -2 },
      index: 1.5,
      frame: round50,
      centration: { monoPd: 30, height: 25 },
    })
    expect(dec.minimumBlankSize).toBe(60)
  })

  it('poids réaliste : plan 2 mm, rond de 50, 1,5 → environ 5 g', () => {
    // π × 25² × 2 mm = 3 927 mm³ × 1,32 = 5,2 g
    expect(eye(0).weightGrams).toBeGreaterThan(4.9)
    expect(eye(0).weightGrams).toBeLessThan(5.5)
  })

  it('OD et OG symétriques à correction égale', () => {
    const frame: FrameGeometry = { hbox: 52, vbox: 38, dbl: 18, mount: 'cercle' }
    const pair = estimatePairThickness({
      rx: { od: { sphere: -3, cylinder: -1, axis: 20 }, og: { sphere: -3, cylinder: -1, axis: 160 } },
      index: 1.6,
      frame,
      centration: { od: { monoPd: 31, height: 20 }, og: { monoPd: 31, height: 20 } },
    })
    expect(pair.od!.maxEdge.thickness).toBeCloseTo(pair.og!.maxEdge.thickness, 1)
    expect(pair.od!.temporalEdge).toBeCloseTo(pair.og!.temporalEdge, 1)
    expect(pair.weightGrams).toBeCloseTo(pair.od!.weightGrams + pair.og!.weightGrams, 1)
  })

  it('les deux yeux sont calculés chacun avec sa correction', () => {
    const pair = estimatePairThickness({
      rx: { od: { sphere: -1 }, og: { sphere: -6 } },
      index: 1.5,
      frame: round50,
      centration: { od: centered, og: centered },
    })
    expect(pair.og!.maxEdge.thickness).toBeGreaterThan(pair.od!.maxEdge.thickness + 3)
    expect(pair.thicker!.eye).toBe('og')
  })

  it('contour OMA d’un seul œil : sert en miroir à l’autre', () => {
    const trace: Array<[number, number]> = []
    for (let i = 0; i < 90; i++) {
      const t = (2 * Math.PI * i) / 90
      // Calibre plus large côté temporal de l'OD (x négatif vu de face).
      trace.push([Math.cos(t) * (Math.cos(t) < 0 ? 28 : 24) + 1, Math.sin(t) * 18])
    }
    const frame: FrameGeometry = { hbox: 52, vbox: 36, dbl: 18, contour: { od: trace }, mount: 'cercle' }
    const c = { monoPd: 35, height: 18 }
    const od = estimateEyeThickness({ eye: 'od', rx: { sphere: -4 }, index: 1.5, frame, centration: c })
    const og = estimateEyeThickness({ eye: 'og', rx: { sphere: -4 }, index: 1.5, frame, centration: c })
    expect(og.maxEdge.thickness).toBeCloseTo(od.maxEdge.thickness, 1)
    expect(og.temporalEdge).toBeCloseTo(od.temporalEdge, 1)
  })

  it('centre optique : décentrement nasal, vu de face, selon l’œil', () => {
    const f: FrameGeometry = { hbox: 52, vbox: 40, dbl: 18, mount: 'cercle' }
    const od = opticalCenter('od', f, { monoPd: 32, height: 22 })
    const og = opticalCenter('og', f, { monoPd: 32, height: 22 })
    expect(od.decentration).toBe(3)
    expect(od.x).toBe(3)
    expect(og.x).toBe(-3)
    expect(od.y).toBe(2)
  })

  it('la coupe va du nasal au temporal', () => {
    const r = estimateEyeThickness({
      eye: 'og',
      rx: { sphere: -4 },
      index: 1.5,
      frame: round50,
      centration: { monoPd: 30, height: 25 },
    })
    const first = r.section[0]
    const last = r.section[r.section.length - 1]
    expect(first.x).toBeLessThan(0)
    expect(last.x).toBeGreaterThan(0)
    // Temporal plus épais en myopie décentrée.
    expect(last.back - last.front).toBeGreaterThan(first.back - first.front)
  })
})

describe('hypothèses et disponibilité', () => {
  it('signale ce qui a été supposé', () => {
    const a = thicknessAssumptions(
      { hbox: 52, dbl: 18, mount: 'aucun' },
      { od: { monoPd: null, height: null }, og: { monoPd: 31, height: 20 } },
    )
    expect(a).toEqual([
      'demi-ecart-suppose',
      'hauteur-supposee',
      'forme-approchee',
      'cote-b-supposee',
      'montage-inconnu',
    ])
  })

  it('diamètre disponible selon la plage de puissance', () => {
    const zones = [
      { diameterMax: 70, sphereMin: -4, sphereMax: 4, cylinderMax: 2 },
      { diameterMax: 65, sphereMin: -8, sphereMax: 6, cylinderMax: 4 },
    ]
    expect(availableDiameter(zones, { sphere: -2 })).toBe(70)
    expect(availableDiameter(zones, { sphere: -6 })).toBe(65)
    expect(availableDiameter(zones, { sphere: -10 })).toBeNull()
  })
})
