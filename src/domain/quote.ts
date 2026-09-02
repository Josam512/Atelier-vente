/**
 * Devis : la piece qui relie catalogue, prix et offres.
 *
 * Deux lectures d'un meme devis :
 *  - vue client  : uniquement des prix de vente TTC et des avantages,
 *  - vue vendeur : tarif fournisseur, remise, prix de revient, marge.
 * Le mode vente n'affiche jamais la seconde.
 */

import type { LensProduct, Supplement, Tier } from './types'
import {
  computePrice,
  pickPriceZone,
  type PriceCategory,
  type PricingSettings,
  type ProductOverride,
  type ScopedRules,
} from './pricing'
import { categoryOf, categoryOfSupplement, subCategoryOf, tierOf } from './classify'
import { applyOffers, type EquipmentRank, type OfferRule, type QuoteLineSnapshot } from './offers'
import type { FrameRecord } from './frames'

export type LineKind = 'verre' | 'traitement' | 'teinte' | 'prestation' | 'monture'

export interface QuoteLine {
  id: string
  equipment: EquipmentRank
  kind: LineKind
  /** Reference catalogue : productId, `${labId}:${supCode}` ou frameId. */
  refId: string
  labId: string
  label: string
  detail?: string
  category: PriceCategory
  subCategory?: string
  tier?: Tier
  index?: number
  family?: string
  supplementCode?: string
  quantity: number
  /** Tarif fournisseur HT retenu pour cette ligne. */
  listPriceHt: number | null
  manualLabel?: boolean
  /** Ajoutee par deduction — prestation technique — plutot que choisie. */
  automatic?: boolean
}

export interface QuoteEquipment {
  rank: EquipmentRank
  label: string
}

export interface Quote {
  id: string
  storeId: string
  createdAt: number
  equipments: QuoteEquipment[]
  lines: QuoteLine[]
}

export interface PricedLine extends QuoteLine {
  unitPriceTtc: number | null
  totalTtc: number | null
  unitCostHt: number | null
  marginEur: number | null
  marginPct: number | null
  missingPrice: boolean
  discountPct: number
  coefficient: number
}

export interface QuoteTotals {
  /** Total TTC avant offres. */
  grossTtc: number
  offersDiscountTtc: number
  netTtc: number
  costHt: number
  marginEur: number
  marginPct: number
  /** Lignes dont le tarif fournisseur est inconnu. */
  missingPriceCount: number
}

export interface PricedQuote {
  lines: PricedLine[]
  byEquipment: Map<EquipmentRank, PricedLine[]>
  totals: QuoteTotals
  offers: ReturnType<typeof applyOffers>
}

export interface PricingContext {
  settings: PricingSettings
  scoped: ScopedRules
  overrides: Map<string, ProductOverride>
  offers: OfferRule[]
  now: number
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** Construit une ligne verre a partir du catalogue et, si connue, de la correction. */
export function lensLine(
  product: LensProduct,
  equipment: EquipmentRank,
  rx?: { sphere: number | null; cylinder: number | null },
  quantity = 2,
): QuoteLine {
  const zone = pickPriceZone(product.priceZones, rx?.sphere ?? null, rx?.cylinder ?? null)
  return {
    id: `line_${equipment}_${product.id}`,
    equipment,
    kind: 'verre',
    refId: product.id,
    labId: product.labId,
    // Le devis porte le nom du catalogue ; la lecture en clair, deduite par
    // l'application, ne vient qu'en second. On ne renomme pas un produit
    // que le laboratoire fabrique et facture sous son propre nom.
    label: product.commercialName || product.displayName,
    detail: product.displayName,
    category: categoryOf(product),
    subCategory: subCategoryOf(product),
    tier: tierOf(product),
    index: product.index,
    family: product.family,
    quantity,
    listPriceHt: zone?.priceHt ?? product.listPriceHt ?? null,
  }
}

export function supplementLine(
  supplement: Supplement,
  equipment: EquipmentRank,
  priceHt: number | null,
  quantity = 2,
): QuoteLine {
  const kind: LineKind =
    supplement.kind === 'teinte' ? 'teinte' : supplement.kind === 'traitement' ? 'traitement' : 'prestation'
  return {
    id: `line_${equipment}_${supplement.id}`,
    equipment,
    kind,
    refId: supplement.id,
    labId: supplement.labId,
    label: supplement.label,
    category: categoryOfSupplement(supplement),
    supplementCode: supplement.code,
    quantity,
    listPriceHt: priceHt ?? supplement.defaultPriceHt ?? null,
  }
}

export function frameLine(frame: FrameRecord, equipment: EquipmentRank): QuoteLine {
  return {
    id: `line_${equipment}_${frame.id}`,
    equipment,
    kind: 'monture',
    refId: frame.id,
    labId: 'montures',
    label: `${frame.brand} ${frame.model}`,
    detail: [frame.color, frame.size].filter(Boolean).join(' · '),
    category: 'monture',
    quantity: 1,
    listPriceHt: frame.priceHt ?? null,
  }
}

export function priceQuote(quote: Quote, ctx: PricingContext): PricedQuote {
  const priced: PricedLine[] = quote.lines.map((line) => {
    const override = ctx.overrides.get(line.refId)
    const result = computePrice(
      {
        productId: line.refId,
        labId: line.labId,
        category: line.category,
        subCategory: line.subCategory,
        listPriceHt: line.listPriceHt,
        quantity: line.quantity,
      },
      ctx.settings,
      ctx.scoped,
      override,
    )
    const unitPriceTtc = result.sellingPriceTtc
    return {
      ...line,
      unitPriceTtc,
      totalTtc: unitPriceTtc == null ? null : r2(unitPriceTtc * line.quantity),
      unitCostHt: result.retainedCostHt,
      marginEur: result.marginEur == null ? null : r2(result.marginEur * line.quantity),
      marginPct: result.marginPct,
      missingPrice: result.missingPrice,
      discountPct: result.discountPct,
      coefficient: result.coefficient,
    }
  })

  const snapshot: QuoteLineSnapshot[] = priced
    .filter((l) => l.unitPriceTtc != null)
    .map((l) => ({
      lineId: l.id,
      equipment: l.equipment,
      kind: l.kind,
      productId: l.refId,
      labId: l.labId,
      category: l.category,
      tier: l.tier,
      index: l.index,
      family: l.family,
      supplementCode: l.supplementCode,
      quantity: l.quantity,
      unitPriceTtc: l.unitPriceTtc!,
    }))

  const offers = applyOffers(ctx.offers, { storeId: quote.storeId, lines: snapshot, now: ctx.now })

  const grossTtc = r2(priced.reduce((s, l) => s + (l.totalTtc ?? 0), 0))
  const costHt = r2(priced.reduce((s, l) => s + (l.unitCostHt ?? 0) * l.quantity, 0))
  const offersDiscountTtc = Math.min(grossTtc, offers.totalDiscountTtc)
  const netTtc = r2(grossTtc - offersDiscountTtc)
  const netHt = r2(netTtc / (1 + ctx.settings.vatRate / 100))
  const marginEur = r2(netHt - costHt)

  const byEquipment = new Map<EquipmentRank, PricedLine[]>()
  for (const l of priced) {
    const bucket = byEquipment.get(l.equipment) ?? []
    bucket.push(l)
    byEquipment.set(l.equipment, bucket)
  }

  return {
    lines: priced,
    byEquipment,
    offers,
    totals: {
      grossTtc,
      offersDiscountTtc,
      netTtc,
      costHt,
      marginEur,
      marginPct: netHt > 0 ? r2((marginEur / netHt) * 100) : 0,
      missingPriceCount: priced.filter((l) => l.missingPrice).length,
    },
  }
}

export function emptyQuote(storeId = 'default'): Quote {
  return {
    id: `quote_${Date.now().toString(36)}`,
    storeId,
    createdAt: Date.now(),
    equipments: [{ rank: 1, label: 'Équipement principal' }],
    lines: [],
  }
}
