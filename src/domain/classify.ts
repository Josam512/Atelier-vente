/**
 * Traduction du catalogue fournisseur vers les categories commerciales du
 * magasin. C'est cette couche qui permet a l'opticien de raisonner en
 * « -12 % sur les progressifs » sans jamais toucher aux donnees EDI.
 */

import type { LensProduct, Supplement, Tier } from './types'
import type { PriceCategory } from './pricing'

export function categoryOf(p: LensProduct): PriceCategory {
  if (p.design === 'afocal') return 'afocal'
  if (p.solarCategory && p.solarCategory >= 2) return 'solaire'
  if (p.polarized) return 'solaire'
  if (p.design === 'progressif') return p.officeUse ? 'degressif' : 'progressif'
  if (p.design === 'degressif') return 'degressif'
  if (p.design === 'bifocal') return 'bifocal'
  return p.fabrication === 'stock' ? 'unifocal_stock' : 'unifocal_rx'
}

export function categoryOfSupplement(s: Supplement): PriceCategory {
  if (s.kind === 'teinte') return 'teinte'
  if (s.kind === 'traitement') return 'traitement'
  return 'prestation'
}

/**
 * Sous-categorie commerciale : la maille la plus fine des remises labo
 * (« progressifs premium -15 % »).
 */
export function subCategoryOf(p: LensProduct): string {
  const tier = tierOf(p)
  const index = p.index ? p.index.toFixed(2) : 'na'
  return `${tier}_${index}`
}

/**
 * Niveau de gamme deduit du couple indice / traitement. Sert au comparateur
 * Essentiel / Confort / Premium montre au client.
 */
export function tierOf(p: LensProduct): Tier {
  const coating = p.coatingCode ?? ''
  const premiumCoating = ['GL+', 'GUV', 'BLS', 'BLZ', 'ACH', 'GLX', 'AFG'].includes(coating)
  const midCoating = ['HMC', 'MC', 'GLM', 'SUN'].includes(coating)
  const index = p.index ?? 1.5

  let score = 0
  if (premiumCoating) score += 2
  else if (midCoating) score += 1
  if (index >= 1.67) score += 2
  else if (index >= 1.6) score += 1
  if (p.photochromic) score += 1
  if (p.polarized) score += 1
  if (p.corridor && p.corridor >= 13) score += 1

  if (score >= 4) return 'premium'
  if (score >= 2) return 'confort'
  return 'essentiel'
}

export const TIER_LABELS: Record<Tier, string> = {
  essentiel: 'Essentiel',
  confort: 'Confort',
  premium: 'Premium',
}

export const TIER_PITCH: Record<Tier, string> = {
  essentiel: 'L’équipement juste et efficace.',
  confort: 'Le meilleur rapport confort / budget.',
  premium: 'Le maximum de confort, de finesse et de transparence.',
}

/** Familles de parcours proposees en page d'accueil. */
export type SalesFamily = 'unifocal' | 'progressif' | 'bureau' | 'solaire' | 'specifique'

export const SALES_FAMILY_LABELS: Record<SalesFamily, string> = {
  unifocal: 'Unifocal',
  progressif: 'Progressif',
  bureau: 'Bureau & dégressif',
  solaire: 'Solaire',
  specifique: 'Équipement spécifique',
}

export function familyOf(p: LensProduct): SalesFamily {
  if (p.officeUse) return 'bureau'
  if (p.solarCategory && p.solarCategory >= 2) return 'solaire'
  if (p.polarized) return 'solaire'
  if (p.design === 'progressif') return 'progressif'
  if (p.design === 'unifocal') return 'unifocal'
  return 'specifique'
}

/** Indices proposes a la vente, 1.74 inclus. */
export const INDEX_CHOICES = [1.5, 1.53, 1.56, 1.59, 1.6, 1.67, 1.74] as const

export const INDEX_LABELS: Record<string, string> = {
  '1.5': 'Standard 1.50',
  '1.53': 'Trivex 1.53',
  '1.56': 'Aminci 1.56',
  '1.59': 'Polycarbonate 1.59',
  '1.6': 'Aminci 1.60',
  '1.67': 'Très aminci 1.67',
  '1.74': 'Ultra aminci 1.74',
}

export const INDEX_PITCH: Record<string, string> = {
  '1.5': 'Le verre de référence, transparence maximale.',
  '1.53': 'Ultra résistant aux chocs, idéal enfant et sport.',
  '1.56': 'Un premier gain d’épaisseur, discret.',
  '1.59': 'Incassable et léger, percé et enfant.',
  '1.6': 'Nettement plus fin, le choix le plus courant.',
  '1.67': 'Très fin pour les corrections fortes.',
  '1.74': 'Le plus fin du marché, pour les corrections les plus élevées.',
}
