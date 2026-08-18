/**
 * Estimation d'epaisseur.
 *
 * Modele de calotte spherique : on calcule la fleche de chaque face sur le
 * demi-diametre utile, et on en deduit l'epaisseur au centre et au bord.
 *
 *   fleche(r, h) = r - sqrt(r² - h²)      avec r = (n - 1) x 1000 / F
 *
 * Verre negatif : le centre est mince, le bord est epais.
 * Verre positif : le bord est mince, le centre est epais.
 *
 * C'est une estimation, pas une simulation de fabrication : elle sert a
 * comparer des indices entre eux et a montrer le gain au client. Une
 * simulation fiable demande le contour reel du calibre, donc un fichier
 * OMA/VCA. L'interface le dit explicitement.
 */

export interface ThicknessInput {
  /** Puissance du meridien le plus fort, en dioptries. */
  power: number
  index: number
  /** Diametre utile du verre une fois detoure, en mm. */
  effectiveDiameter: number
  /** Epaisseur minimale imposee par le fabricant, en mm. */
  minThickness?: number
  /** Base de la face avant, en dioptries. Calculee si absente. */
  baseCurve?: number
  /** Decentrement total, en mm : il agrandit le diametre a tailler. */
  decentration?: number
}

export interface ThicknessResult {
  index: number
  baseCurve: number
  /** Epaisseur au centre, en mm. */
  centerThickness: number
  /** Epaisseur au bord, en mm. */
  edgeThickness: number
  /** Celle que le client voit : le bord en myopie, le centre en hypermetropie. */
  visibleThickness: number
  /** Proxy de masse : volume approche x densite du materiau. */
  weightProxy: number
  approximate: true
}

/** Densites usuelles, cohérentes avec celles declarees dans les catalogues EDI. */
const DENSITY: Record<string, number> = {
  '1.5': 1.32,
  '1.53': 1.11,
  '1.56': 1.28,
  '1.59': 1.2,
  '1.6': 1.34,
  '1.67': 1.36,
  '1.74': 1.47,
}

const densityOf = (index: number) => DENSITY[String(index)] ?? 1.32

const round1 = (n: number) => Math.round(n * 10) / 10

/** Fleche d'une calotte spherique de rayon r sur un demi-diametre h. */
export function sagitta(radiusMm: number, halfDiameter: number): number {
  if (!Number.isFinite(radiusMm) || radiusMm <= 0) return 0
  const inside = radiusMm * radiusMm - halfDiameter * halfDiameter
  if (inside <= 0) return radiusMm
  return radiusMm - Math.sqrt(inside)
}

/** Base de forme usuelle (regle de Vogel), bornee aux bases reellement produites. */
export function defaultBaseCurve(power: number): number {
  const raw = power > 0 ? power + 6 : power / 2 + 6
  return Math.max(0.5, Math.min(10, Math.round(raw * 100) / 100))
}

export function estimateThickness(input: ThicknessInput): ThicknessResult {
  const { power, index } = input
  const diameter = Math.max(30, input.effectiveDiameter + (input.decentration ?? 0))
  const h = diameter / 2
  const minThickness = input.minThickness ?? (power < 0 ? 1.2 : 1)
  const base = input.baseCurve ?? defaultBaseCurve(power)

  const frontPower = Math.max(0.25, base)
  const backPower = Math.abs(power - frontPower)

  const rFront = ((index - 1) * 1000) / frontPower
  const rBack = ((index - 1) * 1000) / Math.max(0.25, backPower)

  const sFront = sagitta(rFront, h)
  const sBack = sagitta(rBack, h)

  let centerThickness: number
  let edgeThickness: number

  if (power < 0) {
    centerThickness = minThickness
    edgeThickness = Math.max(minThickness, minThickness + sBack - sFront)
  } else {
    edgeThickness = minThickness
    centerThickness = Math.max(minThickness, minThickness + sFront - sBack)
  }

  const meanThickness = (centerThickness + edgeThickness) / 2
  const volumeProxy = Math.PI * h * h * meanThickness

  return {
    index,
    baseCurve: base,
    centerThickness: round1(centerThickness),
    edgeThickness: round1(edgeThickness),
    visibleThickness: round1(power < 0 ? edgeThickness : centerThickness),
    weightProxy: Math.round(((volumeProxy * densityOf(index)) / 1000) * 10) / 10,
    approximate: true,
  }
}

export interface ThicknessComparison extends ThicknessResult {
  /** Millimetres gagnes par rapport au premier indice de la liste. */
  gainVsFirstMm: number
  gainVsFirstPct: number
  /** Poids relatif, base 100 sur le premier indice de la liste. */
  relativeWeight: number
}

/** Comparatif d'indices : le seul moyen honnete de justifier un amincissement. */
export function compareIndexes(
  input: Omit<ThicknessInput, 'index'>,
  indexes: number[],
): ThicknessComparison[] {
  const results = indexes.map((index) => estimateThickness({ ...input, index }))
  const reference = results[0]
  return results.map((r) => {
    const gain = round1(reference.visibleThickness - r.visibleThickness)
    return {
      ...r,
      gainVsFirstMm: gain,
      gainVsFirstPct:
        reference.visibleThickness > 0 ? Math.round((gain / reference.visibleThickness) * 100) : 0,
      relativeWeight:
        reference.weightProxy > 0 ? Math.round((r.weightProxy / reference.weightProxy) * 100) : 100,
    }
  })
}

/**
 * Diametre utile deduit des cotes boxing.
 * ED est la plus grande diagonale du calibre ; a defaut on l'approche par
 * la diagonale du rectangle A x B.
 */
export function effectiveDiameterFromBoxing(params: {
  a?: number
  b?: number
  dbl?: number
  ed?: number
}): number | null {
  if (params.ed) return params.ed
  if (params.a == null || params.b == null) return null
  return Math.round(Math.sqrt(params.a * params.a + params.b * params.b) * 10) / 10
}

/** Decentrement total : ecart entre le centre du calibre et le centre pupillaire. */
export function decentrationFromPd(params: { a?: number; dbl?: number; pd?: number }): number | null {
  if (params.a == null || params.dbl == null || params.pd == null) return null
  const frameCenter = (params.a + params.dbl) / 2
  const eyeCenter = params.pd / 2
  return Math.round(Math.abs(frameCenter - eyeCenter) * 2 * 10) / 10
}
