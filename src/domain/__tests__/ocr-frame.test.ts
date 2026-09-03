import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { parseFrameCatalog } from '../edi/frames'
import { matchFrames, readFrameText } from '../ocr/frame'
import type { FrameRecord } from '../frames'

const SAMPLE = resolve(__dirname, '../../../samples/SAFILO_CM_EXTRAIT.CM.txt')
let frames: FrameRecord[]
let brands: string[]

beforeAll(() => {
  const parsed = parseFrameCatalog(readFileSync(SAMPLE, 'utf8'))
  frames = parsed.frames
  brands = parsed.brands
})

describe('lecture des cotes gravées', () => {
  it('lit la gravure au carré', () => {
    const r = readFrameText('CARRERA 1234/S 807 52▫18 145')
    expect(r.sizeA).toBe(52)
    expect(r.bridge).toBe(18)
    expect(r.temple).toBe(145)
  })

  it('lit la gravure aux tirets', () => {
    const r = readFrameText('PLD 2085/S 003 55-17-145')
    expect(r.sizeA).toBe(55)
    expect(r.bridge).toBe(17)
    expect(r.temple).toBe(145)
  })

  it('lit la gravure aux espaces', () => {
    const r = readFrameText('MOD 5021 54 16 140')
    expect(r.sizeA).toBe(54)
    expect(r.bridge).toBe(16)
    expect(r.temple).toBe(140)
  })

  it('accepte calibre et pont sans longueur de branche', () => {
    const r = readFrameText('HB 1043 53□17')
    expect(r.sizeA).toBe(53)
    expect(r.bridge).toBe(17)
    expect(r.temple).toBeUndefined()
  })

  it('rétablit le carré gravé lu comme un zéro', () => {
    // « 52▫18 145 » ressort presque toujours en « 52018 145 ».
    const r = readFrameText('CARRERA 1234/S 807 52018 145')
    expect(r.sizeA).toBe(52)
    expect(r.bridge).toBe(18)
    expect(r.temple).toBe(145)
  })

  it('ne rétablit pas un séparateur là où les cotes seraient absurdes', () => {
    // 12 n'est pas un calibre, 99 n'est pas un pont : on ne touche à rien.
    const r = readFrameText('LOT 12099 145')
    expect(r.sizeA).toBeUndefined()
    expect(r.bridge).toBeUndefined()
  })

  it('rejette des cotes invraisemblables', () => {
    const r = readFrameText('LOT 12 99 999')
    expect(r.sizeA).toBeUndefined()
    expect(r.bridge).toBeUndefined()
  })

  it('lit un code-barres', () => {
    expect(readFrameText('EAN 0197737388669').gtin).toBe('0197737388669')
  })

  it('ignore les mentions légales', () => {
    const r = readFrameText('MADE IN ITALY CE 52▫18 145')
    expect(r.modelTokens).not.toContain('ITALY')
    expect(r.modelTokens).not.toContain('MADE')
  })
})

describe('reconnaissance de la marque', () => {
  it('retrouve une marque du catalogue', () => {
    expect(readFrameText('CARRERA 1234 52▫18 145', brands).brand).toBe('CARRERA')
    expect(readFrameText('polaroid pld 2085 55-17-145', brands).brand).toBe('POLAROID')
  })

  it('retrouve une marque en deux mots', () => {
    expect(readFrameText('TOMMY HILFIGER TH 1234 54▫17 145', brands).brand).toBe('TOMMY HILFIGER')
  })

  it('ne force pas une marque absente', () => {
    expect(readFrameText('ACME 1234 52▫18 145', brands).brand).toBeUndefined()
  })
})

describe('rapprochement avec le catalogue', () => {
  it('identifie une référence à partir de son code-barres', () => {
    const target = frames.find((f) => f.gtin)!
    const matches = matchFrames(readFrameText(`EAN ${target.gtin}`), frames)
    expect(matches[0].frame.id).toBe(target.id)
    expect(matches[0].score).toBe(100)
    expect(matches[0].reasons[0]).toContain('Code-barres')
  })

  it('identifie une référence à partir de la gravure complète', () => {
    const target = frames.find((f) => f.a && f.dbl && f.colorCode && /\d/.test(f.model))!
    const gravure = `${target.brand} ${target.model} ${target.colorCode} ${target.a}▫${target.dbl} ${target.templeLength}`
    const matches = matchFrames(readFrameText(gravure, brands), frames)
    expect(matches.length).toBeGreaterThan(0)
    expect(matches[0].score).toBeGreaterThanOrEqual(70)
    expect(matches[0].frame.model).toBe(target.model)
  })

  it('explique ce qui a concordé', () => {
    const target = frames.find((f) => f.a && f.dbl && /\d/.test(f.model))!
    const matches = matchFrames(
      readFrameText(`${target.brand} ${target.model} ${target.a}▫${target.dbl}`, brands),
      frames,
    )
    expect(matches[0].reasons).toContain('Marque')
    expect(matches[0].reasons.join(' ')).toContain('Modèle')
  })

  it('ne confond pas le code coloris avec la référence modèle', () => {
    // « ADAM C08 » : C08 est un coloris. Le prendre pour un modèle ferait
    // remonter toutes les montures partageant ce coloris avant la bonne.
    const reading = readFrameText('ANDY BROOK ADAM C08 47-23 145', ['Andy Brook'])
    expect(reading.colorCode).toBe('C08')
    expect(reading.modelTokens).toContain('ADAM')
    expect(reading.modelTokens).not.toContain('C08')
  })

  it('classe en tête le bon coloris quand le code porte une lettre de finition', () => {
    const andy = resolve(__dirname, '../../../samples/ANDYBROOK_CM_EXTRAIT.CM.txt')
    const catalogue = parseFrameCatalog(readFileSync(andy, 'utf8'), { fileName: 'andy.CM' }).frames
    const reading = readFrameText('ADRIAN C39B 49▫22 145', ['Andy Brook'])
    expect(reading.colorCode).toBe('C39B')
    expect(reading.modelTokens).not.toContain('C39B')
    const [best] = matchFrames(reading, catalogue)
    expect(best.frame.model).toBe('ADRIAN')
    expect(best.frame.colorCode).toBe('C39B')
  })

  it('lit un code-barres à quatorze chiffres', () => {
    // Les GTIN-14 portent un zéro de tête que l'EAN-13 n'a pas.
    expect(readFrameText('03760311802904').gtin).toBe('03760311802904')
  })

  it('ne propose rien sur les seules cotes', () => {
    // Des cotes sans marque ni modèle correspondraient à des centaines de montures.
    expect(matchFrames(readFrameText('52▫18 145'), frames)).toHaveLength(0)
  })

  it('ne propose rien sur un texte illisible', () => {
    expect(matchFrames(readFrameText('░▒▓ ??? ▓▒░', brands), frames)).toHaveLength(0)
  })
})

describe('catalogue AFM : modèle et coloris de même allure', () => {
  const AFM = resolve(__dirname, '../../../samples/AFM_STD_FR.CM.txt')
  let afm: FrameRecord[]

  beforeAll(() => {
    afm = parseFrameCatalog(readFileSync(AFM, 'latin1'), { fileName: 'AFM_STD_FR.CM.txt' }).frames
  })

  it('lit la côte B, que ce fournisseur renseigne', () => {
    // Safilo et Andy Brook ne la déclarent pas ; AFM si, en champ 40.
    expect(afm.filter((f) => f.b != null).length).toBeGreaterThan(2000)
    const p50 = afm.find((f) => f.model === 'P.50' && f.a === 45)
    expect(p50?.b).toBe(38)
  })

  it('récupère les cotes quand le carré gravé est lu « 1 »', () => {
    // Le moteur rend « 46□22 » aussi bien « 46022 » que « 46122 ».
    for (const lu of ['MARYLL P.53 M.100 46122 145', 'MARYLL P.53 M.100 46022 145']) {
      const r = readFrameText(lu, ['MARYLL'])
      expect(r.sizeA).toBe(46)
      expect(r.bridge).toBe(22)
      expect(r.temple).toBe(145)
    }
  })

  it('classe en tête la bonne taille et le bon coloris', () => {
    // « P.53 » est un modèle, « M.100 » un coloris, et rien dans leur forme ne
    // les distingue : c'est le catalogue qui tranche.
    const reading = readFrameText('MARYLL P.53 M.100 46122 145', ['MARYLL'])
    const [best] = matchFrames(reading, afm)
    expect(best.frame.model).toBe('P.53')
    expect(best.frame.colorCode).toBe('M.100')
    expect(best.frame.a).toBe(46)
    expect(best.reasons).toContain('Coloris')
    expect(best.reasons).toContain('Calibre')
  })
})
