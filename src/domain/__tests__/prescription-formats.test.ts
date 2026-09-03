/**
 * Formats d'ordonnance rencontrés en magasin.
 *
 * Les premiers essais ne portaient que sur « OD … / OG … », la forme abrégée.
 * Une ordonnance de laboratoire écrit pourtant « Oeil droit : +3.00 (-0.75)
 * 170° », sans ligature, et elle passait entièrement inaperçue : la classe
 * [œoe] ne couvre qu'un caractère. Ce fichier fixe les formes réelles, y
 * compris celles qui n'ont ni symbole degré ni étiquette d'axe.
 */

import { describe, expect, it } from 'vitest'
import { readPrescription } from '../ocr/prescription'
import {
  CYLINDER_ANY_VALUES,
  CYLINDER_NEG_VALUES,
  CYLINDER_POS_VALUES,
  transpose,
} from '../prescription'

const lire = (texte: string) => {
  const r = readPrescription(texte)
  return {
    od: r.od?.values ?? null,
    og: r.og?.values ?? null,
    confiance: r.od?.confidence ?? null,
  }
}

describe('désignation de l’œil', () => {
  const attendu = { sphere: 3, cylinder: -0.75, axis: 170 }

  it('lit « Oeil droit », écrit sans ligature', () => {
    const r = lire('Oeil droit : +3.00 (-0.75) 170°\nOeil gauche : +4.25 (-0.50) 10°')
    expect(r.od).toMatchObject(attendu)
    expect(r.og).toMatchObject({ sphere: 4.25, cylinder: -0.5, axis: 10 })
  })

  it('lit « Œil droit », avec la ligature', () => {
    expect(lire('Œil droit : +3.00 (-0.75) 170°').od).toMatchObject(attendu)
  })

  it('lit « OEIL DROIT » en capitales', () => {
    expect(lire('OEIL DROIT : +3.00 (-0.75) 170°').od).toMatchObject(attendu)
  })

  it('lit « Oeil D », abrégé', () => {
    expect(lire('Oeil D : +3.00 (-0.75) 170°').od).toMatchObject(attendu)
  })

  it('lit « OD » et « 0D », la confusion O/zéro comprise', () => {
    expect(lire('OD +3.00 (-0.75) 170°').od).toMatchObject(attendu)
    expect(lire('0D +3.00 (-0.75) 170°').od).toMatchObject(attendu)
  })

  it('lit « Right eye »', () => {
    expect(lire('Right eye: +3.00 (-0.75) 170').od).toMatchObject(attendu)
  })
})

describe('axe sans symbole degré', () => {
  it('lit l’axe en colonnes : « OD +3.00 -0.75 170 »', () => {
    expect(lire('OD +3.00 -0.75 170').od).toMatchObject({ sphere: 3, cylinder: -0.75, axis: 170 })
  })

  it('lit l’axe noté « x 170 »', () => {
    expect(lire('OD +3.00 -0.75 x 170').od).toMatchObject({ axis: 170 })
  })

  it('n’invente pas d’axe sans cylindre', () => {
    // « 3 ans » ne doit pas devenir un axe de 3°.
    expect(lire('Oeil droit : -1.00 — ordonnance valable 3 ans').od).toMatchObject({
      sphere: -1,
      cylinder: null,
      axis: null,
    })
  })
})

describe('pièges du texte autour de la correction', () => {
  it('ne prend pas « vision de près » pour une addition', () => {
    const r = lire(
      'Oeil droit : +3.00 (-0.75) 170°\nType : Simple Foyer vision de près Organique',
    )
    expect(r.od).toMatchObject({ sphere: 3, addition: null })
  })

  it('ne fabrique pas d’œil à partir de « né le 03/07/1972 »', () => {
    const r = readPrescription('M. Dupont, né le 03/07/1972\nOeil droit : -2.00 (-1.50) 20°')
    expect(r.og).toBeUndefined()
    expect(r.od?.values).toMatchObject({ sphere: -2, cylinder: -1.5, axis: 20 })
  })

  it('ignore adresse et téléphone', () => {
    const r = lire('12 rue des Lilas, 75011 Paris — tel 06 12 34 56 78\nOeil droit : -2.00 (-1.50) 20°')
    expect(r.od).toMatchObject({ sphere: -2, cylinder: -1.5, axis: 20 })
  })

  it('lit l’addition d’un progressif noté VL / VP', () => {
    expect(lire('OD  VL -1.00 (-0.50) 90°   VP Add 2.00').od).toMatchObject({
      sphere: -1,
      cylinder: -0.5,
      axis: 90,
      addition: 2,
    })
  })

  it('accepte une sphère seule, en l’annonçant peu sûre', () => {
    const r = lire('Oeil droit : -1.00\nOeil gauche : -1.25')
    expect(r.od).toMatchObject({ sphere: -1, cylinder: null })
    expect(r.confiance).toBe('faible')
  })
})

describe('choix de cylindre offerts à la saisie', () => {
  it('couvre les deux signes en mode « tel que prescrit »', () => {
    // Une ordonnance française s'écrit le plus souvent en cylindre négatif.
    // N'offrir que le positif rendait la saisie impossible et vidait
    // silencieusement le champ quand la lecture y reportait une valeur.
    expect(CYLINDER_ANY_VALUES).toContain(-0.75)
    expect(CYLINDER_ANY_VALUES).toContain(0.75)
    expect(Math.min(...CYLINDER_ANY_VALUES)).toBe(-10)
    expect(Math.max(...CYLINDER_ANY_VALUES)).toBe(10)
  })

  it('reste d’un seul signe dans les modes qui transposent', () => {
    expect(CYLINDER_POS_VALUES.every((v) => v >= 0)).toBe(true)
    expect(CYLINDER_NEG_VALUES.every((v) => v <= 0)).toBe(true)
  })

  it('propose chaque valeur qu’une transposition peut produire', () => {
    // +3.00 (-0.75) 170° transposé donne +2.25 (+0.75) 80° : la valeur doit
    // exister dans la liste, sinon le champ s'affiche vide.
    const converti = transpose({
      sphere: 3,
      cylinder: -0.75,
      axis: 170,
      addition: null,
      prism: null,
      prismBase: '',
    })
    expect(CYLINDER_POS_VALUES).toContain(converti.cylinder)
    expect(converti).toMatchObject({ sphere: 2.25, cylinder: 0.75, axis: 80 })
  })
})

describe('photo de comptoir : ce que le moteur rend vraiment', () => {
  // Texte réellement produit par la reconnaissance sur une ordonnance
  // photographiée de biais, sous un reflet. La ligature Œ y sort « (E » sur
  // une ligne et « ( » sur l'autre, la lettre E ayant disparu.
  const LU = `HEDWIGE DE LAUNAY
paris. 1€ vendredi 12 juin 2026
(il droit : (160° 0.25) -5.25
(Eil gauche : (65° -0.25) -5.25
Renouvellement, verres rayés.`

  it('lit les deux yeux malgré la ligature abîmée', () => {
    const r = readPrescription(LU)
    expect(r.od?.values).toMatchObject({ sphere: -5.25, axis: 160 })
    expect(r.og?.values).toMatchObject({ sphere: -5.25, cylinder: -0.25, axis: 65 })
  })

  it('lit le cylindre écrit dans la parenthèse de l’axe', () => {
    // « (65° -0.25) » : l'axe et le cylindre partagent la parenthèse.
    expect(readPrescription('Œil gauche : (65° -0.25) -5.25').og?.values).toMatchObject({
      cylinder: -0.25,
      axis: 65,
    })
  })

  it('n’annonce pas « confiance haute » sur un cylindre dont le signe est perdu', () => {
    const r = readPrescription(LU)
    expect(r.od?.confidence).toBe('moyenne')
    expect(r.og?.confidence).toBe('haute')
  })

  it('ne prend pas une tournure française pour une désignation d’œil', () => {
    for (const phrase of ["s'il droit devant", 'il gauche de la porte']) {
      const r = readPrescription(phrase)
      expect(r.od).toBeUndefined()
      expect(r.og).toBeUndefined()
    }
  })
})

describe('mises en page sans marqueur d’œil', () => {
  // Un marqueur est un confort, pas une garantie. Beaucoup d'ordonnances le
  // placent dans une colonne que la reconnaissance rend sur une autre ligne,
  // et certaines n'en portent aucun. L'ordre tranche alors : l'œil droit est
  // toujours écrit en premier.
  const deuxYeux = (r: ReturnType<typeof readPrescription>) => [r.od?.values, r.og?.values]

  it('lit un tableau nu, sans OD ni OG', () => {
    const r = readPrescription(`        SPH      CYL     AXE
     -2.00    -1.00    180
     -2.25    -0.75     15`)
    expect(deuxYeux(r)).toMatchObject([
      { sphere: -2, cylinder: -1, axis: 180 },
      { sphere: -2.25, cylinder: -0.75, axis: 15 },
    ])
  })

  it('lit quand le marqueur est sur une autre ligne que les valeurs', () => {
    const r = readPrescription(`OD\n-2.00 (-1.00) 180°\nOG\n-2.25 (-0.75) 15°`)
    expect(deuxYeux(r)).toMatchObject([
      { sphere: -2, cylinder: -1, axis: 180 },
      { sphere: -2.25, cylinder: -0.75, axis: 15 },
    ])
  })

  it('lit une correction noyée dans de la prose', () => {
    const r = readPrescription(`Madame Martin, 42 ans, contrôle annuel du 12/06/2026.
Correction proposée :
-2.00 (-1.00) 180
-2.25 (-0.75) 15
Revoir dans 2 ans.`)
    expect(deuxYeux(r)).toMatchObject([
      { sphere: -2, cylinder: -1, axis: 180 },
      { sphere: -2.25, cylinder: -0.75, axis: 15 },
    ])
  })

  it('annonce une confiance moindre quand seul l’ordre désigne l’œil', () => {
    const sansMarqueur = readPrescription(`-2.00 (-1.00) 180\n-2.25 (-0.75) 15`)
    const avecMarqueur = readPrescription(`OD -2.00 (-1.00) 180\nOG -2.25 (-0.75) 15`)
    expect(sansMarqueur.od?.confidence).toBe('moyenne')
    expect(avecMarqueur.od?.confidence).toBe('haute')
  })

  it('recolle un signe séparé de son nombre', () => {
    // Écriture espacée : « O.D.  -  2,00   ( - 1,00 )   180 ° ».
    const r = readPrescription('O.D.  -  2,00   ( - 1,00 )   180 °')
    expect(r.od?.values).toMatchObject({ sphere: -2, cylinder: -1, axis: 180 })
  })

  it('ne transforme pas le tiret d’une date en signe', () => {
    const r = readPrescription('Fait le 12 - 06 - 2026\nOD -2.00 (-1.00) 180')
    expect(r.od?.values).toMatchObject({ sphere: -2, cylinder: -1, axis: 180 })
    expect(r.og).toBeUndefined()
  })

  it('lit « R » et « L » en tête de colonne', () => {
    const r = readPrescription('R  -2.00  -1.00  180\nL  -2.25  -0.75   15')
    expect(deuxYeux(r)).toMatchObject([{ sphere: -2, axis: 180 }, { sphere: -2.25, axis: 15 }])
  })
})
