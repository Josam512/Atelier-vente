/**
 * Catalogue montures.
 *
 * Moteur d'import distinct de celui des verres : les fournisseurs de montures
 * livrent le plus souvent un CSV ou un export tableur, avec des intitules de
 * colonnes differents d'une marque a l'autre. On detecte donc les colonnes,
 * et l'opticien peut corriger la correspondance avant de valider.
 */

export type ShapeSource = 'catalogue' | 'base_externe' | 'fichier_oma' | 'forme_generique' | 'aucune'

export interface FrameRecord {
  id: string
  brand: string
  collection?: string
  model: string
  reference: string
  color?: string
  colorCode?: string
  size?: string
  /** Cote A : largeur du calibre. */
  a?: number
  /** Cote B : hauteur du calibre. */
  b?: number
  /** Pont. */
  dbl?: number
  /** Diametre effectif. */
  ed?: number
  templeLength?: number
  gtin?: string
  material?: string
  mount?: 'cercle' | 'nylor' | 'perce' | ''
  priceHt?: number
  /** Photo fournisseur. Nécessite un accès réseau pour s'afficher. */
  imageUrl?: string
  supplierReference?: string
  mediaId?: string
  shapeSource: ShapeSource
  shapeId?: string
  source: 'import' | 'manual'
  updatedAt: number
}

/** Fournisseurs couverts par les bases de formes commerciales. */
export const SHAPE_DATABASE_VENDORS = [
  { name: 'Luxottica', confirmed: true },
  { name: 'Safilo', confirmed: true },
  { name: 'Marcolin', confirmed: true },
  { name: 'Marchon', confirmed: true },
  { name: 'Morel', confirmed: true },
  { name: 'Oakley', confirmed: true },
  { name: 'ProDesign', confirmed: true },
  { name: 'Silhouette', confirmed: true },
  { name: 'Kering Eyewear (LINDBERG, Valentino)', confirmed: true },
  { name: 'Minima', confirmed: false },
] as const

export const FRAME_COLUMN_ALIASES: Record<keyof FrameRecord | string, string[]> = {
  brand: ['marque', 'brand', 'fabricant', 'manufacturer'],
  collection: ['collection', 'gamme', 'serie'],
  model: ['modele', 'modèle', 'model', 'designation', 'libelle'],
  reference: ['reference', 'référence', 'ref', 'sku', 'code', 'article'],
  color: ['couleur', 'coloris', 'color', 'colour'],
  size: ['taille', 'size', 'calibre'],
  a: ['a', 'cote a', 'côte a', 'largeur', 'lens width', 'eye', 'calibre'],
  b: ['b', 'cote b', 'côte b', 'hauteur', 'lens height', 'height'],
  dbl: ['dbl', 'pont', 'bridge', 'nez'],
  ed: ['ed', 'diametre effectif', 'diamètre effectif', 'effective diameter'],
  templeLength: ['branche', 'temple', 'longueur branche', 'temple length'],
  gtin: ['gtin', 'ean', 'ean13', 'code barre', 'code-barres', 'barcode', 'upc'],
  material: ['matiere', 'matière', 'material'],
  mount: ['montage', 'mount', 'type monture'],
  priceHt: ['prix', 'prix ht', 'tarif', 'price', 'pa ht'],
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

export function guessColumnMapping(headers: string[]): Record<string, number> {
  const mapping: Record<string, number> = {}
  const normalized = headers.map(normalize)
  for (const [field, aliases] of Object.entries(FRAME_COLUMN_ALIASES)) {
    const idx = normalized.findIndex((h) => aliases.some((a) => h === a))
    if (idx >= 0) {
      mapping[field] = idx
      continue
    }
    const loose = normalized.findIndex((h) => aliases.some((a) => h.includes(a)))
    if (loose >= 0) mapping[field] = loose
  }
  return mapping
}

export function splitDelimited(text: string): { headers: string[]; rows: string[][]; delimiter: string } {
  const firstLine = text.split(/\r?\n/)[0] ?? ''
  const delimiter = [';', '\t', ','].sort(
    (a, b) => firstLine.split(b).length - firstLine.split(a).length,
  )[0]
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length)
  const headers = (lines[0] ?? '').split(delimiter).map((h) => h.replace(/^"|"$/g, '').trim())
  const rows = lines.slice(1).map((l) => l.split(delimiter).map((c) => c.replace(/^"|"$/g, '').trim()))
  return { headers, rows, delimiter }
}

const num = (v: string | undefined): number | undefined => {
  if (!v) return undefined
  const n = Number(v.replace(',', '.').replace(/[^\d.-]/g, ''))
  return Number.isFinite(n) ? n : undefined
}

export function buildFrames(
  rows: string[][],
  mapping: Record<string, number>,
): { frames: FrameRecord[]; skipped: number } {
  const frames: FrameRecord[] = []
  let skipped = 0
  const at = (row: string[], field: string): string | undefined => {
    const i = mapping[field]
    return i == null ? undefined : row[i]
  }
  for (const row of rows) {
    const reference = at(row, 'reference') || at(row, 'gtin')
    const model = at(row, 'model')
    if (!reference && !model) {
      skipped++
      continue
    }
    const id = `frame:${(reference ?? model ?? '').toLowerCase()}:${(at(row, 'color') ?? '').toLowerCase()}:${at(row, 'size') ?? ''}`
    frames.push({
      id,
      brand: at(row, 'brand') ?? 'Sans marque',
      collection: at(row, 'collection'),
      model: model ?? reference ?? '',
      reference: reference ?? '',
      color: at(row, 'color'),
      size: at(row, 'size'),
      a: num(at(row, 'a')),
      b: num(at(row, 'b')),
      dbl: num(at(row, 'dbl')),
      ed: num(at(row, 'ed')),
      templeLength: num(at(row, 'templeLength')),
      gtin: at(row, 'gtin'),
      material: at(row, 'material'),
      mount: '',
      priceHt: num(at(row, 'priceHt')),
      shapeSource: 'aucune',
      source: 'import',
      updatedAt: Date.now(),
    })
  }
  return { frames, skipped }
}

/** Recherche plein texte simple : marque, modele, reference, EAN. */
export function searchFrames(frames: FrameRecord[], query: string, limit = 50): FrameRecord[] {
  const q = normalize(query)
  if (!q) return frames.slice(0, limit)
  const out: FrameRecord[] = []
  for (const f of frames) {
    const hay = normalize(`${f.brand} ${f.collection ?? ''} ${f.model} ${f.reference} ${f.color ?? ''} ${f.gtin ?? ''}`)
    if (hay.includes(q)) {
      out.push(f)
      if (out.length >= limit) break
    }
  }
  return out
}
