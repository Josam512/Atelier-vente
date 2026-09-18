/**
 * Moteur de parcours.
 *
 * Un parcours est une suite d'etapes editables dans l'admin. Chaque etape
 * peut :
 *  - tirer ses options du catalogue EDI (indices reellement disponibles,
 *    traitements reellement compatibles, teintes reellement proposees par le
 *    laboratoire) ou d'une liste manuelle,
 *  - n'apparaitre que si une condition est remplie,
 *  - restreindre les choix suivants (SI progressif premium ALORS n'autoriser
 *    que ces indices et ces traitements).
 *
 * C'est ce mecanisme de dependances qui manquait aux versions precedentes.
 */

import type { LensDesign, LensProduct, Supplement, Tier } from './types'
import type { SalesFamily } from './classify'

export type StepSource =
  | 'famille'
  | 'gamme'
  | 'indice'
  | 'traitement'
  | 'teinte'
  | 'photochromique'
  | 'polarisant'
  | 'prestation'
  | 'manuel'

export const STEP_SOURCE_LABELS: Record<StepSource, string> = {
  famille: 'Familles de verre',
  gamme: 'Gammes du laboratoire',
  indice: 'Indices disponibles (EDI)',
  traitement: 'Traitements compatibles (EDI)',
  teinte: 'Teintes du laboratoire (EDI)',
  photochromique: 'Verres photochromiques (EDI)',
  polarisant: 'Verres polarisés (EDI)',
  prestation: 'Prestations (EDI)',
  manuel: 'Liste manuelle',
}

/** Une condition porte sur ce que le client a deja choisi. */
export interface StepCondition {
  /** Identifiant de l'etape observee. */
  stepId: string
  operator: 'est' | 'nest_pas' | 'parmi' | 'renseigne' | 'vide'
  values: string[]
}

export interface StepOption {
  id: string
  label: string
  sublabel?: string
  /** Argument commercial montre au client. */
  pitch?: string
  mediaId?: string
  /** Valeur metier : code produit, code supplement, indice... */
  value: string
  priceHintTtc?: number
  recommended?: boolean
  /** Restrictions appliquees aux etapes suivantes quand cette option est prise. */
  restricts?: Array<{ stepId: string; allowedValues: string[] }>
}

export interface JourneyStep {
  id: string
  title: string
  /** Question posee au client. */
  question: string
  helper?: string
  source: StepSource
  /** Options figees, utilisees quand `source` vaut 'manuel'. */
  manualOptions: StepOption[]
  /** Selection multiple, typiquement pour les traitements. */
  multiple: boolean
  optional: boolean
  /** L'etape n'apparait que si toutes les conditions sont vraies. */
  conditions: StepCondition[]
  /** Rendu : grandes cartes visuelles ou liste compacte. */
  layout: 'cartes' | 'liste' | 'comparateur'
  order: number
  enabled: boolean
}

export interface Journey {
  id: string
  name: string
  labId: string
  /** Famille de vente a laquelle ce parcours repond. */
  family: SalesFamily
  description?: string
  coverMediaId?: string
  steps: JourneyStep[]
  enabled: boolean
  createdAt: number
  updatedAt: number
}

export type Answers = Record<string, string[]>

/** Une etape est visible si toutes ses conditions sont satisfaites. */
export function isStepVisible(step: JourneyStep, answers: Answers): boolean {
  if (!step.enabled) return false
  return step.conditions.every((c) => {
    const picked = answers[c.stepId] ?? []
    switch (c.operator) {
      case 'renseigne':
        return picked.length > 0
      case 'vide':
        return picked.length === 0
      case 'est':
        return picked.length === 1 && picked[0] === c.values[0]
      case 'nest_pas':
        return !picked.some((v) => c.values.includes(v))
      case 'parmi':
        return picked.some((v) => c.values.includes(v))
    }
  })
}

export function visibleSteps(journey: Journey, answers: Answers): JourneyStep[] {
  return journey.steps
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((s) => isStepVisible(s, answers))
}

/**
 * Restrictions actives : union des `restricts` portes par les options deja
 * choisies. Une etape restreinte ne montre plus que les valeurs autorisees.
 */
export function activeRestrictions(
  journey: Journey,
  answers: Answers,
  optionsByStep: Record<string, StepOption[]>,
): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {}
  for (const step of journey.steps) {
    const picked = answers[step.id] ?? []
    if (!picked.length) continue
    const options = optionsByStep[step.id] ?? step.manualOptions
    for (const value of picked) {
      const option = options.find((o) => o.value === value)
      for (const r of option?.restricts ?? []) {
        const set = out[r.stepId] ?? new Set<string>()
        for (const v of r.allowedValues) set.add(v)
        out[r.stepId] = set
      }
    }
  }
  return out
}

export interface CatalogSlice {
  products: LensProduct[]
  supplements: Supplement[]
  /** productId -> codes supplements compatibles. */
  compatibility: Map<string, Set<string>>
  /** Paires de supplements incompatibles. */
  exclusions: Set<string>
}

export interface JourneyContext {
  labId: string
  design?: LensDesign
  family?: SalesFamily
  tier?: Tier
  index?: number
  /** Codes supplements deja retenus. */
  supplementCodes: string[]
  /** Produit courant, quand il est deja identifie. */
  productId?: string
}

const exclusionKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/**
 * Produits du catalogue compatibles avec l'etat courant du parcours.
 * Tout le filtrage part des donnees fournisseur, jamais d'une liste ecrite
 * a la main dans le code.
 */
export function filterProducts(catalog: CatalogSlice, ctx: JourneyContext): LensProduct[] {
  return catalog.products.filter((p) => {
    if (p.labId !== ctx.labId) return false
    if (!p.active) return false
    // Le verre retenu, quand il l'est, restreint tout le reste. Sans cette
    // ligne, le contexte portait bien la reference choisie mais le filtre
    // l'ignorait : les traitements proposes etaient alors l'union de ceux de
    // tout le catalogue, et le meme jeu s'affichait sur n'importe quel verre.
    if (ctx.productId && p.id !== ctx.productId) return false
    if (ctx.design && p.design !== ctx.design) return false
    if (ctx.index != null && p.index !== ctx.index) return false
    if (ctx.supplementCodes.length) {
      const compat = catalog.compatibility.get(p.id)
      const embedded = p.coatingCode
      for (const code of ctx.supplementCodes) {
        if (embedded === code) continue
        if (!compat?.has(code)) return false
      }
    }
    return true
  })
}

/** Indices reellement disponibles pour l'etat courant du parcours. */
export function availableIndexes(catalog: CatalogSlice, ctx: JourneyContext): number[] {
  const set = new Set<number>()
  for (const p of filterProducts(catalog, { ...ctx, index: undefined })) {
    if (p.index != null) set.add(p.index)
  }
  return [...set].sort((a, b) => a - b)
}

/**
 * Supplements proposables : compatibles avec les produits encore possibles et
 * non exclus par un supplement deja retenu.
 */
export function availableSupplements(
  catalog: CatalogSlice,
  ctx: JourneyContext,
  kind?: Supplement['kind'],
): Supplement[] {
  const products = filterProducts(catalog, ctx)
  if (!products.length) return []
  const allowed = new Set<string>()
  for (const p of products) {
    const compat = catalog.compatibility.get(p.id)
    if (!compat) continue
    for (const code of compat) allowed.add(code)
  }
  return catalog.supplements.filter((s) => {
    if (s.labId !== ctx.labId || !s.active) return false
    if (kind && s.kind !== kind) return false
    if (!allowed.has(s.code)) return false
    for (const picked of ctx.supplementCodes) {
      if (picked === s.code) continue
      if (catalog.exclusions.has(exclusionKey(picked, s.code))) return false
    }
    return true
  })
}

export function areSupplementsCompatible(catalog: CatalogSlice, a: string, b: string): boolean {
  return !catalog.exclusions.has(exclusionKey(a, b))
}

export function newStep(partial: Partial<JourneyStep> = {}): JourneyStep {
  return {
    id: `step_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    title: 'Nouvelle étape',
    question: 'Que souhaitez-vous proposer ?',
    source: 'manuel',
    manualOptions: [],
    multiple: false,
    optional: true,
    conditions: [],
    layout: 'cartes',
    order: 99,
    enabled: true,
    ...partial,
  }
}

export function newJourney(labId: string, family: SalesFamily, name: string): Journey {
  const now = Date.now()
  return {
    id: `journey_${now.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    name,
    labId,
    family,
    steps: [],
    enabled: true,
    createdAt: now,
    updatedAt: now,
  }
}
