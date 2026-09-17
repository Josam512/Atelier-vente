/**
 * Lecture de l'intérieur d'une branche de monture.
 *
 * Une branche porte, dans un ordre variable : la marque, la référence du
 * modèle, le code coloris, puis les trois cotes gravées — calibre, pont,
 * longueur de branche — séparées par un carré, un tiret ou rien du tout :
 *
 *   CARRERA 1234/S  807  52▫18 145
 *   PLD 2085/S 003 55-17-145
 *
 * Le code-barres, quand il est lisible, prime sur tout le reste : il désigne
 * une référence unique là où la gravure laisse place au doute.
 */

import type { FrameRecord } from '../frames'

export interface FrameReading {
  /** Cotes gravées : calibre, pont, longueur de branche. */
  sizeA?: number
  bridge?: number
  temple?: number
  /** Code-barres lu, quand il est présent. */
  gtin?: string
  /** Marque reconnue parmi celles du catalogue. */
  brand?: string
  /** Jetons candidats à la référence modèle. */
  modelTokens: string[]
  /** Code coloris candidat, souvent trois caractères. */
  colorCode?: string
  /**
   * Tous les jetons courts susceptibles d'être un coloris.
   *
   * Chez certains monturiers, modèle et coloris ont la même allure — « P.53 »
   * et « M.100 » chez AFM. Aucune expression régulière ne les sépare de façon
   * fiable. On garde donc les deux comme candidats et on laisse le catalogue
   * trancher : c'est lui qui sait lequel est un coloris.
   */
  colorTokens: string[]
  rawText: string
}

export interface FrameMatch {
  frame: FrameRecord
  /** 0 à 100. Au-delà de 70, la correspondance est fiable. */
  score: number
  reasons: string[]
}

/** Les trois cotes gravées, dans leurs séparateurs usuels. */
const SIZES_RE =
  /\b(\d{2})\s*(?:[▫□◻■•·\-–—x×/]|\s)\s*(\d{2})\s*(?:[▫□◻■•·\-–—x×/]|\s)\s*(\d{2,3})\b/
/** Calibre et pont seuls, sans longueur de branche. */
const SIZES_PAIR_RE = /\b(\d{2})\s*(?:[-–—x×/]|\s)\s*(\d{2})\b/

/** Un code-barres compte 12 à 14 chiffres : EAN-13, UPC-12, GTIN-14. */
const GTIN_RE = /(?:^|[^0-9])(\d{12,14})(?![0-9])/

const NOISE = new Set([
  'MADE', 'IN', 'ITALY', 'CHINA', 'JAPAN', 'FRANCE', 'CE', 'TM', 'R', 'MOD',
  'COL', 'CAL', 'MM', 'EYE', 'BRIDGE', 'TEMPLE', 'DESIGN', 'BY',
])

const clean = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    // Le carré gravé entre les cotes prend mille formes selon la police et la
    // reconnaissance : on le ramène à un tiret avant toute analyse.
    .replace(/[▫□◻■◼•·⬜▪]/g, '-')
    .replace(/[^A-Z0-9/ .-]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()

/** Analyse le texte reconnu sur une branche. */
/**
 * Le carré gravé entre le calibre et le pont n'existe dans aucune police : la
 * reconnaissance le rend presque toujours par un zéro ou un O, et « 52▫18 »
 * ressort en « 52018 ». On rétablit le séparateur, mais seulement quand les
 * deux nombres obtenus sont des cotes plausibles — sinon on ne touche à rien.
 */
function repairEngravedSeparator(text: string): string {
  // Le carré gravé entre calibre et pont n'existe pas dans l'alphabet du
  // moteur : selon la gravure il rend « 0 », « 1 », « D », « O », « l », « I »
  // ou « | ». « 46□22 » devient donc « 46022 » ou « 46122 », et les cotes
  // sont perdues. On ne recolle que si les deux nombres sont un calibre et un
  // pont plausibles, ce qui écarte les suites de chiffres ordinaires.
  return text.replace(/\b(\d{2})[0-1ODOoIl|](\d{2})\b/g, (whole, a: string, b: string) =>
    Number(a) >= 38 && Number(a) <= 70 && Number(b) >= 10 && Number(b) <= 30 ? `${a}-${b}` : whole,
  )
}

export function readFrameText(rawText: string, knownBrands: string[] = []): FrameReading {
  const text = repairEngravedSeparator(clean(rawText))
  const reading: FrameReading = { modelTokens: [], colorTokens: [], rawText }

  let withoutSizes = text
  const sizes = text.match(SIZES_RE)
  if (sizes) {
    withoutSizes = text.replace(sizes[0], ' ')
    const [, a, bridge, temple] = sizes
    // Un calibre plausible tient entre 38 et 70 mm, un pont entre 10 et 30.
    if (Number(a) >= 38 && Number(a) <= 70) reading.sizeA = Number(a)
    if (Number(bridge) >= 10 && Number(bridge) <= 30) reading.bridge = Number(bridge)
    if (Number(temple) >= 100 && Number(temple) <= 160) reading.temple = Number(temple)
  } else {
    const pair = text.match(SIZES_PAIR_RE)
    if (pair) {
      withoutSizes = text.replace(pair[0], ' ')
      if (Number(pair[1]) >= 38 && Number(pair[1]) <= 70) reading.sizeA = Number(pair[1])
      if (Number(pair[2]) >= 10 && Number(pair[2]) <= 30) reading.bridge = Number(pair[2])
    } else {
      // Cotes accolées, sans le moindre séparateur : « 4323 » pour 43-23.
      // C'est fréquent sur une gravure fine, où le carré ne ressort pas du
      // tout. On ne coupe que si les deux moitiés sont un calibre et un pont
      // plausibles ; « 1234 » reste donc une référence modèle.
      const fused = text.match(/\b(\d{2})(\d{2})\b/)
      if (fused && Number(fused[1]) >= 38 && Number(fused[1]) <= 70) {
        if (Number(fused[2]) >= 10 && Number(fused[2]) <= 30) {
          reading.sizeA = Number(fused[1])
          reading.bridge = Number(fused[2])
          // Le jeton reste candidat au modèle : un modèle purement numérique
          // peut avoir la même allure, et c'est au catalogue de trancher.
        }
      }
    }
  }

  const gtin = text.match(GTIN_RE)
  if (gtin) reading.gtin = gtin[1]

  // La marque est reconnue par comparaison avec le catalogue chargé.
  const upperBrands = knownBrands.map((b) => ({ raw: b, key: clean(b) }))
  for (const brand of upperBrands.sort((a, b) => b.key.length - a.key.length)) {
    if (brand.key.length >= 3 && text.includes(brand.key)) {
      reading.brand = brand.raw
      break
    }
  }

  // Les cotes sont retirées du texte avant d'y chercher une référence : sinon
  // « 52-18 » ressemble à s'y méprendre à un numéro de modèle.
  const consumed = new Set<string>()
  if (reading.gtin) consumed.add(reading.gtin)

  const tokens = withoutSizes
    .split(' ')
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => !NOISE.has(t))
    .filter((t) => !consumed.has(t))

  // Un code coloris — C08, 807, KB7, C39B — s'écrit une ou deux lettres
  // suivies de chiffres, parfois d'une lettre de finition, ou trois caractères
  // courts. Le confondre avec une référence modèle ferait remonter toutes les
  // montures partageant ce coloris au lieu de la bonne.
  const isColorCode = (token: string) =>
    /^[A-Z]{1,2}\d{2,3}[A-Z]?$/.test(token) || /^\d{3}$/.test(token) || /^[A-Z]{2}\d$/.test(token)

  for (const token of tokens) {
    if (reading.brand && clean(reading.brand).split(' ').includes(token)) continue
    if (isColorCode(token)) {
      if (!reading.colorCode) reading.colorCode = token
      reading.colorTokens.push(token)
      // Pas de « continue » : « DL9 » a exactement l'allure d'un code coloris
      // et c'est pourtant le modèle DL.9. Le jeton reste donc candidat aux
      // deux, et c'est le catalogue qui tranche.
    }
    // Une référence modèle porte au moins une lettre, ou une suite d'au moins
    // quatre chiffres. Deux chiffres isolés sont une cote, pas un modèle.
    //
    // Les références les plus courtes de ce catalogue — « P.8 », « DL.9 » —
    // se gravent souvent sans le point : « P8 ». Exiger trois caractères les
    // écartait toutes, et la gravure ne trouvait alors aucun modèle.
    if (!/^[A-Z0-9][A-Z0-9/.-]{1,}$/.test(token)) continue
    if (/[A-Z]/.test(token) || /\d{4,}/.test(token)) {
      reading.modelTokens.push(token)
      // Un jeton court à chiffres peut tout aussi bien désigner le coloris.
      if (/^[A-Z]{1,2}[.\-]?\d{2,4}[A-Z]?$/.test(token)) reading.colorTokens.push(token)
    }
  }

  if (!reading.colorCode) {
    const fallback = tokens.find(
      (t) => /^[A-Z0-9]{3}$/.test(t) && !reading.modelTokens.includes(t) && t !== String(reading.sizeA),
    )
    if (fallback) reading.colorCode = fallback
  }

  return reading
}

const normalizeRef = (s: string) => clean(s).replace(/[^A-Z0-9]/g, '')

/** « PP53 » redevient « P53 » : le moteur redouble souvent un caractère gravé. */
const collapseRepeats = (s: string) => s.replace(/(.)\1+/g, '$1')

/**
 * Glyphes que la reconnaissance confond sur une gravure.
 *
 * Une référence gravée est minuscule et en creux : le moteur rend « P.8 »
 * « PS », « 0 » « O », « 1 » « I ». Convertir à l'aveugle serait pire — un
 * modèle porte aussi bien des lettres que des chiffres. On compare donc à la
 * référence du catalogue en tolérant ces seules confusions, et uniquement à
 * longueur égale : tout le reste doit coïncider.
 */
const CONFUSABLE: string[][] = [
  ['0', 'O', 'D', 'Q'],
  ['1', 'I', 'L', 'T'],
  ['2', 'Z'],
  ['5', 'S'],
  ['8', 'B', 'S'],
  ['6', 'G'],
  ['4', 'A'],
  ['9', 'G', 'Q'],
  ['M', 'N'],
  ['U', 'V'],
]

function confusable(a: string, b: string): boolean {
  if (a === b) return true
  return CONFUSABLE.some((group) => group.includes(a) && group.includes(b))
}

/** Les deux références se ressemblent-elles, aux confusions de gravure près ? */
function looksLikeSameRef(read: string, catalogue: string): boolean {
  if (read.length !== catalogue.length) return false
  let differences = 0
  for (let i = 0; i < read.length; i += 1) {
    if (read[i] === catalogue[i]) continue
    if (!confusable(read[i], catalogue[i])) return false
    differences += 1
  }
  // Une référence entièrement « confondue » ne prouve plus rien : on exige
  // qu'au moins la moitié des caractères coïncident exactement.
  return differences > 0 && differences * 2 <= read.length
}

/** Plafond des déclinaisons affichées quand seul le coloris reste à trancher. */
const MAX_VARIANTS = 24

/**
 * Confronte une lecture au catalogue montures.
 * Le score dit ce qui a réellement concordé : rien n'est affirmé sans raison.
 */
export function matchFrames(
  reading: FrameReading,
  frames: FrameRecord[],
  limit = 5,
): FrameMatch[] {
  // Un code-barres identifie une référence unique : inutile de scorer.
  if (reading.gtin) {
    const exact = frames.filter((f) => f.gtin && f.gtin.replace(/^0+/, '') === reading.gtin!.replace(/^0+/, ''))
    if (exact.length) {
      return exact.slice(0, limit).map((frame) => ({
        frame,
        score: 100,
        reasons: ['Code-barres identique'],
      }))
    }
  }

  const results: FrameMatch[] = []
  for (const frame of frames) {
    let score = 0
    const reasons: string[] = []

    if (reading.brand && frame.brand.toUpperCase() === reading.brand.toUpperCase()) {
      score += 25
      reasons.push('Marque')
    }

    // On confronte au seul champ modèle : la référence complète contient le
    // coloris, et ferait correspondre n'importe quelle monture du même coloris.
    const frameModel = normalizeRef(frame.model)
    let modelScore = 0
    let modelToken = ''
    for (const token of reading.modelTokens) {
      const key = normalizeRef(token)
      if (key.length < 2) continue
      // Le moteur double volontiers une lettre sur une gravure : « P.53 » sort
      // « pP.53 ». On tolère donc le jeton dont les caractères répétés,
      // ramenés à un seul, redonnent la référence — mais rien de plus : accepter
      // tout jeton contenant la référence ferait correspondre « P.5 » à une
      // gravure « P.53 ».
      const exact = key === frameModel || collapseRepeats(key) === frameModel
      const presque = !exact && looksLikeSameRef(key, frameModel)
      // Une référence exacte vaut bien plus qu'une simple inclusion : sans
      // cela, le coloris « M.100 » lu sur la branche faisait correspondre le
      // modèle « JM.100 », et la vraie référence passait derrière.
      const gained = exact
        ? 50
        : presque
          ? 45
          : frameModel.includes(key) && key.length >= 3
            ? 30
            : 0
      if (gained > modelScore) {
        modelScore = gained
        modelToken = token
      }
    }
    if (modelScore > 0) {
      score += modelScore
      reasons.push(`Modèle « ${modelToken} »`)
    }

    if (reading.sizeA != null && frame.a === reading.sizeA) {
      score += 20
      reasons.push('Calibre')
    }
    if (reading.bridge != null && frame.dbl === reading.bridge) {
      score += 15
      reasons.push('Pont')
    }
    if (reading.temple != null && frame.templeLength === reading.temple) {
      score += 10
      reasons.push('Longueur de branche')
    }
    // Le coloris est confronté à tous les jetons candidats : c'est le
    // catalogue qui départage un code coloris d'une référence modèle.
    if (frame.colorCode) {
      const wanted = normalizeRef(frame.colorCode)
      const matched = reading.colorTokens.find((t) => normalizeRef(t) === wanted)
      if (matched) {
        score += 20
        reasons.push('Coloris')
      }
    }

    // Sans marque ni modèle, les seules cotes ne désignent rien d'utile.
    const identifying = reasons.some((r) => r === 'Marque' || r.startsWith('Modèle'))
    if (score > 0 && identifying) results.push({ frame, score, reasons })
  }

  // Le classement se fait sur le score brut. Le plafonner avant de trier
  // mettait à égalité toutes les fiches dépassant cent points — la bonne
  // taille se retrouvait alors derrière une autre, au hasard de l'ordre du
  // catalogue. Le plafond ne sert qu'à l'affichage.
  const sorted = results.sort(
    (a, b) => b.score - a.score || a.frame.reference.localeCompare(b.frame.reference),
  )

  // Un modèle se décline en coloris — jusqu'à trente-six pour un seul chez ce
  // monturier. Quand la gravure donne le modèle et la taille mais pas le
  // coloris, toutes les déclinaisons sont également valables : en montrer cinq
  // reviendrait à cacher la bonne. On les rend donc toutes, à l'opticien de
  // reconnaître la couleur qu'il a en main.
  const [best] = sorted
  const memeModele = (m: FrameMatch) =>
    best != null &&
    m.frame.model === best.frame.model &&
    m.frame.a === best.frame.a &&
    m.frame.dbl === best.frame.dbl &&
    m.score === best.score
  const declinaisons = sorted.filter(memeModele).length
  const retenus = declinaisons > limit ? Math.min(declinaisons, MAX_VARIANTS) : limit

  return sorted.slice(0, retenus).map((m) => ({ ...m, score: Math.min(100, m.score) }))
}
