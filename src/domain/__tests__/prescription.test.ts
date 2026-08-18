import { describe, expect, it } from 'vitest'
import {
  additionOf,
  anisometropia,
  displayEye,
  emptyPrescription,
  fmtEye,
  maxAbsPower,
  normalizeAxis,
  sphericalEquivalent,
  strongestMeridian,
  transpose,
  type EyeRx,
} from '../prescription'

const eye = (p: Partial<EyeRx>): EyeRx => ({
  sphere: null,
  cylinder: null,
  axis: null,
  addition: null,
  prism: null,
  prismBase: '',
  ...p,
})

describe('transposition cylindrique', () => {
  it('transpose le cas de reference -2.00 (-1.50) 20 en -3.50 (+1.50) 110', () => {
    const r = transpose(eye({ sphere: -2, cylinder: -1.5, axis: 20 }))
    expect(r.sphere).toBe(-3.5)
    expect(r.cylinder).toBe(1.5)
    expect(r.axis).toBe(110)
  })

  it('est involutive', () => {
    const start = eye({ sphere: -3.5, cylinder: 1.5, axis: 110 })
    const back = transpose(start)
    expect(back.sphere).toBe(-2)
    expect(back.cylinder).toBe(-1.5)
    expect(back.axis).toBe(20)
    expect(transpose(back)).toEqual(start)
  })

  it('normalise l axe dans ]0,180]', () => {
    expect(normalizeAxis(190)).toBe(10)
    expect(normalizeAxis(180)).toBe(180)
    expect(normalizeAxis(0)).toBe(180)
    expect(normalizeAxis(-10)).toBe(170)
    expect(transpose(eye({ sphere: 1, cylinder: -1, axis: 170 })).axis).toBe(80)
  })

  it('ne touche pas un oeil sans cylindre', () => {
    const e = eye({ sphere: -2, cylinder: 0, axis: 90 })
    expect(transpose(e)).toEqual(e)
  })
})

describe('affichage selon le reglage magasin', () => {
  const negatif = eye({ sphere: -2, cylinder: -1.5, axis: 20 })
  const positif = eye({ sphere: -3.5, cylinder: 1.5, axis: 110 })

  it('convertit vers le cylindre positif', () => {
    expect(displayEye(negatif, 'positif')).toEqual(positif)
  })
  it('convertit vers le cylindre negatif', () => {
    expect(displayEye(positif, 'negatif')).toEqual(negatif)
  })
  it('conserve la prescription telle quelle', () => {
    expect(displayEye(negatif, 'tel_que_prescrit')).toEqual(negatif)
    expect(displayEye(positif, 'tel_que_prescrit')).toEqual(positif)
  })
  it('ne retranspose pas ce qui est deja au bon signe', () => {
    expect(displayEye(positif, 'positif')).toEqual(positif)
  })
})

describe('lectures optiques', () => {
  it('calcule l equivalent spherique', () => {
    expect(sphericalEquivalent(eye({ sphere: -2, cylinder: -1.5 }))).toBe(-2.75)
  })
  it('retient le meridien le plus fort', () => {
    expect(strongestMeridian(eye({ sphere: -2, cylinder: -1.5 }))).toBe(-3.5)
    expect(strongestMeridian(eye({ sphere: -2, cylinder: 1 }))).toBe(-2)
  })
  it('retient la puissance maximale du dossier', () => {
    const rx = emptyPrescription()
    rx.od = eye({ sphere: -1 })
    rx.og = eye({ sphere: -6, cylinder: -1 })
    expect(maxAbsPower(rx)).toBe(-7)
  })
  it('mesure l anisometropie', () => {
    const rx = emptyPrescription()
    rx.od = eye({ sphere: -1 })
    rx.og = eye({ sphere: -4 })
    expect(anisometropia(rx)).toBe(3)
  })
  it('retient l addition la plus forte', () => {
    const rx = emptyPrescription()
    rx.od = eye({ addition: 2 })
    rx.og = eye({ addition: 2.5 })
    expect(additionOf(rx)).toBe(2.5)
  })
  it('formate un oeil de facon lisible', () => {
    expect(fmtEye(eye({ sphere: -2, cylinder: -1.5, axis: 20 }))).toBe('-2.00 (-1.50) 20°')
    expect(fmtEye(eye({ sphere: 1.25, addition: 2 }))).toBe('+1.25 Add +2.00')
    expect(fmtEye(eye({}))).toBe('non renseigné')
  })
})
