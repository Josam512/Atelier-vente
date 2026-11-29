/**
 * Épaisseur d'un verre détouré dans une monture donnée — à titre indicatif.
 *
 * L'estimation précédente prenait la puissance la plus forte des deux yeux, la
 * diagonale du rectangle A × B et un décentrement commun. Elle comparait des
 * indices entre eux, mais ne disait rien de la monture choisie : un même verre
 * ne fait pas la même épaisseur dans un pantos de 46 mm et dans un rectangle de
 * 56 mm, ni chez un porteur au demi-écart de 29 mm ou de 34 mm.
 *
 * Ici chaque œil est calculé pour lui-même, point par point sur le contour :
 *  - le contour est celui du fichier de forme quand il existe (OMA/VCA), sinon
 *    une forme approchée construite sur les cotes A et B du catalogue ;
 *  - le centre optique est placé par le demi-écart et la hauteur de l'œil ;
 *  - la puissance est celle du méridien considéré, cylindre et axe compris ;
 *  - l'épaisseur minimale dépend de l'indice (au centre) et du montage (au
 *    bord : un nylor ou un percé demandent plus de matière qu'un cerclé) ;
 *  - le poids est obtenu en intégrant l'épaisseur sur toute la surface.
 *
 * Les noms suivent le Data Communication Standard du Vision Council, qui
 * régit les fichiers OMA : HBOX (cote A), VBOX (cote B), DBL (pont), NPD
 * (demi-écart), OCHT (hauteur du centre optique), MBS (diamètre minimal du
 * verre brut). Les axes suivent la convention TABO, vue de face.
 *
 * Restent hors calcul, et l'interface le dit : la géométrie asphérique, qui
 * amincit encore, la base réelle choisie par le laboratoire, et le galbe. Ce
 * n'est pas une fiche de fabrication.
 */

import { genericShapePoints, type GenericShapeId } from './oma'
import type { MountType } from './prestations'

export type Eye = 'od' | 'og'
export type Point = [number, number]

export interface EyeRx {
  sphere: number
  cylinder?: number | null
  axis?: number | null
}

export interface FrameGeometry {
  /** HBOX — cote A, largeur boxing du calibre (mm). */
  hbox: number
  /** VBOX — cote B, hauteur boxing (mm). Absente chez certains monturiers. */
  vbox?: number | null
  /** DBL — pont (mm). */
  dbl: number
  /** Contours relevés (OMA), par œil, vus de face. */
  contour?: { od?: Point[]; og?: Point[] }
  /** Forme générique choisie par l'opticien, faute de tracé. */
  genericShape?: GenericShapeId
  mount: MountType
}

export interface Centration {
  /** NPD — demi-écart pupillaire de cet œil (mm). */
  monoPd?: number | null
  /** OCHT — hauteur du centre optique au-dessus du point bas du calibre (mm). */
  height?: number | null
}

export interface EyeThicknessInput {
  eye: Eye
  rx: EyeRx
  index: number
  frame: FrameGeometry
  centration: Centration
  /** Densité du matériau (g/cm³), lue dans le catalogue quand il la donne. */
  density?: number
  /** Base de la face avant (D). Calculée si absente. */
  baseCurve?: number
}

export type EdgePosition = 'nasal' | 'temporal' | 'haut' | 'bas'

export interface EdgePoint {
  thickness: number
  position: EdgePosition
  /** Côté secondaire, pour un coin : « temporal, en haut ». */
  secondary?: EdgePosition
}

/** Coupe horizontale du verre passant par le centre optique. */
export interface SectionPoint {
  /** Abscisse, du côté nasal (négatif) au côté temporal (positif), mm. */
  x: number
  /** Face avant, profondeur depuis le sommet avant (mm). */
  front: number
  /** Face arrière, profondeur depuis le sommet avant (mm). */
  back: number
}

export interface EyeThickness {
  eye: Eye
  index: number
  baseCurve: number
  centerThickness: number
  maxEdge: EdgePoint
  minEdge: number
  nasalEdge: number
  temporalEdge: number
  /** Ce que le client remarque : le bord en myopie, le centre en hypermétropie. */
  visible: { thickness: number; where: 'bord' | 'centre' }
  /** MBS — diamètre minimal du verre brut pour tailler ce calibre (mm). */
  minimumBlankSize: number
  weightGrams: number
  section: SectionPoint[]
}

/** Ce qui a été supposé faute de mesure, pour que l'écran le dise. */
export type ThicknessAssumption =
  | 'demi-ecart-suppose'
  | 'hauteur-supposee'
  | 'forme-approchee'
  | 'cote-b-supposee'
  | 'montage-inconnu'

/* ------------------------------------------------------------------------ */
/* Paramètres de fabrication usuels                                          */
/* ------------------------------------------------------------------------ */

/**
 * Épaisseur minimale au centre d'un verre négatif, par indice (mm).
 * Valeurs courantes des laboratoires ; certains descendent plus bas sur le
 * polycarbonate ou le Trivex, l'estimation reste prudente.
 */
const MIN_CENTER: Record<string, number> = {
  '1.5': 2.0,
  '1.53': 1.5,
  '1.56': 1.8,
  '1.59': 1.5,
  '1.6': 1.5,
  '1.67': 1.4,
  '1.74': 1.3,
  // Indices élevés : souvent minéraux, plus cassants.
  '1.8': 1.5,
  '1.9': 1.5,
}

/**
 * Épaisseur minimale au bord, selon le montage (mm).
 * Un cerclé tient le verre dans son drageoir ; un nylor demande une rainure,
 * un percé des trous : il leur faut de la matière.
 */
const MIN_EDGE: Record<MountType, number> = {
  cercle: 1.0,
  nylor: 2.0,
  perce: 2.0,
  aucun: 1.0,
}

/** Densités usuelles (g/cm³), quand le catalogue ne les donne pas. */
const DENSITY: Record<string, number> = {
  '1.5': 1.32,
  '1.53': 1.11,
  '1.56': 1.28,
  '1.59': 1.2,
  '1.6': 1.34,
  '1.67': 1.36,
  '1.74': 1.47,
  '1.8': 3.37,
  '1.9': 3.99,
}

/** Demi-écart retenu quand rien n'est mesuré (adulte, mm). */
export const DEFAULT_MONO_PD = 31.5
/** Rapport B / A d'un calibre usuel, quand le monturier ne donne pas B. */
const DEFAULT_B_RATIO = 0.72
/** Marge de taillage ajoutée au diamètre utile (mm). */
const EDGING_ALLOWANCE = 2
/** Pas de la grille d'intégration du poids (mm). */
const GRID_STEP = 0.5

const key = (index: number) => String(Math.round(index * 100) / 100)
const round1 = (n: number) => Math.round(n * 10) / 10
const toRad = (deg: number) => (deg * Math.PI) / 180

export function minCenterFor(index: number): number {
  return MIN_CENTER[key(index)] ?? 1.8
}

export function minEdgeFor(mount: MountType): number {
  return MIN_EDGE[mount] ?? 1.0
}

/* ------------------------------------------------------------------------ */
/* Optique                                                                   */
/* ------------------------------------------------------------------------ */

/** Flèche d'une calotte de rayon r sur un demi-diamètre h. */
function sagitta(radius: number, h: number): number {
  if (!Number.isFinite(radius) || radius <= 0) return 0
  const inside = radius * radius - h * h
  return inside <= 0 ? radius : radius - Math.sqrt(inside)
}

/**
 * Flèche signée d'une surface de puissance F : positive quand la surface
 * s'éloigne vers l'arrière en s'écartant du centre (convexe à l'avant,
 * convexe à l'arrière), négative sinon.
 */
function signedSag(power: number, h: number, index: number): number {
  if (Math.abs(power) < 1e-6) return 0
  const radius = ((index - 1) * 1000) / Math.abs(power)
  return Math.sign(power) * sagitta(radius, h)
}

/**
 * Puissance dans le méridien d'angle φ (degrés, convention TABO).
 * Vraie quelle que soit l'écriture du cylindre, positive ou négative.
 */
export function meridianPower(rx: EyeRx, phiDeg: number): number {
  const cyl = rx.cylinder ?? 0
  if (!cyl) return rx.sphere
  const axis = rx.axis ?? 0
  const s = Math.sin(toRad(phiDeg - axis))
  return rx.sphere + cyl * s * s
}

/** Base de forme usuelle (règle de Vogel), sur l'équivalent sphérique. */
export function vogelBase(rx: EyeRx): number {
  const se = rx.sphere + (rx.cylinder ?? 0) / 2
  const raw = se > 0 ? se + 6 : se / 2 + 6
  return Math.max(0.5, Math.min(10, Math.round(raw * 4) / 4))
}

/* ------------------------------------------------------------------------ */
/* Géométrie du calibre                                                      */
/* ------------------------------------------------------------------------ */

/** Superellipse d'exposant 3 : ni ronde, ni rectangulaire — un calibre moyen. */
function averageShape(a: number, b: number): Point[] {
  const n = 3
  const points: Point[] = []
  for (let i = 0; i < 180; i++) {
    const t = (2 * Math.PI * i) / 180
    const c = Math.cos(t)
    const s = Math.sin(t)
    points.push([
      (Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * a) / 2,
      (Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * b) / 2,
    ])
  }
  return points
}

/** Recentre un contour sur le centre de son boxing. */
function centerOnBox(points: Point[]): Point[] {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return points.map(([x, y]) => [x - cx, y - cy] as Point)
}

const mirror = (points: Point[]): Point[] => points.map(([x, y]) => [-x, y] as Point)

/**
 * Contour de l'œil dans le repère boxing, vu de face.
 * Un tracé relevé pour un seul œil sert, en miroir, à l'autre.
 */
export function contourFor(eye: Eye, frame: FrameGeometry): { points: Point[]; measured: boolean } {
  const own = frame.contour?.[eye]
  const other = frame.contour?.[eye === 'od' ? 'og' : 'od']
  if (own && own.length >= 8) return { points: centerOnBox(own), measured: true }
  if (other && other.length >= 8) return { points: mirror(centerOnBox(other)), measured: true }
  const b = frame.vbox ?? frame.hbox * DEFAULT_B_RATIO
  const points = frame.genericShape
    ? genericShapePoints(frame.genericShape, frame.hbox, b)
    : averageShape(frame.hbox, b)
  return { points, measured: false }
}

/** Abscisses où la droite y = y0 coupe le contour. */
function horizontalCrossings(polygon: Point[], y0: number): number[] {
  const xs: number[] = []
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y0 !== yj > y0) xs.push(xi + ((y0 - yi) * (xj - xi)) / (yj - yi))
  }
  return xs.sort((a, b) => a - b)
}

/* ------------------------------------------------------------------------ */
/* Calcul                                                                    */
/* ------------------------------------------------------------------------ */

/**
 * Position du centre optique dans le repère boxing de l'œil, vu de face.
 *
 * Le décentrement horizontal est l'écart entre le centre du calibre, à
 * (A + pont) / 2 de l'axe du nez, et la pupille. Vu de face, le côté nasal est
 * à droite pour l'œil droit et à gauche pour l'œil gauche.
 */
export function opticalCenter(
  eye: Eye,
  frame: FrameGeometry,
  centration: Centration,
): { x: number; y: number; decentration: number } {
  const monoPd = centration.monoPd ?? DEFAULT_MONO_PD
  const decentration = (frame.hbox + frame.dbl) / 2 - monoPd
  const nasal = eye === 'od' ? 1 : -1
  const b = frame.vbox ?? frame.hbox * DEFAULT_B_RATIO
  const y = centration.height != null ? centration.height - b / 2 : 0
  return { x: nasal * decentration, y, decentration }
}

export function estimateEyeThickness(input: EyeThicknessInput): EyeThickness {
  const { eye, rx, index, frame } = input
  const n = index
  const { points: contour } = contourFor(eye, frame)
  const oc = opticalCenter(eye, frame, input.centration)
  const base = input.baseCurve ?? vogelBase(rx)
  const nasal = eye === 'od' ? 1 : -1

  // Épaisseur relative au centre en un point du verre.
  const relative = (x: number, y: number): number => {
    const dx = x - oc.x
    const dy = y - oc.y
    const h = Math.hypot(dx, dy)
    if (h < 1e-9) return 0
    const phi = (Math.atan2(dy, dx) * 180) / Math.PI
    const back = meridianPower(rx, phi) - base
    return -signedSag(base, h, n) - signedSag(back, h, n)
  }

  // Épaisseur au centre : la plus petite qui respecte à la fois le minimum au
  // centre et le minimum au bord. Le long d'un méridien la flèche est
  // monotone, donc le point le plus mince est au centre ou sur le contour.
  let minRelative = Infinity
  let maxRelative = -Infinity
  let maxPoint: Point = contour[0]
  let maxDistance = 0
  for (const [x, y] of contour) {
    const r = relative(x, y)
    if (r < minRelative) minRelative = r
    if (r > maxRelative) {
      maxRelative = r
      maxPoint = [x, y]
    }
    maxDistance = Math.max(maxDistance, Math.hypot(x - oc.x, y - oc.y))
  }
  const minEdgeRequired = minEdgeFor(frame.mount)
  const center = Math.max(minCenterFor(index), minEdgeRequired - minRelative)
  const thicknessAt = (x: number, y: number) => center + relative(x, y)

  // Bords nasal et temporal, sur l'horizontale du centre optique.
  const crossings = horizontalCrossings(contour, oc.y)
  const left = crossings[0] ?? -frame.hbox / 2
  const right = crossings[crossings.length - 1] ?? frame.hbox / 2
  const nasalX = nasal > 0 ? right : left
  const temporalX = nasal > 0 ? left : right

  // Poids : intégration de l'épaisseur sur la surface du calibre.
  let volume = 0
  const xs = contour.map((p) => p[0])
  const ys = contour.map((p) => p[1])
  const [x0, y0, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...ys)]
  // Balayage par lignes : on ne parcourt que les segments intérieurs au calibre.
  for (let y = y0 + GRID_STEP / 2; y < y1; y += GRID_STEP) {
    const cuts = horizontalCrossings(contour, y)
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const first = x0 + GRID_STEP / 2 + Math.ceil((cuts[k] - x0 - GRID_STEP / 2) / GRID_STEP) * GRID_STEP
      for (let x = first; x < cuts[k + 1]; x += GRID_STEP) {
        volume += thicknessAt(x, y) * GRID_STEP * GRID_STEP
      }
    }
  }
  const density = input.density ?? DENSITY[key(index)] ?? 1.32

  // Coupe horizontale, du nasal au temporal, pour le dessin.
  const section: SectionPoint[] = []
  const steps = 32
  for (let i = 0; i <= steps; i++) {
    const x = left + ((right - left) * i) / steps
    const dx = x - oc.x
    const h = Math.abs(dx)
    const phi = dx >= 0 ? 0 : 180
    const back = meridianPower(rx, phi) - base
    const front = signedSag(base, h, n)
    // Abscisse orientée nasal → temporal, quel que soit l'œil.
    section.push({
      x: round1((x - oc.x) * -nasal),
      front,
      back: center - signedSag(back, h, n),
    })
  }
  section.sort((a, b) => a.x - b.x)

  const maxEdgeThickness = center + maxRelative
  const minEdgeThickness = center + minRelative
  // Verre négatif ou mixte : on regarde le bord. Positif : le centre.
  const plus = maxRelative <= 0.05

  return {
    eye,
    index,
    baseCurve: base,
    centerThickness: round1(center),
    maxEdge: { thickness: round1(maxEdgeThickness), ...locate(maxPoint, oc, nasal) },
    minEdge: round1(minEdgeThickness),
    nasalEdge: round1(thicknessAt(nasalX, oc.y)),
    temporalEdge: round1(thicknessAt(temporalX, oc.y)),
    visible: plus
      ? { thickness: round1(center), where: 'centre' }
      : { thickness: round1(maxEdgeThickness), where: 'bord' },
    minimumBlankSize: Math.ceil(2 * maxDistance + EDGING_ALLOWANCE - 0.05),
    weightGrams: round1((volume / 1000) * density),
    section,
  }
}

/** Côté du calibre où se trouve un point, vu depuis le centre optique. */
function locate(
  point: Point,
  oc: { x: number; y: number },
  nasal: number,
): { position: EdgePosition; secondary?: EdgePosition } {
  const dx = (point[0] - oc.x) * nasal
  const dy = point[1] - oc.y
  const horizontal: EdgePosition = dx >= 0 ? 'nasal' : 'temporal'
  const vertical: EdgePosition = dy >= 0 ? 'haut' : 'bas'
  const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI
  if (angle < 25) return { position: horizontal }
  if (angle > 65) return { position: vertical }
  return { position: horizontal, secondary: vertical }
}

/* ------------------------------------------------------------------------ */
/* Paire et comparatif                                                       */
/* ------------------------------------------------------------------------ */

export interface PairThicknessInput {
  rx: { od: EyeRx | null; og: EyeRx | null }
  index: number
  frame: FrameGeometry
  centration: { od: Centration; og: Centration }
  density?: number
}

export interface PairThickness {
  index: number
  od: EyeThickness | null
  og: EyeThickness | null
  /** L'œil dont l'épaisseur se voit le plus : c'est celui qu'on montre. */
  thicker: EyeThickness | null
  weightGrams: number
}

export function estimatePairThickness(input: PairThicknessInput): PairThickness {
  const eye = (e: Eye) => {
    const rx = input.rx[e]
    if (!rx) return null
    return estimateEyeThickness({
      eye: e,
      rx,
      index: input.index,
      frame: input.frame,
      centration: input.centration[e],
      density: input.density,
    })
  }
  const od = eye('od')
  const og = eye('og')
  const thicker =
    od && og ? (od.visible.thickness >= og.visible.thickness ? od : og) : (od ?? og)
  return {
    index: input.index,
    od,
    og,
    thicker,
    weightGrams: round1((od?.weightGrams ?? 0) + (og?.weightGrams ?? 0)),
  }
}

/** Ce que le calcul a dû supposer, faute de mesure ou de donnée catalogue. */
export function thicknessAssumptions(
  frame: FrameGeometry,
  centration: { od: Centration; og: Centration },
): ThicknessAssumption[] {
  const out: ThicknessAssumption[] = []
  if (centration.od.monoPd == null || centration.og.monoPd == null) out.push('demi-ecart-suppose')
  if (centration.od.height == null || centration.og.height == null) out.push('hauteur-supposee')
  const measured = Boolean(frame.contour?.od?.length || frame.contour?.og?.length)
  if (!measured) out.push('forme-approchee')
  if (!measured && frame.vbox == null) out.push('cote-b-supposee')
  if (frame.mount === 'aucun') out.push('montage-inconnu')
  return out
}

/**
 * Le verre existe-t-il dans un diamètre suffisant pour cette puissance ?
 * Les zones tarifaires du catalogue donnent les diamètres par plage de
 * sphère et de cylindre.
 */
export function availableDiameter(
  zones: Array<{
    diameterMax?: number
    diameterMin?: number
    sphereMin?: number
    sphereMax?: number
    cylinderMax?: number
  }>,
  rx: EyeRx,
): number | null {
  const cyl = Math.abs(rx.cylinder ?? 0)
  let best: number | null = null
  for (const z of zones) {
    const d = z.diameterMax ?? z.diameterMin
    if (d == null) continue
    if (z.sphereMin != null && rx.sphere < z.sphereMin) continue
    if (z.sphereMax != null && rx.sphere > z.sphereMax) continue
    if (z.cylinderMax != null && cyl > z.cylinderMax) continue
    if (best == null || d > best) best = d
  }
  return best
}
