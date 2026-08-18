/**
 * Recommandation.
 *
 * Regle absolue : sans donnees, aucune recommandation. Le logiciel ne dit
 * jamais « progressif recommandé » a un enfant de cinq ans myope. Tant que
 * l'age et la correction ne sont pas connus, on reste en exploration libre et
 * l'opticien choisit ce qu'il veut.
 */

import type { LensDesign } from './types'
import {
  additionOf,
  anisometropia,
  maxAbsCylinder,
  maxAbsPower,
  type Prescription,
} from './prescription'
import type { SalesFamily } from './classify'

export interface ClientProfile {
  firstName: string
  lastName: string
  /** Age en annees. Facultatif comme tout le reste. */
  age: number | null
  needs: string[]
  notes?: string
}

export const NEED_OPTIONS = [
  { id: 'ecran', label: 'Écrans et bureau', icon: '▤' },
  { id: 'conduite', label: 'Conduite', icon: '◍' },
  { id: 'lecture', label: 'Lecture prolongée', icon: '❧' },
  { id: 'exterieur', label: 'Vie en extérieur', icon: '☀' },
  { id: 'sport', label: 'Sport', icon: '➷' },
  { id: 'sensible', label: 'Yeux sensibles à la lumière', icon: '◐' },
  { id: 'esthetique', label: 'Verres les plus fins possible', icon: '◇' },
  { id: 'budget', label: 'Budget maîtrisé', icon: '⌾' },
] as const

export type RecommendationConfidence = 'aucune' | 'indicative' | 'solide'

export interface Recommendation {
  confidence: RecommendationConfidence
  /** Famille conseillee, uniquement si la confiance le permet. */
  family?: SalesFamily
  design?: LensDesign
  /** Indices conseilles, du plus pertinent au moins pertinent. */
  suggestedIndexes: number[]
  /** Traitements a mettre en avant, par mot-cle metier. */
  highlights: Array<'antireflet' | 'lumiere_bleue' | 'photochromique' | 'polarisant' | 'durci' | 'amincissement'>
  /** Phrases affichables au client, deja formulees. */
  arguments: string[]
  /** Ce qui manque pour aller plus loin. */
  missing: string[]
}

/**
 * Indice conseille selon la puissance la plus forte. Table volontairement
 * prudente : elle sert a expliquer, pas a forcer la vente.
 */
export function suggestIndexes(maxPower: number | null): number[] {
  if (maxPower == null) return []
  const p = Math.abs(maxPower)
  if (p < 2) return [1.5, 1.6]
  if (p < 4) return [1.6, 1.5, 1.67]
  if (p < 6) return [1.6, 1.67]
  if (p < 8) return [1.67, 1.74]
  return [1.74, 1.67]
}

export function recommend(profile: ClientProfile, rx: Prescription): Recommendation {
  const missing: string[] = []
  const args: string[] = []
  const highlights: Recommendation['highlights'] = []

  const addition = additionOf(rx)
  const power = maxAbsPower(rx)
  const cylinder = maxAbsCylinder(rx)
  const aniso = anisometropia(rx)
  const age = profile.age

  if (age == null) missing.push('l’âge')
  if (power == null && addition == null) missing.push('la correction')

  if (power == null && addition == null) {
    return {
      confidence: 'aucune',
      suggestedIndexes: [],
      highlights: [],
      arguments: [],
      missing,
    }
  }

  let design: LensDesign | undefined
  let family: SalesFamily | undefined

  if (addition != null && addition > 0) {
    design = 'progressif'
    family = 'progressif'
    args.push(
      `L’ordonnance comporte une addition de ${addition.toFixed(2)}, c’est-à-dire un besoin en vision de près distinct de la vision de loin.`,
    )
    if (profile.needs.includes('ecran')) {
      args.push('Un second équipement dégressif bureau élargit nettement le champ sur écran.')
    }
  } else if (age != null && age < 16) {
    design = 'unifocal'
    family = 'unifocal'
    args.push('Équipement enfant : priorité à la résistance aux chocs et à la légèreté.')
    highlights.push('durci')
  } else {
    design = 'unifocal'
    family = 'unifocal'
  }

  const suggestedIndexes = suggestIndexes(power)
  if (power != null && Math.abs(power) >= 4) {
    highlights.push('amincissement')
    args.push(
      `Avec ${power > 0 ? '+' : ''}${power.toFixed(2)} dioptries, l’épaisseur du verre devient visible : l’amincissement change réellement le rendu sur la monture.`,
    )
  }
  if (cylinder != null && Math.abs(cylinder) >= 2) {
    args.push(
      `L’astigmatisme de ${Math.abs(cylinder).toFixed(2)} demande un verre bien centré : la prise de mesures est déterminante.`,
    )
  }
  if (aniso != null && aniso >= 2) {
    args.push(
      `Écart de ${aniso.toFixed(2)} dioptries entre les deux yeux : un indice adapté par œil équilibre l’épaisseur et le poids.`,
    )
  }
  if (profile.needs.includes('ecran')) highlights.push('lumiere_bleue')
  if (profile.needs.includes('conduite')) highlights.push('antireflet')
  if (profile.needs.includes('exterieur') || profile.needs.includes('sensible')) {
    highlights.push('photochromique')
  }
  if (profile.needs.includes('exterieur')) highlights.push('polarisant')
  if (profile.needs.includes('sport')) highlights.push('durci')
  if (!highlights.includes('antireflet')) highlights.push('antireflet')

  const confidence: RecommendationConfidence =
    age != null && (power != null || addition != null) ? 'solide' : 'indicative'

  if (confidence === 'indicative') {
    args.unshift('Recommandation partielle : complétez le dossier pour l’affiner.')
  }

  return { confidence, family, design, suggestedIndexes, highlights, arguments: args, missing }
}

/** Phrase affichee quand on ne sait rien : honnete, jamais commerciale. */
export const FREE_EXPLORATION_MESSAGE =
  'Aucune recommandation automatique : le dossier ne contient pas encore assez d’informations. Vous restez libre de composer l’équipement.'
