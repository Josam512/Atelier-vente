/**
 * Moteur de prix.
 *
 * Cascade, du plus general au plus precis. Le niveau le plus precis gagne
 * toujours, et un prix de revient force court-circuite tout le calcul de
 * remise. Rien ici ne touche aux donnees fournisseur : les reglages sont
 * stockes a part et survivent aux reimports EDI.
 *
 *   tarif EDI HT
 *     -> remise globale
 *     -> remise laboratoire
 *     -> remise categorie
 *     -> remise sous-categorie
 *     -> remise produit
 *   = prix de revient calcule
 *     -> prix de revient force (override manuel)
 *   = prix de revient retenu
 *     -> coefficient global / laboratoire / categorie / produit
 *     -> arrondi commercial
 *   = prix de vente HT -> TVA -> prix de vente TTC
 */

export type PriceCategory =
  | 'unifocal_stock'
  | 'unifocal_rx'
  | 'progressif'
  | 'degressif'
  | 'bifocal'
  | 'solaire'
  | 'afocal'
  | 'traitement'
  | 'teinte'
  | 'prestation'
  | 'monture'
  | 'autre'

export const PRICE_CATEGORY_LABELS: Record<PriceCategory, string> = {
  unifocal_stock: 'Unifocal stock',
  unifocal_rx: 'Unifocal RX',
  progressif: 'Progressif',
  degressif: 'Dégressif / bureau',
  bifocal: 'Double foyer',
  solaire: 'Solaire',
  afocal: 'Afocal',
  traitement: 'Traitement',
  teinte: 'Teinte',
  prestation: 'Prestation',
  monture: 'Monture',
  autre: 'Autre',
}

export type RoundingMode =
  | 'aucun'
  | 'entier'
  | 'x9'
  | 'x90'
  | 'multiple5'
  | 'multiple10'

export const ROUNDING_LABELS: Record<RoundingMode, string> = {
  aucun: 'Aucun arrondi',
  entier: 'Euro entier (250 €)',
  x9: 'Se terminant par 9 (249 €)',
  x90: 'Se terminant par 9,90 (249,90 €)',
  multiple5: 'Multiple de 5 €',
  multiple10: 'Multiple de 10 €',
}

/** Reglages globaux du magasin. */
export interface PricingSettings {
  vatRate: number
  globalDiscountPct: number
  globalCoefficient: number
  rounding: RoundingMode
  /** L'arrondi s'applique au prix TTC (usage courant en optique) ou au HT. */
  roundOn: 'ttc' | 'ht'
  currency: string
}

export const defaultPricingSettings = (): PricingSettings => ({
  vatRate: 20,
  globalDiscountPct: 0,
  globalCoefficient: 2.5,
  rounding: 'x90',
  roundOn: 'ttc',
  currency: 'EUR',
})

/** Reglages par laboratoire et par categorie. */
export interface ScopedRules {
  /** labId -> remise % */
  labDiscountPct: Record<string, number>
  /** labId -> coefficient */
  labCoefficient: Record<string, number>
  /** categorie -> remise % */
  categoryDiscountPct: Partial<Record<PriceCategory, number>>
  /** categorie -> coefficient */
  categoryCoefficient: Partial<Record<PriceCategory, number>>
  /** `${labId}|${categorie}|${sousCategorie}` -> remise % */
  subCategoryDiscountPct: Record<string, number>
}

export const emptyScopedRules = (): ScopedRules => ({
  labDiscountPct: {},
  labCoefficient: {},
  categoryDiscountPct: {},
  categoryCoefficient: {},
  subCategoryDiscountPct: {},
})

/** Reglage manuel attache a une reference precise. */
export interface ProductOverride {
  productId: string
  /** Remise supplementaire propre a ce verre, en %. */
  discountPct?: number
  /** Prix de revient HT force. Ignore toute remise. */
  costHtOverride?: number
  /** Coefficient propre a ce verre. */
  coefficient?: number
  /** Prix de vente TTC impose. Court-circuite le coefficient. */
  sellingPriceTtcOverride?: number
  /** Tarif EDI HT saisi a la main quand le fournisseur ne le fournit pas. */
  listPriceHtOverride?: number
  note?: string
  updatedAt: number
}

export interface PriceInput {
  productId: string
  labId: string
  category: PriceCategory
  subCategory?: string
  /** Tarif catalogue HT issu de l'EDI. `null` = non fourni par le catalogue. */
  listPriceHt: number | null
  quantity?: number
}

export type DiscountOrigin =
  | 'produit'
  | 'sous_categorie'
  | 'categorie'
  | 'laboratoire'
  | 'global'
  | 'aucune'

export type CoefficientOrigin = 'produit' | 'categorie' | 'laboratoire' | 'global'

export interface PriceResult {
  productId: string
  quantity: number
  /** Tarif fournisseur retenu (EDI ou saisi a la main). */
  listPriceHt: number | null
  listPriceIsManual: boolean
  discountPct: number
  discountOrigin: DiscountOrigin
  calculatedCostHt: number | null
  costHtOverride: number | null
  retainedCostHt: number | null
  coefficient: number
  coefficientOrigin: CoefficientOrigin
  /** Prix avant arrondi commercial. */
  rawSellingPriceHt: number | null
  sellingPriceHt: number | null
  sellingPriceTtc: number | null
  priceForced: boolean
  marginEur: number | null
  marginPct: number | null
  /** Le catalogue ne fournit pas de tarif et rien n'a ete saisi. */
  missingPrice: boolean
}

const r2 = (n: number) => Math.round(n * 100) / 100
const clampPct = (v: number) => Math.max(0, Math.min(100, v))

/** Applique l'arrondi commercial choisi par le magasin. */
export function roundPrice(value: number, mode: RoundingMode): number {
  if (!Number.isFinite(value) || value <= 0) return r2(value)
  switch (mode) {
    case 'aucun':
      return r2(value)
    case 'entier':
      return Math.round(value)
    case 'x9': {
      const base = Math.round(value)
      const lower = Math.floor(base / 10) * 10 + 9
      const candidate = lower >= base - 5 ? lower : lower + 10
      return candidate
    }
    case 'x90': {
      const floor = Math.floor(value)
      const candidate = floor - 1 + 0.9
      return r2(candidate >= value - 5 ? candidate : floor + 0.9)
    }
    case 'multiple5':
      return Math.round(value / 5) * 5
    case 'multiple10':
      return Math.round(value / 10) * 10
  }
}

/** Resout la remise applicable et son origine. */
export function resolveDiscount(
  input: PriceInput,
  settings: PricingSettings,
  scoped: ScopedRules,
  override?: ProductOverride,
): { pct: number; origin: DiscountOrigin } {
  if (override?.discountPct != null) return { pct: clampPct(override.discountPct), origin: 'produit' }
  const subKey = `${input.labId}|${input.category}|${input.subCategory ?? ''}`
  if (input.subCategory && scoped.subCategoryDiscountPct[subKey] != null) {
    return { pct: clampPct(scoped.subCategoryDiscountPct[subKey]), origin: 'sous_categorie' }
  }
  const cat = scoped.categoryDiscountPct[input.category]
  if (cat != null) return { pct: clampPct(cat), origin: 'categorie' }
  const lab = scoped.labDiscountPct[input.labId]
  if (lab != null) return { pct: clampPct(lab), origin: 'laboratoire' }
  if (settings.globalDiscountPct) return { pct: clampPct(settings.globalDiscountPct), origin: 'global' }
  return { pct: 0, origin: 'aucune' }
}

/** Resout le coefficient multiplicateur et son origine. */
export function resolveCoefficient(
  input: PriceInput,
  settings: PricingSettings,
  scoped: ScopedRules,
  override?: ProductOverride,
): { value: number; origin: CoefficientOrigin } {
  if (override?.coefficient != null && override.coefficient > 0) {
    return { value: override.coefficient, origin: 'produit' }
  }
  const cat = scoped.categoryCoefficient[input.category]
  if (cat != null && cat > 0) return { value: cat, origin: 'categorie' }
  const lab = scoped.labCoefficient[input.labId]
  if (lab != null && lab > 0) return { value: lab, origin: 'laboratoire' }
  return { value: settings.globalCoefficient || 1, origin: 'global' }
}

export function computePrice(
  input: PriceInput,
  settings: PricingSettings,
  scoped: ScopedRules,
  override?: ProductOverride,
): PriceResult {
  const quantity = input.quantity ?? 1
  const manualList = override?.listPriceHtOverride
  const listPriceHt = manualList != null ? manualList : input.listPriceHt
  const { pct: discountPct, origin: discountOrigin } = resolveDiscount(input, settings, scoped, override)
  const { value: coefficient, origin: coefficientOrigin } = resolveCoefficient(input, settings, scoped, override)

  const calculatedCostHt = listPriceHt == null ? null : r2(listPriceHt * (1 - discountPct / 100))
  const costHtOverride = override?.costHtOverride ?? null
  const retainedCostHt = costHtOverride != null ? r2(costHtOverride) : calculatedCostHt

  const vat = 1 + settings.vatRate / 100
  let sellingPriceHt: number | null = null
  let sellingPriceTtc: number | null = null
  let rawSellingPriceHt: number | null = null
  let priceForced = false

  if (override?.sellingPriceTtcOverride != null) {
    priceForced = true
    sellingPriceTtc = r2(override.sellingPriceTtcOverride)
    sellingPriceHt = r2(sellingPriceTtc / vat)
    rawSellingPriceHt = sellingPriceHt
  } else if (retainedCostHt != null) {
    rawSellingPriceHt = r2(retainedCostHt * coefficient)
    if (settings.roundOn === 'ht') {
      sellingPriceHt = roundPrice(rawSellingPriceHt, settings.rounding)
      sellingPriceTtc = r2(sellingPriceHt * vat)
    } else {
      sellingPriceTtc = roundPrice(r2(rawSellingPriceHt * vat), settings.rounding)
      sellingPriceHt = r2(sellingPriceTtc / vat)
    }
  }

  const marginEur =
    sellingPriceHt != null && retainedCostHt != null ? r2(sellingPriceHt - retainedCostHt) : null
  const marginPct =
    marginEur != null && sellingPriceHt != null && sellingPriceHt > 0
      ? r2((marginEur / sellingPriceHt) * 100)
      : null

  return {
    productId: input.productId,
    quantity,
    listPriceHt,
    listPriceIsManual: manualList != null,
    discountPct,
    discountOrigin,
    calculatedCostHt,
    costHtOverride,
    retainedCostHt,
    coefficient,
    coefficientOrigin,
    rawSellingPriceHt,
    sellingPriceHt,
    sellingPriceTtc,
    priceForced,
    marginEur,
    marginPct,
    missingPrice: listPriceHt == null && costHtOverride == null && override?.sellingPriceTtcOverride == null,
  }
}

/** Selectionne la zone tarifaire qui correspond a une puissance donnee. */
export function pickPriceZone<T extends {
  sphereMin?: number
  sphereMax?: number
  cylinderMax?: number
  priceHt: number
}>(zones: T[], sphere: number | null, cylinder: number | null): T | undefined {
  if (!zones.length) return undefined
  if (sphere == null) {
    // Sans correction connue, on retient la zone la plus frequente : la moins chere
    // des zones centrales, pour ne jamais gonfler artificiellement le devis.
    return [...zones].sort((a, b) => a.priceHt - b.priceHt)[0]
  }
  const cyl = Math.abs(cylinder ?? 0)
  const matching = zones.filter((z) => {
    const okSphere =
      (z.sphereMin == null || sphere >= z.sphereMin) && (z.sphereMax == null || sphere <= z.sphereMax)
    const okCyl = z.cylinderMax == null || cyl <= z.cylinderMax
    return okSphere && okCyl
  })
  if (matching.length) return matching.sort((a, b) => a.priceHt - b.priceHt)[0]
  // Hors plage : on retient la zone la plus chere, qui est celle des fortes puissances.
  return [...zones].sort((a, b) => b.priceHt - a.priceHt)[0]
}

export function formatMoney(value: number | null | undefined, currency = 'EUR'): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)} %`
}
