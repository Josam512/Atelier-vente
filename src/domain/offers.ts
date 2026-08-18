/**
 * Moteur d'offres.
 *
 * Aucune promotion n'est ecrite en dur. Une offre est une regle SI / ALORS
 * evaluee contre le devis courant, avec priorite, cumulabilite et fenetre de
 * validite. L'admin peut donc creer « Shamir + premier equipement progressif
 * premium => deuxieme paire progressive de gamme inferieure offerte » sans
 * qu'une ligne de React ne change.
 */

import type { Tier } from './types'
import type { PriceCategory } from './pricing'

export type EquipmentRank = 1 | 2 | 3

export interface QuoteLineSnapshot {
  lineId: string
  /** Numero d'equipement : 1 = paire principale, 2 = deuxieme paire. */
  equipment: EquipmentRank
  kind: 'verre' | 'traitement' | 'teinte' | 'prestation' | 'monture'
  productId: string
  labId: string
  category: PriceCategory
  tier?: Tier
  index?: number
  family?: string
  supplementCode?: string
  quantity: number
  /** Prix de vente TTC unitaire avant offre. */
  unitPriceTtc: number
}

export interface QuoteSnapshot {
  storeId: string
  lines: QuoteLineSnapshot[]
  /** Date d'evaluation, en ms. Injectee pour rendre le moteur testable. */
  now: number
}

export type ConditionOperator = 'est' | 'nest_pas' | 'parmi' | 'au_moins' | 'au_plus'

export interface OfferCondition {
  /** Laboratoires concernes. Vide = tous. */
  labIds: string[]
  /** Categories du premier equipement. Vide = toutes. */
  categories: PriceCategory[]
  /** Niveaux de gamme du premier equipement. Vide = tous. */
  tiers: Tier[]
  /** References precises. Vide = toutes. */
  productIds: string[]
  /** Familles commerciales, ex "Autograph III". Vide = toutes. */
  families: string[]
  /** Indices minimum et maximum du premier equipement. */
  minIndex?: number
  maxIndex?: number
  /** Traitements devant etre presents sur le premier equipement. */
  requiredSupplementCodes: string[]
  /** Nombre minimum d'equipements dans le devis. */
  minEquipments: number
  /** Montant TTC minimum du devis avant offre. */
  minTotalTtc?: number
  /** Magasins concernes. Vide = tous. */
  storeIds: string[]
}

export const emptyCondition = (): OfferCondition => ({
  labIds: [],
  categories: [],
  tiers: [],
  productIds: [],
  families: [],
  requiredSupplementCodes: [],
  minEquipments: 1,
  storeIds: [],
})

/** Gamme autorisee pour la deuxieme paire, relative a la premiere. */
export type RelativeTier = 'inferieure' | 'identique' | 'superieure' | 'libre' | 'liste'

export type OfferBenefit =
  | {
      type: 'deuxieme_paire'
      /** Comment la deuxieme paire est choisie. */
      relativeTier: RelativeTier
      /** Utilise quand relativeTier vaut 'liste'. */
      allowedProductIds: string[]
      allowedCategories: PriceCategory[]
      /** 0 = verres offerts, 50 = moitie prix, 100 = plein tarif. */
      lensPricePct: number
      /** Prix fixe TTC de la deuxieme paire de verres. Prioritaire sur le %. */
      lensFixedPriceTtc?: number
      /** Traitements offerts sur la deuxieme paire. */
      freeSupplementCodes: string[]
      /** Le client ne paie que le supplement de traitement. */
      supplementOnly: boolean
    }
  | { type: 'verre_offert'; quantity: number; maxUnitPriceTtc?: number }
  | { type: 'traitement_offert'; supplementCodes: string[] }
  | { type: 'supplement_seul'; supplementCodes: string[]; supplementPriceTtc: number }
  | { type: 'remise_pct'; percent: number; appliesTo: 'devis' | 'verres' | 'traitements' | 'monture' }
  | { type: 'remise_eur'; amount: number }
  | { type: 'prix_fixe'; totalTtc: number }

export interface OfferRule {
  id: string
  name: string
  /** Phrase montree au client. */
  clientLabel: string
  description?: string
  enabled: boolean
  priority: number
  stackable: boolean
  activeFrom?: string
  activeTo?: string
  when: OfferCondition
  then: OfferBenefit[]
  mediaId?: string
  createdAt: number
  updatedAt: number
}

export interface AppliedBenefit {
  benefit: OfferBenefit
  label: string
  /** Montant TTC deduit du devis. */
  discountTtc: number
  affectedLineIds: string[]
}

export interface OfferEvaluation {
  rule: OfferRule
  eligible: boolean
  /** Explication lisible : pourquoi l'offre s'applique ou non. */
  reasons: string[]
  applied: AppliedBenefit[]
  totalDiscountTtc: number
}

export interface OfferOutcome {
  evaluations: OfferEvaluation[]
  /** Offres reellement appliquees, apres arbitrage priorite / cumulabilite. */
  applied: OfferEvaluation[]
  totalDiscountTtc: number
  /** Offres eligibles mais ecartees car non cumulables. */
  discarded: OfferEvaluation[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

const TIER_ORDER: Tier[] = ['essentiel', 'confort', 'premium']

export function relativeTierTargets(base: Tier, relative: RelativeTier): Tier[] {
  const i = TIER_ORDER.indexOf(base)
  switch (relative) {
    case 'inferieure':
      return TIER_ORDER.slice(0, Math.max(i, 0))
    case 'identique':
      return [base]
    case 'superieure':
      return TIER_ORDER.slice(i + 1)
    case 'libre':
    case 'liste':
      return TIER_ORDER
  }
}

function withinDates(rule: OfferRule, now: number): boolean {
  if (rule.activeFrom && now < Date.parse(rule.activeFrom)) return false
  if (rule.activeTo && now > Date.parse(rule.activeTo) + 86_400_000 - 1) return false
  return true
}

function totalTtc(lines: QuoteLineSnapshot[]): number {
  return r2(lines.reduce((sum, l) => sum + l.unitPriceTtc * l.quantity, 0))
}

/** Evalue une regle et explique le resultat, meme quand elle ne s'applique pas. */
export function evaluateOffer(rule: OfferRule, quote: QuoteSnapshot): OfferEvaluation {
  const reasons: string[] = []
  const applied: AppliedBenefit[] = []

  if (!rule.enabled) {
    return { rule, eligible: false, reasons: ['Offre désactivée.'], applied, totalDiscountTtc: 0 }
  }
  if (!withinDates(rule, quote.now)) {
    return { rule, eligible: false, reasons: ['Hors période de validité.'], applied, totalDiscountTtc: 0 }
  }

  const c = rule.when
  if (c.storeIds.length && !c.storeIds.includes(quote.storeId)) {
    return { rule, eligible: false, reasons: ['Magasin non concerné.'], applied, totalDiscountTtc: 0 }
  }

  const first = quote.lines.filter((l) => l.equipment === 1 && l.kind === 'verre')
  const second = quote.lines.filter((l) => l.equipment === 2 && l.kind === 'verre')
  const equipments = new Set(quote.lines.map((l) => l.equipment)).size

  if (!first.length) {
    return { rule, eligible: false, reasons: ['Aucun verre sur le premier équipement.'], applied, totalDiscountTtc: 0 }
  }
  const anchor = first[0]

  if (c.labIds.length && !c.labIds.includes(anchor.labId)) {
    return { rule, eligible: false, reasons: ['Laboratoire non concerné.'], applied, totalDiscountTtc: 0 }
  }
  if (c.categories.length && !c.categories.includes(anchor.category)) {
    return { rule, eligible: false, reasons: ['Catégorie du premier équipement non concernée.'], applied, totalDiscountTtc: 0 }
  }
  if (c.tiers.length && (!anchor.tier || !c.tiers.includes(anchor.tier))) {
    return { rule, eligible: false, reasons: ['Niveau de gamme non concerné.'], applied, totalDiscountTtc: 0 }
  }
  if (c.productIds.length && !c.productIds.includes(anchor.productId)) {
    return { rule, eligible: false, reasons: ['Référence non concernée.'], applied, totalDiscountTtc: 0 }
  }
  if (c.families.length && (!anchor.family || !c.families.includes(anchor.family))) {
    return { rule, eligible: false, reasons: ['Famille de verre non concernée.'], applied, totalDiscountTtc: 0 }
  }
  if (c.minIndex != null && (anchor.index ?? 0) < c.minIndex) {
    return { rule, eligible: false, reasons: [`Indice inférieur à ${c.minIndex}.`], applied, totalDiscountTtc: 0 }
  }
  if (c.maxIndex != null && (anchor.index ?? 99) > c.maxIndex) {
    return { rule, eligible: false, reasons: [`Indice supérieur à ${c.maxIndex}.`], applied, totalDiscountTtc: 0 }
  }
  if (c.requiredSupplementCodes.length) {
    const present = new Set(
      quote.lines.filter((l) => l.equipment === 1 && l.supplementCode).map((l) => l.supplementCode!),
    )
    const missing = c.requiredSupplementCodes.filter((code) => !present.has(code))
    if (missing.length) {
      return {
        rule,
        eligible: false,
        reasons: [`Traitement requis absent : ${missing.join(', ')}.`],
        applied,
        totalDiscountTtc: 0,
      }
    }
  }
  if (equipments < c.minEquipments) {
    return {
      rule,
      eligible: false,
      reasons: [`Nécessite ${c.minEquipments} équipement(s), le devis en contient ${equipments}.`],
      applied,
      totalDiscountTtc: 0,
    }
  }
  const grandTotal = totalTtc(quote.lines)
  if (c.minTotalTtc != null && grandTotal < c.minTotalTtc) {
    return {
      rule,
      eligible: false,
      reasons: [`Devis inférieur au minimum de ${c.minTotalTtc} €.`],
      applied,
      totalDiscountTtc: 0,
    }
  }

  reasons.push('Conditions réunies.')

  for (const benefit of rule.then) {
    switch (benefit.type) {
      case 'deuxieme_paire': {
        if (!second.length) {
          reasons.push('Deuxième paire pas encore choisie : l’avantage sera appliqué dès son ajout.')
          break
        }
        const allowedTiers = relativeTierTargets(anchor.tier ?? 'essentiel', benefit.relativeTier)
        const eligibleLines = second.filter((l) => {
          if (benefit.relativeTier === 'liste') {
            const okProduct = !benefit.allowedProductIds.length || benefit.allowedProductIds.includes(l.productId)
            const okCat = !benefit.allowedCategories.length || benefit.allowedCategories.includes(l.category)
            return okProduct && okCat
          }
          return !l.tier || allowedTiers.includes(l.tier)
        })
        if (!eligibleLines.length) {
          reasons.push('La deuxième paire choisie ne rentre pas dans la gamme prévue par l’offre.')
          break
        }
        const base = totalTtc(eligibleLines)
        let due: number
        if (benefit.lensFixedPriceTtc != null) due = benefit.lensFixedPriceTtc
        else if (benefit.supplementOnly) {
          due = totalTtc(
            quote.lines.filter((l) => l.equipment === 2 && l.kind === 'traitement'),
          )
        } else due = r2((base * benefit.lensPricePct) / 100)
        const discount = Math.max(0, r2(base - due))
        applied.push({
          benefit,
          label:
            benefit.lensPricePct === 0 && benefit.lensFixedPriceTtc == null && !benefit.supplementOnly
              ? 'Verres de la deuxième paire offerts'
              : benefit.supplementOnly
                ? 'Deuxième paire : seul le traitement reste dû'
                : `Deuxième paire à ${benefit.lensFixedPriceTtc != null ? `${benefit.lensFixedPriceTtc} €` : `${benefit.lensPricePct} %`}`,
          discountTtc: discount,
          affectedLineIds: eligibleLines.map((l) => l.lineId),
        })
        if (benefit.freeSupplementCodes.length) {
          const freeLines = quote.lines.filter(
            (l) =>
              l.equipment === 2 &&
              l.supplementCode &&
              benefit.freeSupplementCodes.includes(l.supplementCode),
          )
          if (freeLines.length) {
            applied.push({
              benefit,
              label: 'Traitement offert sur la deuxième paire',
              discountTtc: totalTtc(freeLines),
              affectedLineIds: freeLines.map((l) => l.lineId),
            })
          }
        }
        break
      }
      case 'verre_offert': {
        const candidates = quote.lines
          .filter((l) => l.kind === 'verre')
          .filter((l) => benefit.maxUnitPriceTtc == null || l.unitPriceTtc <= benefit.maxUnitPriceTtc)
          .sort((a, b) => a.unitPriceTtc - b.unitPriceTtc)
          .slice(0, benefit.quantity)
        if (candidates.length) {
          applied.push({
            benefit,
            label: `${candidates.length} verre(s) offert(s)`,
            discountTtc: totalTtc(candidates),
            affectedLineIds: candidates.map((l) => l.lineId),
          })
        } else reasons.push('Aucun verre éligible au verre offert.')
        break
      }
      case 'traitement_offert': {
        const lines = quote.lines.filter(
          (l) => l.supplementCode && benefit.supplementCodes.includes(l.supplementCode),
        )
        if (lines.length) {
          applied.push({
            benefit,
            label: 'Traitement offert',
            discountTtc: totalTtc(lines),
            affectedLineIds: lines.map((l) => l.lineId),
          })
        } else reasons.push('Le traitement concerné n’est pas au devis.')
        break
      }
      case 'supplement_seul': {
        const lines = quote.lines.filter(
          (l) => l.supplementCode && benefit.supplementCodes.includes(l.supplementCode),
        )
        if (lines.length) {
          const base = totalTtc(lines)
          applied.push({
            benefit,
            label: `Traitement au tarif préférentiel de ${benefit.supplementPriceTtc} €`,
            discountTtc: Math.max(0, r2(base - benefit.supplementPriceTtc)),
            affectedLineIds: lines.map((l) => l.lineId),
          })
        }
        break
      }
      case 'remise_pct': {
        const scope = quote.lines.filter((l) => {
          if (benefit.appliesTo === 'devis') return true
          if (benefit.appliesTo === 'verres') return l.kind === 'verre'
          if (benefit.appliesTo === 'traitements') return l.kind === 'traitement' || l.kind === 'teinte'
          return l.kind === 'monture'
        })
        const base = totalTtc(scope)
        applied.push({
          benefit,
          label: `Remise de ${benefit.percent} %`,
          discountTtc: r2((base * benefit.percent) / 100),
          affectedLineIds: scope.map((l) => l.lineId),
        })
        break
      }
      case 'remise_eur': {
        applied.push({
          benefit,
          label: `Remise de ${benefit.amount} €`,
          discountTtc: Math.min(benefit.amount, grandTotal),
          affectedLineIds: quote.lines.map((l) => l.lineId),
        })
        break
      }
      case 'prix_fixe': {
        applied.push({
          benefit,
          label: `Équipement au prix fixe de ${benefit.totalTtc} €`,
          discountTtc: Math.max(0, r2(grandTotal - benefit.totalTtc)),
          affectedLineIds: quote.lines.map((l) => l.lineId),
        })
        break
      }
    }
  }

  const total = r2(applied.reduce((s, a) => s + a.discountTtc, 0))
  return { rule, eligible: applied.length > 0, reasons, applied, totalDiscountTtc: total }
}

/**
 * Applique le catalogue d'offres a un devis. Les offres non cumulables
 * s'excluent mutuellement : la plus prioritaire, puis la plus avantageuse,
 * l'emporte.
 */
export function applyOffers(rules: OfferRule[], quote: QuoteSnapshot): OfferOutcome {
  const evaluations = rules
    .map((r) => evaluateOffer(r, quote))
    .sort((a, b) => b.rule.priority - a.rule.priority || b.totalDiscountTtc - a.totalDiscountTtc)

  const applied: OfferEvaluation[] = []
  const discarded: OfferEvaluation[] = []
  let exclusiveTaken = false

  for (const e of evaluations) {
    if (!e.eligible) continue
    if (!e.rule.stackable) {
      if (exclusiveTaken || applied.length) {
        discarded.push(e)
        continue
      }
      exclusiveTaken = true
      applied.push(e)
      continue
    }
    if (exclusiveTaken) {
      discarded.push(e)
      continue
    }
    applied.push(e)
  }

  return {
    evaluations,
    applied,
    discarded,
    totalDiscountTtc: r2(applied.reduce((s, e) => s + e.totalDiscountTtc, 0)),
  }
}

export function newOffer(partial: Partial<OfferRule> = {}): OfferRule {
  const now = Date.now()
  return {
    id: `offer_${now.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    name: 'Nouvelle offre',
    clientLabel: 'Offre en cours',
    enabled: true,
    priority: 10,
    stackable: false,
    when: emptyCondition(),
    then: [],
    createdAt: now,
    updatedAt: now,
    ...partial,
  }
}
