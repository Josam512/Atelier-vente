/**
 * Parseur EDI montures — format .CM.
 *
 * Structure relevée sur le catalogue Safilo France livré avec le projet
 * (`SAF_STD_FR.CM`, version `V11R18.1`, 14 939 références, 25 marques) :
 *
 *   00;3;VERSION;DATE;LIBELLE;DEVISE;;NOMBRE     en-tête
 *   01;COD;raison sociale;M                      fournisseur
 *   02;COD;distributeur;M                        distributeur
 *   31;...                                       fiche monture
 *   99;                                          fin de fichier
 *
 * Ce format est distinct de l'ALF/CV des verriers : moteur d'import séparé,
 * comme prévu dès le départ.
 */

import type { FrameRecord } from '../frames'

export interface FrameCatalogHeader {
  supplierCode: string
  supplierName: string
  label: string
  currency: string
  version: string
  generatedAt: string
  declaredCount: number
}

export interface FrameImportResult {
  header: FrameCatalogHeader
  frames: FrameRecord[]
  brands: string[]
  warnings: string[]
  counts: {
    frames: number
    withSizeA: number
    withBridge: number
    withHeightB: number
    withGtin: number
    withPrice: number
    withImage: number
    skippedLines: number
  }
}

/**
 * Emplacement des champs, qui varie d'un monturier a l'autre.
 *
 * Le format .CM laisse chaque fournisseur numeroter ses colonnes : Safilo
 * publie ses montures en `31`, Andy Brook en `30;01`, avec des positions
 * differentes. On decrit donc chaque dialecte plutot que d'en supposer un.
 */
interface FrameDialect {
  /** Type d'enregistrement portant les fiches monture. */
  record: string
  /** Position du nombre de references annonce dans l'en-tete, si fiable. */
  declaredCount?: number
  reference: number
  supplierCode?: number
  upc?: number
  gtin: number
  brand: number
  model: number
  colorLabel: number
  colorCode?: number
  /** Calibre, c'est-a-dire la cote A. */
  sizeA: number
  /** Hauteur, la cote B. Rarement fournie. */
  sizeB?: number
  bridge: number
  ed?: number
  temple?: number
  price: number
  /** Le tarif est-il exprime en centimes ? */
  priceInCents: boolean
  imageUrl?: number
}

/** Safilo et les catalogues bâtis sur le même gabarit. */
const SAFILO: FrameDialect = {
  record: '31',
  reference: 3,
  supplierCode: 4,
  upc: 7,
  declaredCount: 7,
  gtin: 8,
  brand: 10,
  model: 15,
  colorLabel: 16,
  colorCode: 17,
  sizeA: 18,
  sizeB: 19,
  bridge: 20,
  ed: 21,
  temple: 22,
  price: 41,
  priceInCents: true,
  imageUrl: 47,
}

/**
 * Enregistrement 30, tarif en euros — Andy Brook, AFM Optic et les catalogues
 * bâtis sur ce gabarit.
 *
 * Deux fournisseurs sur ce même gabarit ne remplissent pas les mêmes champs :
 * AFM renseigne la hauteur de calibre et la vignette, Andy Brook les laisse
 * vides. On lit donc les deux positions, et un champ vide reste vide sans
 * fausser la fiche.
 */
const RECORD_30: FrameDialect = {
  record: '30',
  reference: 5,
  gtin: 2,
  brand: 9,
  model: 7,
  colorLabel: 13,
  colorCode: 12,
  sizeA: 19,
  sizeB: 40,
  bridge: 20,
  temple: 21,
  price: 26,
  priceInCents: false,
  imageUrl: 54,
}

const DIALECTS = [SAFILO, RECORD_30]

/** Champs de la fiche monture `31`. */
const LEGACY = {
  reference: 3,
  supplierCode: 4,
  upc: 7,
  declaredCount: 7,
  gtin: 8,
  brand: 10,
  kind: 13,
  model: 15,
  colorLabel: 16,
  colorCode: 17,
  /** Calibre, c'est-à-dire la côte A. */
  sizeA: 18,
  /** Hauteur, la côte B. Safilo ne la renseigne pas dans ce fichier. */
  sizeB: 19,
  bridge: 20,
  /** Diamètre effectif, quand le fournisseur le fournit. */
  ed: 21,
  temple: 22,
  /** Prix public en centimes. */
  priceCents: 41,
  imageUrl: 47,
  validFrom: 52,
  validTo: 53,
} as const
void LEGACY

const num = (v: string | undefined): number | undefined => {
  if (v == null || v === '') return undefined
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

const text = (v: string | undefined): string | undefined => {
  const t = v?.trim()
  return t ? t : undefined
}

/** Reconnaît un fichier catalogue montures, quel que soit son dialecte. */
export function isFrameCatalog(sample: string): boolean {
  const lines = sample.slice(0, 6000).split(/\r?\n/).slice(0, 40)
  return lines.some((l) => /^3[01];/.test(l))
}

/** Choisit le dialecte au vu des enregistrements réellement présents. */
function detectDialect(lines: string[]): FrameDialect | null {
  const counts = new Map<string, number>()
  for (const line of lines.slice(0, 400)) {
    const record = line.split(';')[0]
    if (record) counts.set(record, (counts.get(record) ?? 0) + 1)
  }
  let best: FrameDialect | null = null
  let bestCount = 0
  for (const dialect of DIALECTS) {
    const count = counts.get(dialect.record) ?? 0
    if (count > bestCount) {
      best = dialect
      bestCount = count
    }
  }
  return best
}

/** Retire du modèle le coloris que certains fournisseurs y recopient. */
function stripColorFromModel(model?: string, colorCode?: string): string | undefined {
  if (!model || !colorCode) return model
  const trimmed = model.replace(
    new RegExp(`[\\s-]*${colorCode.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\s*$`, 'i'),
    '',
  )
  return trimmed.trim() || model
}

export function parseFrameCatalog(
  content: string,
  options: { fileName?: string } = {},
): FrameImportResult {
  const lines = content.split(/\r?\n/)
  const frames: FrameRecord[] = []
  const brands = new Set<string>()
  const warnings: string[] = []
  let skippedLines = 0

  const header: FrameCatalogHeader = {
    supplierCode: '',
    supplierName: '',
    label: options.fileName ?? 'Catalogue montures',
    currency: 'EUR',
    version: '',
    generatedAt: '',
    declaredCount: 0,
  }

  const dialect = detectDialect(lines.filter(Boolean))
  if (!dialect) {
    warnings.push("Aucune fiche monture reconnue dans ce fichier.")
    return {
      header,
      frames,
      brands: [],
      warnings,
      counts: {
        frames: 0,
        withSizeA: 0,
        withBridge: 0,
        withHeightB: 0,
        withGtin: 0,
        withPrice: 0,
        withImage: 0,
        skippedLines: lines.filter(Boolean).length,
      },
    }
  }

  const at = (f: string[], index?: number) => (index == null ? undefined : f[index])

  for (const line of lines) {
    if (!line) continue
    const f = line.split(';')
    const record = f[0]

    if (record === '00') {
      header.version = f[2] ?? ''
      header.label = text(f[4]) ?? header.label
      // Chaque monturier ordonne son en-tête à sa façon. Plutôt que de parier
      // sur une position, on retient la dernière devise reconnaissable et on
      // laisse le reste vide quand on ne sait pas le lire.
      const currency = f.filter((v) => /^(EUR|USD|GBP|CHF)$/.test(v ?? '')).pop()
      if (currency) header.currency = currency
      const generated = f.find((v) => /^\d{12,14}$/.test(v ?? ''))
      header.generatedAt = generated ?? ''
      continue
    }
    if (record === '01') {
      header.supplierCode = text(f[1]) ?? header.supplierCode
      // Le nom du fournisseur est le premier champ vraiment textuel.
      const name = f.slice(2, 8).find((v) => /[A-Za-z]{3}/.test(v ?? '') && !/^\d+$/.test(v ?? ''))
      header.supplierName = text(name) ?? header.supplierName
      if (dialect.declaredCount != null) header.declaredCount = num(f[dialect.declaredCount]) ?? 0
      continue
    }
    if (record === '02' || record === '99') continue

    if (record !== dialect.record) {
      skippedLines++
      continue
    }

    const reference = text(at(f, dialect.reference))
    const colorCode = text(at(f, dialect.colorCode))
    // Tous les monturiers ne remplissent pas le champ modèle de la même façon :
    // chez AFM, cent vingt et un modèles y portent aussi leur coloris
    // (« PO.83 M.100 »). Laisser le coloris dans le modèle ferait correspondre
    // n'importe quelle gravure portant ce coloris à ce modèle-là.
    const model = stripColorFromModel(text(at(f, dialect.model)), colorCode)
    if (!reference && !model) {
      skippedLines++
      continue
    }

    const brand = text(at(f, dialect.brand)) ?? header.supplierName ?? 'Sans marque'
    brands.add(brand)

    const price = num(at(f, dialect.price))
    const sizeA = num(at(f, dialect.sizeA))
    const temple = num(at(f, dialect.temple))

    frames.push({
      id: `frame:${(at(f, dialect.supplierCode) || reference || model || '').toLowerCase()}`,
      brand,
      collection: undefined,
      model: model ?? reference ?? '',
      reference: reference ?? '',
      color: text(at(f, dialect.colorLabel)),
      colorCode,
      size: sizeA != null ? String(sizeA) : undefined,
      a: sizeA,
      b: num(at(f, dialect.sizeB)),
      dbl: num(at(f, dialect.bridge)),
      ed: num(at(f, dialect.ed)),
      // Une branche tient entre 100 et 160 mm : au-delà, la donnée fournisseur
      // n'est pas une longueur, on ne la propage pas.
      templeLength: temple != null && temple >= 100 && temple <= 160 ? temple : undefined,
      gtin: text(at(f, dialect.gtin)) ?? text(at(f, dialect.upc)),
      material: undefined,
      mount: '',
      priceHt: price != null ? (dialect.priceInCents ? Math.round(price) / 100 : price) : undefined,
      imageUrl: text(at(f, dialect.imageUrl)),
      supplierReference: text(at(f, dialect.supplierCode)),
      shapeSource: 'aucune',
      source: 'import',
      updatedAt: Date.now(),
    })
  }

  const counts = {
    frames: frames.length,
    withSizeA: frames.filter((x) => x.a != null).length,
    withBridge: frames.filter((x) => x.dbl != null).length,
    withHeightB: frames.filter((x) => x.b != null).length,
    withGtin: frames.filter((x) => x.gtin).length,
    withPrice: frames.filter((x) => x.priceHt != null).length,
    withImage: frames.filter((x) => x.imageUrl).length,
    skippedLines,
  }

  if (counts.frames && counts.withHeightB === 0) {
    warnings.push(
      "Ce fournisseur ne déclare pas la côte B (hauteur de calibre). Les côtes A, pont et longueur de branche sont reprises ; la hauteur reste à saisir, ou à déduire d'un fichier de forme.",
    )
  }
  if (counts.frames && counts.withPrice < counts.frames) {
    warnings.push(`${counts.frames - counts.withPrice} monture(s) sans tarif fournisseur.`)
  }
  if (
    header.declaredCount &&
    counts.frames &&
    Math.abs(header.declaredCount - counts.frames) > counts.frames * 0.02
  ) {
    warnings.push(
      `L'en-tête annonce ${header.declaredCount} références, ${counts.frames} ont été lues.`,
    )
  }

  return { header, frames, brands: [...brands].sort(), warnings, counts }
}
