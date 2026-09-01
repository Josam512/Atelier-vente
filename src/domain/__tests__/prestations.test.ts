import { describe, expect, it } from 'vitest'
import { emptyPrescription } from '../prescription'
import { deducePrestations, isClientFacing, type PrestationContext } from '../prestations'
import type { Supplement } from '../types'

const ctx = (over: Partial<PrestationContext> = {}): PrestationContext => ({
  prescription: emptyPrescription(),
  mount: 'aucun',
  hasShape: false,
  ...over,
})

const supplement = (kind: Supplement['kind']): Supplement => ({
  id: 'x',
  labId: 'l',
  code: 'c',
  label: 'l',
  kind,
  photochromic: false,
  blueFilter: false,
  polarized: false,
  mirror: false,
  gradient: false,
  source: 'edi',
  active: true,
})

describe('déduction depuis la correction', () => {
  it('n’ajoute rien sans correction ni montage', () => {
    expect(deducePrestations(ctx())).toHaveLength(0)
  })

  it('facture le cylindre au-delà de 4', () => {
    const rx = emptyPrescription()
    rx.od.cylinder = -4.5
    const found = deducePrestations(ctx({ prescription: rx }))
    expect(found).toHaveLength(1)
    expect(found[0].label).toContain('supérieur à 4')
    expect(found[0].reason).toContain('4.5')
  })

  it('passe au palier supérieur au-delà de 6', () => {
    const rx = emptyPrescription()
    rx.og.cylinder = 6.5
    expect(deducePrestations(ctx({ prescription: rx }))[0].label).toContain('supérieur à 6')
  })

  it('ne facture rien pour un cylindre courant', () => {
    const rx = emptyPrescription()
    rx.od.cylinder = -2
    expect(deducePrestations(ctx({ prescription: rx }))).toHaveLength(0)
  })

  it('facture le prisme quand il est prescrit', () => {
    const rx = emptyPrescription()
    rx.od.prism = 2
    const found = deducePrestations(ctx({ prescription: rx }))
    expect(found[0].label).toBe('Prisme')
    const fort = emptyPrescription()
    fort.od.prism = 5
    expect(deducePrestations(ctx({ prescription: fort }))[0].label).toContain('supérieur à 4')
  })

  it('retient le prisme le plus fort des deux yeux', () => {
    const rx = emptyPrescription()
    rx.od.prism = 1
    rx.og.prism = 3
    expect(deducePrestations(ctx({ prescription: rx }))[0].reason).toContain('3')
  })
})

describe('déduction depuis le montage', () => {
  it('facture le détourage selon le type de monture', () => {
    expect(deducePrestations(ctx({ mount: 'cercle' }))[0].label).toContain('cerclé')
    expect(deducePrestations(ctx({ mount: 'nylor' }))[0].label).toContain('nylor')
    expect(deducePrestations(ctx({ mount: 'perce' }))[0].label).toContain('percé')
  })

  it('signale si la forme du calibre manque', () => {
    expect(deducePrestations(ctx({ mount: 'cercle' }))[0].reason).toContain('à fournir')
    expect(deducePrestations(ctx({ mount: 'cercle', hasShape: true }))[0].reason).toContain('disponible')
  })

  it('cumule correction et montage', () => {
    const rx = emptyPrescription()
    rx.od.cylinder = -5
    rx.od.prism = 2
    expect(deducePrestations(ctx({ prescription: rx, mount: 'perce' }))).toHaveLength(3)
  })
})

describe('ce que le client peut voir', () => {
  it('accepte traitements et teintes', () => {
    expect(isClientFacing(supplement('traitement'))).toBe(true)
    expect(isClientFacing(supplement('teinte'))).toBe(true)
  })

  it('écarte les prestations techniques', () => {
    // Détourage, prisme, appairage : des lignes de commande, pas des options.
    expect(isClientFacing(supplement('prestation'))).toBe(false)
    expect(isClientFacing(supplement('autre'))).toBe(false)
  })
})
