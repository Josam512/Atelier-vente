/**
 * Lecture de fichiers de forme OMA / VCA.
 *
 * Volontairement limite a la lecture d'un fichier deja produit : aucune
 * communication serie, aucun dialogue avec un traceur, aucun pilote. Le
 * programme qui parle au palpeur reste separe et produit un fichier que cette
 * webapp se contente d'ouvrir.
 *
 * Format : lignes `CLE=valeur`, les rayons etant donnes en centiemes de mm et
 * repartis sur 360 degres.
 */

export interface OmaShape {
  fileName: string
  /** Contour droit, en coordonnees cartesiennes millimetriques. */
  right: Array<[number, number]>
  /** Contour gauche. */
  left: Array<[number, number]>
  /** Cote A : largeur boxing. */
  a?: number
  /** Cote B : hauteur boxing. */
  b?: number
  /** Pont / DBL. */
  dbl?: number
  /** Diametre effectif : plus grande diagonale du calibre. */
  ed?: number
  circumference?: number
  frameBrand?: string
  frameModel?: string
  /** Toutes les cles brutes, pour ne rien perdre du fichier d'origine. */
  raw: Record<string, string>
}

const toNumbers = (value: string): number[] =>
  value
    .split(/[;,\s]+/)
    .filter((token) => token.length > 0)
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v))

/** Rayons polaires en centiemes de mm -> points cartesiens en mm. */
function radiiToPoints(radii: number[]): Array<[number, number]> {
  const n = radii.length
  if (!n) return []
  return radii.map((r, i) => {
    const angle = (2 * Math.PI * i) / n
    const mm = r / 100
    return [Math.round(mm * Math.cos(angle) * 100) / 100, Math.round(mm * Math.sin(angle) * 100) / 100] as [
      number,
      number,
    ]
  })
}

function boxing(points: Array<[number, number]>) {
  if (!points.length) return {}
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let maxR = 0
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    const r = Math.hypot(x, y)
    if (r > maxR) maxR = r
  }
  return {
    a: Math.round((maxX - minX) * 10) / 10,
    b: Math.round((maxY - minY) * 10) / 10,
    ed: Math.round(maxR * 2 * 10) / 10,
  }
}

export function parseOma(text: string, fileName = 'forme.oma'): OmaShape {
  const raw: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('//')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim().toUpperCase()
    const value = trimmed.slice(eq + 1).trim()
    raw[key] = raw[key] ? `${raw[key]};${value}` : value
  }

  const right = radiiToPoints(toNumbers(raw['R'] ?? raw['TRCFMT_R'] ?? ''))
  const left = radiiToPoints(toNumbers(raw['L'] ?? raw['TRCFMT_L'] ?? ''))
  const source = right.length ? right : left
  const box = boxing(source)

  const numeric = (key: string): number | undefined => {
    const v = raw[key]
    if (!v) return undefined
    const n = Number(v.split(';')[0])
    return Number.isFinite(n) ? n : undefined
  }

  const hbox = numeric('HBOX')
  const vbox = numeric('VBOX')

  return {
    fileName,
    right,
    left,
    a: hbox ?? box.a,
    b: vbox ?? box.b,
    dbl: numeric('DBL'),
    ed: numeric('FED') ?? box.ed,
    circumference: numeric('CIRC'),
    frameBrand: raw['FRAM'] ?? raw['_FRAM'],
    frameModel: raw['MODEL'] ?? raw['_MODEL'],
    raw,
  }
}

/** Trace SVG normalise du contour, pour l'apercu navigateur. */
export function shapeToSvgPath(points: Array<[number, number]>): string {
  if (points.length < 3) return ''
  return (
    points
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${(-y).toFixed(2)}`)
      .join(' ') + ' Z'
  )
}

/** Formes generiques proposees quand aucun fichier n'est disponible. */
export type GenericShapeId = 'ronde' | 'ovale' | 'rectangle' | 'papillon' | 'pantos' | 'carree'

export const GENERIC_SHAPES: Array<{ id: GenericShapeId; label: string; ratio: number; squareness: number }> = [
  { id: 'ronde', label: 'Ronde', ratio: 1, squareness: 2 },
  { id: 'ovale', label: 'Ovale', ratio: 0.78, squareness: 2 },
  { id: 'pantos', label: 'Pantos', ratio: 0.82, squareness: 2.4 },
  { id: 'rectangle', label: 'Rectangle', ratio: 0.62, squareness: 4 },
  { id: 'carree', label: 'Carrée', ratio: 0.85, squareness: 5 },
  { id: 'papillon', label: 'Papillon', ratio: 0.7, squareness: 3 },
]

/** Superellipse : approximation correcte d'un calibre sans fichier de forme. */
export function genericShapePoints(shape: GenericShapeId, a = 52, b?: number): Array<[number, number]> {
  const def = GENERIC_SHAPES.find((s) => s.id === shape) ?? GENERIC_SHAPES[1]
  const height = b ?? a * def.ratio
  const n = def.squareness
  const points: Array<[number, number]> = []
  for (let i = 0; i < 180; i++) {
    const t = (2 * Math.PI * i) / 180
    const c = Math.cos(t)
    const s = Math.sin(t)
    const x = (Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * a) / 2
    const y = (Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * height) / 2
    points.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100])
  }
  return points
}
