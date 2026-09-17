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
    // « C08 » reste candidat aux deux — modèle et coloris — mais c'est la
    // référence exacte qui doit l'emporter, pas la monture qui partage ce
    // coloris.
    expect(reading.colorTokens).toContain('C08')
  })

  it('classe en tête le bon coloris quand le code porte une lettre de finition', () => {
    const andy = resolve(__dirname, '../../../samples/ANDYBROOK_CM_EXTRAIT.CM.txt')
    const catalogue = parseFrameCatalog(readFileSync(andy, 'utf8'), { fileName: 'andy.CM' }).frames
    const reading = readFrameText('ADRIAN C39B 49▫22 145', ['Andy Brook'])
    expect(reading.colorCode).toBe('C39B')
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

describe('quelques éléments gravés suffisent à retrouver la ligne', () => {
  let afm2: FrameRecord[]
  beforeAll(() => {
    const src = resolve(__dirname, '../../../samples/AFM_STD_FR.CM.txt')
    afm2 = parseFrameCatalog(readFileSync(src, 'latin1'), { fileName: 'afm' }).frames
  })

  const lire = (gravure: string) =>
    matchFrames(readFrameText(gravure, ['MARYLL', 'MARMILLON LUNETIER']), afm2)

  it('retrouve le modèle sur « P8 4323 », sans point ni séparateur de cotes', () => {
    // Le cas décrit par l'opticien : un numéro court et deux cotes accolées.
    const [best] = lire('P8 4323')
    expect(best.frame.model).toBe('P.8')
    expect(best.frame.a).toBe(43)
    expect(best.frame.dbl).toBe(23)
  })

  it('reprend les données de la ligne trouvée : coloris, hauteur, branche, tarif', () => {
    const [best] = lire('P8 4323 M100')
    expect(best.frame.colorCode).toBe('M.100')
    expect(best.frame.color).toBe('noir')
    expect(best.frame.b).toBe(38)
    expect(best.frame.templeLength).toBe(145)
    expect(best.frame.priceHt).toBe(70)
    expect(best.score).toBe(100)
  })

  it('propose toutes les déclinaisons quand le coloris n’est pas lisible', () => {
    // Un même modèle se décline : douze coloris pour P.8, trente-six pour
    // DL.9. En montrer cinq reviendrait à cacher celui qu'a l'opticien.
    const p8 = lire('P8 4323')
    expect(p8.length).toBe(12)
    expect(new Set(p8.map((m) => m.frame.model))).toEqual(new Set(['P.8']))
    expect(new Set(p8.map((m) => m.frame.colorCode)).size).toBe(12)
    expect(lire('DL9 4224').length).toBeGreaterThan(20)
  })

  it('classe le bon coloris en tête dès qu’il est gravé', () => {
    const [best, second] = lire('P8 4323 M100')
    expect(best.frame.colorCode).toBe('M.100')
    expect(best.score).toBeGreaterThan(second.score)
  })

  it('accepte un modèle qui a l’allure d’un code coloris', () => {
    // « DL9 » a exactement la forme d'un code coloris, et c'est un modèle.
    const [best] = lire('DL9 4224')
    expect(best.frame.model).toBe('DL.9')
  })

  it('ne coupe pas en cotes un nombre qui n’en est pas', () => {
    // « 1234 » ne peut pas être 12-34 : ni calibre ni pont plausibles.
    const r = readFrameText('MODELE 1234', ['MARYLL'])
    expect(r.sizeA).toBeUndefined()
    expect(r.bridge).toBeUndefined()
    expect(r.modelTokens).toContain('1234')
  })

  it('ne retient pas le coloris d’un autre modèle à la place du bon', () => {
    // « M.100 » est un coloris, « JM.100 » un modèle : la référence exacte
    // « P.8 » doit passer devant l'inclusion.
    const [best] = lire('P.8 43-23 M.100')
    expect(best.frame.model).toBe('P.8')
  })
})

describe('confusions de glyphes sur une gravure', () => {
  let afm3: FrameRecord[]
  beforeAll(() => {
    const src = resolve(__dirname, '../../../samples/AFM_STD_FR.CM.txt')
    afm3 = parseFrameCatalog(readFileSync(src, 'latin1'), { fileName: 'afm' }).frames
  })
  const lire = (g: string) => matchFrames(readFrameText(g, ['MARYLL', 'MARMILLON LUNETIER']), afm3)

  it('retrouve P.8 même quand le 8 est lu « s » ou « B »', () => {
    // Relevé sur une photo de branche : le moteur rend « P8 » « ps ».
    for (const gravure of ['ps 4323', 'PB 4323']) {
      const [best] = lire(gravure)
      expect(best.frame.model).toBe('P.8')
      expect(best.frame.a).toBe(43)
    }
  })

  it('retrouve DL.9 quand le 9 est lu « G »', () => {
    expect(lire('DLG 4224')[0].frame.model).toBe('DL.9')
  })

  it('ne préfère pas une référence approchée à une référence exacte', () => {
    // « p5 » est un vrai modèle : il doit gagner sur le P.8 approché.
    expect(lire('p5 4323')[0].frame.model).toBe('P.5')
  })

  it('n’accepte pas une ressemblance de longueur différente', () => {
    expect(lire('PXYZ 4323').every((m) => m.frame.model !== 'P.8')).toBe(true)
  })
})
