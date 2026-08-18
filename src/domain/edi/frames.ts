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

/** Champs de la fiche monture `31`. */
const F = {
  reference: 3,
  supplierCode: 4,
  upc: 7,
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

const num = (v: string | undefined): number | undefined => {
  if (v == null || v === '') return undefined
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

const text = (v: string | undefined): string | undefined => {
  const t = v?.trim()
  return t ? t : undefined
}

/** Reconnaît un fichier catalogue montures. */
export function isFrameCatalog(sample: string): boolean {
  const lines = sample.slice(0, 4000).split(/\r?\n/).slice(0, 30)
  return lines.some((l) => /^31;/.test(l)) || lines.some((l) => /^00;3;/.test(l))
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

  for (const line of lines) {
    if (!line) continue
    const f = line.split(';')
    const record = f[0]

    if (record === '00') {
      header.version = f[2] ?? ''
      header.generatedAt = f[3] ?? ''
      header.label = text(f[4]) ?? header.label
      header.currency = /^[A-Z]{3}$/.test(f[5] ?? '') ? f[5] : 'EUR'
      header.declaredCount = num(f[7]) ?? 0
      continue
    }
    if (record === '01') {
      header.supplierCode = f[1] ?? ''
      header.supplierName = text(f[2]) ?? ''
      continue
    }
    if (record === '02' || record === '99') continue

    if (record !== '31') {
      skippedLines++
      continue
    }

    const reference = text(f[F.reference])
    const model = text(f[F.model])
    if (!reference && !model) {
      skippedLines++
      continue
    }

    const brand = text(f[F.brand]) ?? header.supplierName ?? 'Sans marque'
    brands.add(brand)

    const priceCents = num(f[F.priceCents])
    const sizeA = num(f[F.sizeA])

    frames.push({
      id: `frame:${(f[F.supplierCode] || reference || model || '').toLowerCase()}`,
      brand,
      collection: undefined,
      model: model ?? reference ?? '',
      reference: reference ?? '',
      color: text(f[F.colorLabel]),
      colorCode: text(f[F.colorCode]),
      size: sizeA != null ? String(sizeA) : undefined,
      a: sizeA,
      b: num(f[F.sizeB]),
      dbl: num(f[F.bridge]),
      ed: num(f[F.ed]),
      templeLength: num(f[F.temple]),
      gtin: text(f[F.gtin]) ?? text(f[F.upc]),
      material: undefined,
      mount: '',
      // Le tarif fournisseur est exprimé en centimes.
      priceHt: priceCents != null ? Math.round(priceCents) / 100 : undefined,
      imageUrl: text(f[F.imageUrl]),
      supplierReference: text(f[F.supplierCode]),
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
  if (header.declaredCount && header.declaredCount !== counts.frames) {
    warnings.push(
      `L'en-tête annonce ${header.declaredCount} références, ${counts.frames} ont été lues.`,
    )
  }

  return { header, frames, brands: [...brands].sort(), warnings, counts }
}
