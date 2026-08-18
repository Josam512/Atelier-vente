import { describe, expect, it } from 'vitest'
import { emptyPrescription } from '../prescription'
import {
  mergeReading,
  normalizeOcrText,
  parseEyeLine,
  readPrescription,
} from '../ocr/prescription'

describe('analyse d’une ligne de correction', () => {
  it('lit la forme la plus courante', () => {
    const r = parseEyeLine('OD -2.00 (-1.50) 20° Add 2.25')!
    expect(r.values.sphere).toBe(-2)
    expect(r.values.cylinder).toBe(-1.5)
    expect(r.values.axis).toBe(20)
    expect(r.values.addition).toBe(2.25)
    expect(r.confidence).toBe('haute')
  })

  it('accepte la virgule décimale française', () => {
    const r = parseEyeLine('OG +1,25 (-0,75) 175°')!
    expect(r.values.sphere).toBe(1.25)
    expect(r.values.cylinder).toBe(-0.75)
    expect(r.values.axis).toBe(175)
  })

  it('accepte le cylindre sans parenthèses', () => {
    const r = parseEyeLine('OD -3.50 -1.00 90°')!
    expect(r.values.sphere).toBe(-3.5)
    expect(r.values.cylinder).toBe(-1)
    expect(r.values.axis).toBe(90)
  })

  it('lit une sphère seule', () => {
    const r = parseEyeLine('OD -2.75')!
    expect(r.values.sphere).toBe(-2.75)
    expect(r.values.cylinder).toBeNull()
    expect(r.confidence).toBe('faible')
  })

  it('répare les confusions classiques de l’OCR', () => {
    // O lu à la place de 0, l à la place de 1, S à la place de 5.
    const r = parseEyeLine('OD -2.OO (-1.5O) 2O°')!
    expect(r.values.sphere).toBe(-2)
    expect(r.values.cylinder).toBe(-1.5)
    expect(r.values.axis).toBe(20)
    const s = parseEyeLine('OG -l.75 (-O.50) l70°')!
    expect(s.values.sphere).toBe(-1.75)
    expect(s.values.axis).toBe(170)
  })

  it('accepte les tirets typographiques', () => {
    expect(parseEyeLine('OD −2.00 (−1.50) 20°')!.values.sphere).toBe(-2)
  })

  it('lit l’axe annoncé par son étiquette', () => {
    const r = parseEyeLine('OD -2.00 cyl -1.50 axe 20')!
    expect(r.values.axis).toBe(20)
    expect(r.values.cylinder).toBe(-1.5)
  })

  it('normalise un axe hors bornes', () => {
    expect(parseEyeLine('OD -1.00 (-0.50) 180°')!.values.axis).toBe(180)
    expect(parseEyeLine('OD -1.00 (-0.50) 0°')!.values.axis).toBe(180)
  })

  it('ignore une addition invraisemblable', () => {
    expect(parseEyeLine('OD -2.00 Add 12.00')!.values.addition).toBeNull()
  })

  it('refuse une ligne sans puissance lisible', () => {
    expect(parseEyeLine('Monsieur Dupont, né le 12/03/1970')).toBeNull()
    expect(parseEyeLine('Ordonnance du 4 mars')).toBeNull()
  })
})

describe('lecture d’une ordonnance complète', () => {
  const ordonnance = `
    Docteur Marie Lefevre
    Ophtalmologiste — 12 rue des Lilas

    Monsieur Camille Berger, né le 03/07/1972

    OD  -2.00  (-1.50)  20°   Add +2.25
    OG  -1.75  (-0.75)  165°  Add +2.25

    Port permanent
  `

  it('sépare les deux yeux', () => {
    const r = readPrescription(ordonnance)
    expect(r.od!.values.sphere).toBe(-2)
    expect(r.og!.values.sphere).toBe(-1.75)
    expect(r.od!.values.axis).toBe(20)
    expect(r.og!.values.axis).toBe(165)
    expect(r.missing).toHaveLength(0)
  })

  it('conserve la ligne d’origine pour vérification', () => {
    const r = readPrescription(ordonnance)
    expect(r.od!.sourceLine).toContain('OD')
    expect(r.rawText.length).toBeGreaterThan(20)
  })

  it('ignore les lignes administratives', () => {
    const r = readPrescription(ordonnance)
    expect(r.od!.values.sphere).not.toBe(3)
    expect(r.od!.values.sphere).not.toBe(12)
  })

  it('reconnaît « œil droit » et « œil gauche » en toutes lettres', () => {
    const r = readPrescription('Œil droit -1.00 (-0.50) 90°\nŒil gauche -1.25 (-0.25) 85°')
    expect(r.od!.values.sphere).toBe(-1)
    expect(r.og!.values.sphere).toBe(-1.25)
  })

  it('applique une addition annoncée séparément', () => {
    const r = readPrescription('OD -2.00 (-1.00) 10°\nOG -2.25 (-1.00) 170°\nAddition +2.00')
    expect(r.sharedAddition).toBe(2)
    const merged = mergeReading(emptyPrescription(), r)
    expect(merged.od.addition).toBe(2)
    expect(merged.og.addition).toBe(2)
  })

  it('signale l’œil manquant plutôt que d’inventer', () => {
    const r = readPrescription('OD -2.00 (-1.50) 20°')
    expect(r.od).toBeDefined()
    expect(r.og).toBeUndefined()
    expect(r.missing.join(' ')).toContain('gauche')
  })

  it('tolère « OD » et « OG » lus comme « 0D » et « 0G »', () => {
    // La confusion O / zéro est la plus fréquente sur les ordonnances scannées.
    const r = readPrescription('0D -2.00 (-1.50) 20°\n0G -1.75 (-0.75) 165°')
    expect(r.od!.values.sphere).toBe(-2)
    expect(r.og!.values.sphere).toBe(-1.75)
    expect(r.og!.values.axis).toBe(165)
  })

  it('ne renvoie rien d’exploitable sur un texte hors sujet', () => {
    const r = readPrescription('Facture n°2024-118\nTotal 249,90 EUR\nMerci de votre visite')
    expect(r.od).toBeUndefined()
    expect(r.og).toBeUndefined()
  })
})

describe('report dans le dossier', () => {
  it('ne remplace pas une valeur déjà saisie', () => {
    const current = emptyPrescription()
    current.od.sphere = -5
    const reading = readPrescription('OD -2.00 (-1.50) 20°')
    const merged = mergeReading(current, reading)
    expect(merged.od.sphere).toBe(-5)
    expect(merged.od.cylinder).toBe(-1.5)
  })

  it('remplace quand l’opticien le demande explicitement', () => {
    const current = emptyPrescription()
    current.od.sphere = -5
    const reading = readPrescription('OD -2.00 (-1.50) 20°')
    const merged = mergeReading(current, reading, { overwrite: true })
    expect(merged.od.sphere).toBe(-2)
  })

  it('laisse intact un œil non lu', () => {
    const current = emptyPrescription()
    current.og.sphere = -1
    const merged = mergeReading(current, readPrescription('OD -2.00'))
    expect(merged.og.sphere).toBe(-1)
  })
})

describe('normalisation du texte reconnu', () => {
  it('compacte les espaces et retire les lignes vides', () => {
    expect(normalizeOcrText('  OD   -2.00 \n\n\n  OG  -1.00  ')).toBe('OD -2.00\nOG -1.00')
  })
})
