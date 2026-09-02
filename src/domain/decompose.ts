/**
 * Décomposition des prix.
 *
 * Les verriers ne vendent pas un verre nu puis des options : ils publient une
 * référence par combinaison. « Autograph III 1.67 Glacier+ UV » est un seul
 * article, à un seul tarif. Impossible, en l'état, de dire au client ce que
 * coûte l'amincissement ou l'antireflet — ni de les tarifer séparément.
 *
 * Ce module reconstitue la décomposition à partir du catalogue lui-même. Au
 * sein d'une même gamme, deux références qui ne diffèrent que par l'indice
 * donnent le prix de l'amincissement ; deux qui ne diffèrent que par le
 * traitement donnent le prix du traitement. En croisant toutes les paires
 * comparables, on obtient un supplément par composant, avec sa dispersion —
 * qui dit si le fournisseur est régulier ou non.
 *
 * Chaque composant reste ensuite modifiable individuellement par l'opticien.
 */

import type { LensDesign, LensProduct } from './types'

export type ComponentKind =
  | 'indice'
  | 'traitement'
  | 'photochromique'
  | 'polarisant'
  | 'teinte'

export const COMPONENT_LABELS: Record<ComponentKind, string> = {
  indice: 'Amincissement',
  traitement: 'Traitement',
  photochromique: 'Photochromique',
  polarisant: 'Polarisant',
  teinte: 'Teinte solaire',
}

export interface PriceComponent {
  kind: ComponentKind
  /** Valeur du composant : « 1.67 », « GUV »… */
  key: string
  label: string
  /** Supplément HT déduit du catalogue, par rapport à la référence de base. */
  supplementHt: number
  /** Nombre de comparaisons qui ont servi à l'établir. */
  samples: number
  /** Écart entre la comparaison la plus basse et la plus haute. */
  spread: number
  /**
   * Faux quand le catalogue ne permet pas de conclure : supplément négatif, ou
   * dispersion supérieure au supplément lui-même. L'écran le signale et
   * l'opticien tranche.
   */
  reliable: boolean
}

export interface FamilyBreakdown {
  id: string
  labId: string
  family: string
  design: LensDesign
  /** Référence de base : l'indice le plus bas, le traitement le plus simple. */
  baseIndex: number | null
  baseCoating: string | null
  baseLabel: string
  /** Prix du verre nu, hors amincissement et hors traitement. */
  basePriceHt: number
  components: PriceComponent[]
  productCount: number
}

interface Variant {
  index: number | null
  coating: string
  photochromic: boolean
  polarized: boolean
  tinted: boolean
  priceHt: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Clé d'un verre indépendamment du composant qu'on isole. */
const variantKey = (v: Variant, ignore: ComponentKind): string =>
  [
    ignore === 'indice' ? '*' : v.index,
    ignore === 'traitement' ? '*' : v.coating,
    ignore === 'photochromique' ? '*' : v.photochromic,
    ignore === 'polarisant' ? '*' : v.polarized,
    ignore === 'teinte' ? '*' : v.tinted,
  ].join('|')

/**
 * Supplément d'un composant : médiane des écarts entre paires de références
 * qui ne diffèrent que par lui. Sans paire comparable, on ne conclut pas.
 */
function deriveComponent(
  variants: Variant[],
  kind: ComponentKind,
  valueOf: (v: Variant) => string,
  baseValue: string,
  label: string,
  targetValue: string,
): PriceComponent | null {
  const byContext = new Map<string, Map<string, number[]>>()
  for (const v of variants) {
    const context = variantKey(v, kind)
    const bucket = byContext.get(context) ?? new Map<string, number[]>()
    const prices = bucket.get(valueOf(v)) ?? []
    prices.push(v.priceHt)
    bucket.set(valueOf(v), prices)
    byContext.set(context, bucket)
  }

  const deltas: number[] = []
  for (const bucket of byContext.values()) {
    const base = bucket.get(baseValue)
    const target = bucket.get(targetValue)
    if (!base?.length || !target?.length) continue
    deltas.push(median(target) - median(base))
  }

  if (!deltas.length) return null
  const supplementHt = round2(median(deltas))
  const spread = round2(Math.max(...deltas) - Math.min(...deltas))
  return {
    kind,
    key: targetValue,
    label,
    supplementHt,
    samples: deltas.length,
    spread,
    reliable: supplementHt >= 0 && (supplementHt === 0 || spread <= Math.abs(supplementHt)),
  }
}

const INDEX_LABEL = (index: string) => `Indice ${index}`

/** Décompose une gamme en verre nu et suppléments. */
export function decomposeFamily(products: LensProduct[]): FamilyBreakdown | null {
  const priced = products.filter((p) => p.listPriceHt != null)
  if (priced.length < 2) return null

  const first = priced[0]
  const variants: Variant[] = priced.map((p) => ({
    index: p.index ?? null,
    coating: p.coatingCode ?? '—',
    photochromic: p.photochromic,
    polarized: p.polarized,
    tinted: (p.solarCategory ?? 0) > 0 && !p.photochromic && !p.polarized,
    priceHt: p.listPriceHt!,
  }))

  // La base est le verre le plus simple réellement présent au catalogue.
  const indices = [...new Set(variants.map((v) => v.index).filter((i): i is number => i != null))]
  const baseIndex = indices.length ? Math.min(...indices) : null

  const plainVariants = variants.filter(
    (v) => !v.photochromic && !v.polarized && !v.tinted && (baseIndex == null || v.index === baseIndex),
  )
  const pool = plainVariants.length ? plainVariants : variants

  // Le traitement de base est celui dont le tarif *médian* est le plus bas.
  // Retenir la seule ligne la moins chère fausse tout : un traitement peut
  // avoir une référence d'appel bon marché et rester cher en moyenne, ce qui
  // ferait ressortir tous les autres avec un supplément négatif.
  const byCoating = new Map<string, number[]>()
  for (const v of pool) {
    const prices = byCoating.get(v.coating) ?? []
    prices.push(v.priceHt)
    byCoating.set(v.coating, prices)
  }
  let baseCoating = '—'
  let basePriceHt = 0
  let lowest = Number.POSITIVE_INFINITY
  for (const [coating, prices] of byCoating) {
    const value = median(prices)
    if (value < lowest) {
      lowest = value
      baseCoating = coating
      basePriceHt = round2(value)
    }
  }
  if (!Number.isFinite(lowest)) basePriceHt = round2(median(pool.map((v) => v.priceHt)))

  const components: PriceComponent[] = []

  for (const index of indices.filter((i) => i !== baseIndex).sort((a, b) => a - b)) {
    const component = deriveComponent(
      variants,
      'indice',
      (v) => String(v.index),
      String(baseIndex),
      INDEX_LABEL(String(index)),
      String(index),
    )
    if (component) components.push(component)
  }

  const coatings = [...new Set(variants.map((v) => v.coating))].filter((c) => c !== baseCoating)
  for (const coating of coatings.sort()) {
    const label =
      priced.find((p) => (p.coatingCode ?? '—') === coating)?.coatingGloss ??
      (coating === '—' ? 'Traitement non identifié' : coating)
    const component = deriveComponent(variants, 'traitement', (v) => v.coating, baseCoating, label, coating)
    if (component) components.push(component)
  }

  for (const [kind, valueOf, label] of [
    ['photochromique', (v: Variant) => String(v.photochromic), 'Verre photochromique'],
    ['polarisant', (v: Variant) => String(v.polarized), 'Verre polarisant'],
    ['teinte', (v: Variant) => String(v.tinted), 'Teinte solaire'],
  ] as const) {
    const component = deriveComponent(variants, kind, valueOf, 'false', label, 'true')
    if (component) components.push(component)
  }

  return {
    id: `${first.labId}|${first.family ?? '—'}|${first.design}`,
    labId: first.labId,
    family: first.family ?? '—',
    design: first.design,
    baseIndex,
    baseCoating: baseCoating === '—' ? null : baseCoating,
    baseLabel:
      priced.find((p) => (p.coatingCode ?? '—') === baseCoating)?.coatingGloss ?? 'Sans traitement',
    basePriceHt,
    components,
    productCount: priced.length,
  }
}

/** Décompose toutes les gammes d'un catalogue. */
export function decomposeCatalog(products: LensProduct[]): FamilyBreakdown[] {
  const groups = new Map<string, LensProduct[]>()
  for (const p of products) {
    const key = `${p.labId}|${p.family ?? '—'}|${p.design}`
    const bucket = groups.get(key) ?? []
    bucket.push(p)
    groups.set(key, bucket)
  }
  const out: FamilyBreakdown[] = []
  for (const bucket of groups.values()) {
    const breakdown = decomposeFamily(bucket)
    if (breakdown) out.push(breakdown)
  }
  return out.sort(
    (a, b) => b.productCount - a.productCount || a.family.localeCompare(b.family, 'fr'),
  )
}

/** Composants retenus pour un verre donné, prêts à être chiffrés séparément. */
export function componentsFor(
  breakdown: FamilyBreakdown,
  product: LensProduct,
): PriceComponent[] {
  const wanted: Array<[ComponentKind, string]> = []
  if (product.index != null && product.index !== breakdown.baseIndex) {
    wanted.push(['indice', String(product.index)])
  }
  const coating = product.coatingCode ?? '—'
  if (coating !== (breakdown.baseCoating ?? '—')) wanted.push(['traitement', coating])
  if (product.photochromic) wanted.push(['photochromique', 'true'])
  if (product.polarized) wanted.push(['polarisant', 'true'])
  if ((product.solarCategory ?? 0) > 0 && !product.photochromic && !product.polarized) {
    wanted.push(['teinte', 'true'])
  }
  return wanted
    .map(([kind, key]) => breakdown.components.find((c) => c.kind === kind && c.key === key))
    .filter((c): c is PriceComponent => c != null)
}

/* ------------------------------------------------------------------ */
/* Répartition inverse                                                 */
/* ------------------------------------------------------------------ */

/**
 * L'opticien raisonne souvent à l'envers : il sait à quel prix il veut vendre
 * l'équipement complet, et cherche comment le présenter au client. Répartir ce
 * prix au hasard entre verre, amincissement et traitement donne des lignes
 * absurdes — un antireflet à 4 € à côté d'un verre à 300 €.
 *
 * Ces stratégies partent des proportions réelles du catalogue, puis déplacent
 * la valeur selon ce que l'opticien veut mettre en avant. Le total tombe
 * toujours juste au centime.
 */

export type AllocationStrategyId =
  | 'proportionnelle'
  | 'verre'
  | 'traitement'
  | 'amincissement'
  | 'traitement_offert'

export const ALLOCATION_STRATEGIES: Array<{
  id: AllocationStrategyId
  label: string
  description: string
}> = [
  {
    id: 'proportionnelle',
    label: 'Fidèle au catalogue',
    description: 'Chaque poste garde le poids qu’il a réellement chez le fournisseur.',
  },
  {
    id: 'verre',
    label: 'Mettre le verre en avant',
    description: 'La valeur va au verre : les options paraissent accessibles.',
  },
  {
    id: 'traitement',
    label: 'Mettre le traitement en avant',
    description: 'Le traitement porte la valeur : utile pour justifier un antireflet premium.',
  },
  {
    id: 'amincissement',
    label: 'Mettre l’amincissement en avant',
    description: 'L’amincissement porte la valeur : parlant sur les fortes corrections.',
  },
  {
    id: 'traitement_offert',
    label: 'Traitement offert',
    description: 'Le traitement est affiché à zéro, sa valeur est reportée sur le verre.',
  },
]

export interface AllocationLine {
  kind: ComponentKind | 'verre'
  label: string
  /** Prix de vente attribué à ce poste, toutes taxes comprises. */
  priceTtc: number
  /** Part du total, en pourcentage. */
  share: number
}

export interface AllocationInput {
  /** Prix de vente visé pour l'équipement complet, TTC. */
  targetTtc: number
  /** Prix de revient du verre nu. */
  baseCostHt: number
  /** Composants retenus, avec leur supplément de revient. */
  components: Array<Pick<PriceComponent, 'kind' | 'label' | 'supplementHt'>>
}

const WEIGHTS: Record<AllocationStrategyId, (kind: ComponentKind | 'verre') => number> = {
  proportionnelle: () => 1,
  verre: (kind) => (kind === 'verre' ? 2.2 : 0.6),
  traitement: (kind) => (kind === 'traitement' ? 2.4 : kind === 'verre' ? 0.8 : 0.9),
  amincissement: (kind) => (kind === 'indice' ? 2.4 : kind === 'verre' ? 0.8 : 0.9),
  traitement_offert: (kind) => (kind === 'traitement' ? 0 : kind === 'verre' ? 1.8 : 1),
}

/** Répartit un prix de vente cible entre les postes d'un équipement. */
export function allocatePrice(
  input: AllocationInput,
  strategy: AllocationStrategyId,
): AllocationLine[] {
  const target = Math.max(0, round2(input.targetTtc))
  const weightOf = WEIGHTS[strategy]

  const parts: Array<{ kind: ComponentKind | 'verre'; label: string; base: number }> = [
    { kind: 'verre', label: 'Verre', base: Math.max(0, input.baseCostHt) },
    ...input.components.map((c) => ({
      kind: c.kind,
      label: c.label,
      // Un supplément négatif ou nul ne peut pas porter de valeur.
      base: Math.max(0, c.supplementHt),
    })),
  ]

  const weighted = parts.map((p) => ({ ...p, weight: p.base * weightOf(p.kind) }))
  const total = weighted.reduce((sum, p) => sum + p.weight, 0)

  if (total <= 0) {
    // Aucun repère de coût : on met tout sur le verre plutôt que d'inventer.
    return [{ kind: 'verre', label: 'Verre', priceTtc: target, share: 100 }]
  }

  const lines: AllocationLine[] = weighted.map((p) => ({
    kind: p.kind,
    label: p.label,
    priceTtc: round2((target * p.weight) / total),
    share: Math.round((p.weight / total) * 100),
  }))

  // L'arrondi se rattrape sur le poste le plus lourd : le total doit tomber juste.
  const drift = round2(target - lines.reduce((sum, l) => sum + l.priceTtc, 0))
  if (drift !== 0) {
    const heaviest = lines.reduce((a, b) => (b.priceTtc > a.priceTtc ? b : a))
    heaviest.priceTtc = round2(heaviest.priceTtc + drift)
  }

  return lines
}
