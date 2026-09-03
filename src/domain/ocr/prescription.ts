/**
 * Lecture d'ordonnance : du texte reconnu vers une correction exploitable.
 *
 * L'OCR se trompe de façon prévisible sur les ordonnances : il confond O et 0,
 * l, I et 1, S et 5, il lit « ° » comme « o », et il perd parfois le signe.
 * Ce module encaisse ces confusions, puis ne propose que ce qu'il a
 * réellement trouvé — jamais une valeur par défaut.
 *
 * Rien n'est reporté sans validation : le résultat porte un niveau de
 * confiance et la ligne d'origine, pour que l'opticien vérifie d'un coup d'œil.
 */

import type { EyeRx, Prescription } from '../prescription'
import { emptyEye, normalizeAxis } from '../prescription'

export type ReadConfidence = 'haute' | 'moyenne' | 'faible'

export interface EyeReading {
  eye: 'od' | 'og'
  values: EyeRx
  confidence: ReadConfidence
  /** Ligne du document d'où proviennent ces valeurs. */
  sourceLine: string
}

export interface PrescriptionReading {
  od?: EyeReading
  og?: EyeReading
  /** Addition commune lue hors du tableau, ex « Add 2.00 » sur une seule ligne. */
  sharedAddition?: number
  /** Ce que la lecture n'a pas permis d'établir. */
  missing: string[]
  /** Texte brut reconnu, conservé pour vérification. */
  rawText: string
}

/** Corrige les confusions de caractères propres aux chiffres d'ordonnance. */
function repairDigits(input: string): string {
  return input
    .replace(/[Oo](?=[.,\d])/g, '0')
    .replace(/(?<=[\d])[Oo]/g, '0')
    .replace(/[lI|](?=[.,\d])/g, '1')
    .replace(/(?<=[\d])[lI|]/g, '1')
    .replace(/(?<=[\d])[Ss]/g, '5')
    .replace(/[–—−‒]/g, '-')
    .replace(/[·•]/g, '.')
    .replace(/,(?=\d)/g, '.')
    // Un signe séparé de son nombre — « - 2.00 », fréquent sur une ordonnance
    // manuscrite ou espacée — perdait son signe et rendait une puissance
    // positive. On ne recolle que devant un nombre à décimales, pour ne pas
    // transformer le tiret d'une date ou d'un intervalle en signe.
    .replace(/([+-])\s+(?=\d{1,2}\.\d)/g, '$1')
}

/** Normalise la casse et les séparateurs avant analyse. */
export function normalizeOcrText(input: string): string {
  return input
    .replace(/ /g, ' ')
    .split(/\r?\n/)
    .map((line) => line.replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/**
 * Repérage de l'œil.
 *
 * Les abréviations d'une seule lettre — R, L, RE, LE — sont des pièges en
 * français : « né le 03/07/1972 » contient « le », et une ordonnance mal
 * découpée y perdrait un œil gauche imaginaire. Elles ne sont donc admises
 * qu'en tête de ligne, là où une colonne de tableau commence réellement.
 */
// « OD » et « OG » se lisent très souvent « 0D » et « 0G » : la même confusion
// O/zéro que sur les chiffres, appliquée ici aux marqueurs d'œil.
//
// « Œil » s'imprime aussi bien avec la ligature qu'en deux lettres : la
// plupart des ordonnances de laboratoire écrivent « Oeil droit », et une
// classe de caractères [œoe] ne couvre qu'un caractère — elle laissait donc
// passer « Oeil » et lisait une ordonnance entière sans y trouver un seul œil.
/**
 * « Œil », tel que le moteur le rend réellement.
 *
 * La ligature est le caractère que la reconnaissance rate le plus souvent :
 * sur une même photo elle donne « (Eil » sur une ligne et « (il » sur la
 * suivante, la lettre E ayant purement disparu. On accepte donc n'importe
 * quel préfixe court avant « il », y compris aucun : « il droit » et
 * « il gauche » ne sont pas des tournures françaises, la confusion est sans
 * risque.
 */
const OEIL = '(?:[œæ(]?\\s?(?:oe|ce|[ceo])?)?il'
const EYE_RIGHT_STRONG = new RegExp(
  `(?:^|[^a-z0-9])(?:[o0]\\s?\\.?\\s?d\\.?|${OEIL}\\s*\\.?\\s+(?:droit|dr|d)\\b|right\\s+eye)(?![a-z])`,
  'i',
)
const EYE_LEFT_STRONG = new RegExp(
  `(?:^|[^a-z0-9])(?:[o0]\\s?\\.?\\s?g\\.?|${OEIL}\\s*\\.?\\s+(?:gauche|ga|g)\\b|left\\s+eye)(?![a-z])`,
  'i',
)
const EYE_RIGHT_WEAK = /^\s*(?:[-•*]\s*)?(?:r|re|d|dr(?:oit)?)\b/i
const EYE_LEFT_WEAK = /^\s*(?:[-•*]\s*)?(?:l|le|g|ga(?:uche)?)\b/i

/** Un œil est désigné soit par un marqueur sûr, soit en tête de ligne. */
function eyeOf(line: string): 'od' | 'og' | null {
  const normalized = line.normalize('NFC').replace(/Œ/g, 'œ')
  const right = EYE_RIGHT_STRONG.test(normalized)
  const left = EYE_LEFT_STRONG.test(normalized)
  if (right !== left) return right ? 'od' : 'og'
  if (right && left) return null
  const weakRight = EYE_RIGHT_WEAK.test(normalized)
  const weakLeft = EYE_LEFT_WEAK.test(normalized)
  if (weakRight !== weakLeft) return weakRight ? 'od' : 'og'
  return null
}

const ADDITION_LABEL = /\b(add(?:ition)?|adi?tion|vp|pr[eè]s)\b/i
const AXIS_LABEL = /\b(axe|axis|ax)\b/i

const round2 = (n: number) => Math.round(n * 100) / 100

/** Une puissance de verre plausible tient entre -30 et +30 dioptries. */
const isPower = (n: number) => n >= -30 && n <= 30
/** Un axe est un entier de 0 à 180. */
const isAxis = (n: number) => Number.isInteger(n) && n >= 0 && n <= 180
/** Une addition commerciale tient entre +0,50 et +4,00. */
const isAddition = (n: number) => n >= 0.5 && n <= 4

/**
 * Nombres exploitables comme puissances.
 *
 * Une puissance de verre s'écrit toujours signée ou avec des décimales :
 * « -2.00 », « +1,25 ». Un entier nu vient presque toujours d'une date, d'un
 * numéro de rue ou d'un code postal, et n'a rien à faire dans une correction.
 */
function powersIn(line: string): number[] {
  // Les dates sont retirées avant tout : elles fournissent trois entiers.
  const withoutDates = line.replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ')
  const repaired = repairDigits(withoutDates)
  const found = repaired.match(/[+-]\d{1,2}(?:[.,]\d{1,2})?|\d{1,2}[.,]\d{1,2}/g)
  if (!found) return []
  return found.map((v) => Number(v.replace(',', '.'))).filter((n) => Number.isFinite(n))
}

/**
 * Position juste après le cylindre dans la ligne.
 *
 * Sert à ne chercher l'axe que là où il peut se trouver : à droite du
 * cylindre, jamais avant.
 */
function cylinderEndIndex(line: string, cylinder: number): number {
  const digits = Math.abs(cylinder).toFixed(2)
  const loose = digits.replace(/0$/, '')
  for (const needle of [digits, loose, String(Math.abs(cylinder))]) {
    const at = line.indexOf(needle)
    if (at >= 0) {
      const close = line.indexOf(')', at)
      return close >= 0 && close < at + needle.length + 3 ? close + 1 : at + needle.length
    }
  }
  return -1
}

/**
 * Analyse une ligne de tableau d'ordonnance.
 *
 * La forme courante est « OD -2.00 (-1.50) 20° Add 2.25 », avec de nombreuses
 * variantes de ponctuation. On s'appuie sur la position des marqueurs — degré,
 * parenthèses, mot « add » — plutôt que sur un ordre figé.
 */
export function parseEyeLine(line: string): { values: EyeRx; confidence: ReadConfidence } | null {
  const repaired = repairDigits(line)
  const values = emptyEye()
  let matched = 0

  // L'axe se trahit par le symbole degré ou par son étiquette.
  const degreeMatch = repaired.match(/(\d{1,3})\s*°/)
  const labelledAxis = repaired.match(
    new RegExp(`${AXIS_LABEL.source}\\s*:?\\s*(\\d{1,3})`, 'i'),
  )
  const axisText = degreeMatch?.[1] ?? labelledAxis?.[2]
  if (axisText) {
    const axis = Number(axisText)
    if (isAxis(axis)) {
      values.axis = normalizeAxis(axis)
      matched++
    }
  }

  // L'addition est toujours étiquetée : sans étiquette, on ne devine pas.
  const additionMatch = repaired.match(
    new RegExp(`${ADDITION_LABEL.source}\\s*:?\\s*([+-]?\\d{1,2}(?:[.,]\\d{1,2})?)`, 'i'),
  )
  if (additionMatch) {
    const addition = Math.abs(Number(additionMatch[2].replace(',', '.')))
    if (isAddition(addition)) {
      values.addition = round2(addition)
      matched++
    }
  }

  // Le cylindre est souvent entre parenthèses — seul, « (-1.50) », ou
  // accompagné de l'axe, « (160° -0.25) », comme l'écrivent beaucoup
  // d'ophtalmologistes. On prend dans la parenthèse la première puissance qui
  // ne porte pas le symbole degré : l'axe, lui, le porte.
  let unsignedCylinder = false
  for (const group of repaired.match(/\([^)]*\)/g) ?? []) {
    const candidate = group.match(/[+-]?\d{1,2}[.,]\d{1,2}(?!\s*°)|[+-]\d{1,2}(?![\d.,]|\s*°)/)
    if (!candidate) continue
    const cylinder = Number(candidate[0].replace(',', '.'))
    if (isPower(cylinder)) {
      values.cylinder = round2(cylinder)
      // Un signe perdu à la lecture change un cylindre du tout au tout : on le
      // reporte quand même, mais sans prétendre en être sûr.
      unsignedCylinder = !/^[+-]/.test(candidate[0]) && cylinder !== 0
      matched++
      break
    }
  }

  // Les valeurs restantes, dans l'ordre : sphère puis cylindre.
  const withoutParens = repaired.replace(/\([^)]*\)/g, ' ')
  const withoutAxis = withoutParens
    .replace(/\d{1,3}\s*°/g, ' ')
    .replace(new RegExp(`${AXIS_LABEL.source}\\s*:?\\s*\\d{1,3}`, 'ig'), ' ')
  const withoutAddition = withoutAxis.replace(
    new RegExp(`${ADDITION_LABEL.source}\\s*:?\\s*[+-]?\\d{1,2}(?:[.,]\\d{1,2})?`, 'ig'),
    ' ',
  )

  const remaining = powersIn(withoutAddition).filter(isPower)
  if (values.sphere == null && remaining.length > 0) {
    values.sphere = round2(remaining[0])
    matched++
  }
  if (values.cylinder == null && remaining.length > 1) {
    values.cylinder = round2(remaining[1])
    matched++
  }

  // Axe sans symbole degré ni étiquette : « OD +3.00 -0.75 170 », courant en
  // colonnes et sur les ordonnances en anglais. On ne l'admet qu'après un
  // cylindre — un axe sans cylindre n'a pas de sens — et seulement sur un
  // entier nu placé après lui, pour ne pas confisquer une addition ou une
  // quantité.
  if (values.axis == null && values.cylinder != null) {
    const afterCylinder = cylinderEndIndex(repaired, values.cylinder)
    if (afterCylinder >= 0) {
      const tail = repaired.slice(afterCylinder)
      // Ni signé, ni décimal : un axe s'écrit en entier nu.
      const bare = tail.match(/(?:^|[^\d.,+-])(\d{1,3})(?![\d.,])/)
      if (bare) {
        const axis = Number(bare[1])
        if (isAxis(axis)) {
          values.axis = normalizeAxis(axis)
          matched++
        }
      }
    }
  }

  // Une ligne sans sphère lisible n'est pas une ligne de correction.
  if (values.sphere == null) return null

  // Sphère seule : plausible mais peu contrôlée. Sphère + cylindre + axe : sûr.
  let confidence: ReadConfidence = matched >= 3 ? 'haute' : matched === 2 ? 'moyenne' : 'faible'
  // Un cylindre sans signe reste douteux, quel que soit le reste de la ligne.
  if (unsignedCylinder && confidence === 'haute') confidence = 'moyenne'

  return { values, confidence }
}

/** Analyse le texte complet reconnu sur une ordonnance. */
/**
 * Une ligne qui ressemble à une correction, marqueur ou non.
 *
 * Un marqueur d'œil est un confort, pas une garantie : beaucoup d'ordonnances
 * le placent dans une colonne que la reconnaissance rend sur une autre ligne,
 * et certaines n'en portent aucun — deux lignes de chiffres sous un en-tête
 * « SPH CYL AXE » suffisent à un opticien. S'accrocher au marqueur, c'était ne
 * rien lire dès que la mise en page sortait de l'ordinaire.
 */
interface Candidate {
  line: string
  eye: 'od' | 'og' | null
  values: EyeRx
  confidence: ReadConfidence
}

/** Une correction se reconnaît à une sphère, et à autre chose qu'une date. */
function candidatesIn(lines: string[]): Candidate[] {
  const out: Candidate[] = []
  for (const line of lines) {
    // Une ligne de pure prose n'a rien à faire ici, même si un nombre y traîne.
    if (!/[+-]?\d{1,2}[.,]\d{1,2}/.test(repairDigits(line))) continue
    const parsed = parseEyeLine(line)
    if (!parsed) continue
    out.push({ line, eye: eyeOf(line), values: parsed.values, confidence: parsed.confidence })
  }
  return out
}

export function readPrescription(rawText: string): PrescriptionReading {
  const text = normalizeOcrText(rawText)
  const lines = text.split('\n')
  const reading: PrescriptionReading = { missing: [], rawText: text }

  const candidates = candidatesIn(lines)

  // 1. Les lignes qui se désignent elles-mêmes font foi.
  for (const c of candidates) {
    if (!c.eye) continue
    const entry: EyeReading = {
      eye: c.eye,
      values: c.values,
      confidence: c.confidence,
      sourceLine: c.line,
    }
    if (c.eye === 'od' && !reading.od) reading.od = entry
    if (c.eye === 'og' && !reading.og) reading.og = entry
  }

  // 2. Sinon, l'ordre décide : sur toute ordonnance, l'œil droit passe en
  //    premier. Deux lignes de correction sans marqueur sont donc OD puis OG.
  //    On l'annonce d'un cran de confiance en moins : c'est une convention,
  //    pas une lecture.
  if (!reading.od || !reading.og) {
    const orphans = candidates.filter((c) => !c.eye)
    const lower = (c: ReadConfidence): ReadConfidence =>
      c === 'haute' ? 'moyenne' : c === 'moyenne' ? 'faible' : 'faible'
    for (const c of orphans) {
      const entry: EyeReading = {
        eye: 'od',
        values: c.values,
        confidence: lower(c.confidence),
        sourceLine: c.line,
      }
      if (!reading.od) {
        reading.od = entry
      } else if (!reading.og) {
        reading.og = { ...entry, eye: 'og' }
        break
      }
    }
  }

  // Une addition annoncée seule s'applique aux deux yeux.
  for (const line of lines) {
    if (eyeOf(line)) continue
    const match = repairDigits(line).match(
      new RegExp(`${ADDITION_LABEL.source}\\s*:?\\s*([+-]?\\d{1,2}(?:[.,]\\d{1,2})?)`, 'i'),
    )
    if (!match) continue
    const addition = Math.abs(Number(match[2].replace(',', '.')))
    if (isAddition(addition)) {
      reading.sharedAddition = round2(addition)
      break
    }
  }

  if (!reading.od) reading.missing.push('l’œil droit')
  if (!reading.og) reading.missing.push('l’œil gauche')
  if (reading.od && reading.od.values.axis == null && reading.od.values.cylinder != null) {
    reading.missing.push('l’axe de l’œil droit')
  }
  if (reading.og && reading.og.values.axis == null && reading.og.values.cylinder != null) {
    reading.missing.push('l’axe de l’œil gauche')
  }

  return reading
}

/** Applique une lecture à une prescription, sans écraser ce qui est déjà saisi. */
export function mergeReading(
  current: Prescription,
  reading: PrescriptionReading,
  options: { overwrite?: boolean } = {},
): Prescription {
  const apply = (eye: EyeRx, entry?: EyeReading): EyeRx => {
    if (!entry) return eye
    const next = { ...eye }
    for (const key of ['sphere', 'cylinder', 'axis', 'addition'] as const) {
      const value = entry.values[key]
      if (value == null) continue
      if (options.overwrite || next[key] == null) next[key] = value
    }
    if (next.addition == null && reading.sharedAddition != null) next.addition = reading.sharedAddition
    return next
  }
  return {
    ...current,
    od: apply(current.od, reading.od),
    og: apply(current.og, reading.og),
  }
}
