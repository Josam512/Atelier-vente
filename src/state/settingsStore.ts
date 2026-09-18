/**
 * Reglages magasin : prix, remises, TVA, arrondis, presentation, securite.
 * Tout est persiste dans IndexedDB et survit aux reimports de catalogue.
 */

import { create } from 'zustand'
import { db, getSetting, setSetting } from '@/db/database'
import {
  defaultPricingSettings,
  emptyScopedRules,
  type PricingSettings,
  type ProductOverride,
  type ScopedRules,
} from '@/domain/pricing'
import type { CylinderMode } from '@/domain/prescription'

export interface StoreProfile {
  id: string
  name: string
  city?: string
  accentColor: string
  logoMediaId?: string
}

/**
 * Prix d'un composant fixé à la main par l'opticien.
 * Clé : `${labId}|${famille}|${design}|${kind}|${valeur}`, ou « base » pour le
 * verre nu. Ces valeurs survivent aux réimports de catalogue.
 */
export type ComponentPrices = Record<string, number>

/**
 * Etapes du choix de verre, une question par ecran.
 *
 * Le traitement antireflet et la photochromie viennent en dernier : ce sont
 * les deux seules options que le client arbitre vraiment, une fois le verre
 * et son amincissement arretes.
 */
export type LensStepId = 'famille' | 'gamme' | 'indice' | 'traitement' | 'option'

export const LENS_STEP_LABELS: Record<LensStepId, string> = {
  famille: 'Type de vision',
  gamme: 'Gamme du laboratoire',
  indice: 'Amincissement',
  traitement: 'Traitement antireflet',
  option: 'Photochromie et teinte',
}

export const LENS_STEP_QUESTIONS: Record<LensStepId, string> = {
  famille: 'Quel type de vision ?',
  gamme: 'Quelle gamme ?',
  indice: 'Quelle finesse de verre ?',
  traitement: 'Quel traitement ?',
  option: 'Verre clair, photochromique ou teinté ?',
}

/**
 * Ordre de vente par défaut : le type de verre, puis l'amincissement, puis
 * les traitements.
 *
 * C'est l'ordre dans lequel un opticien conduit l'entretien — on établit
 * d'abord ce que le porteur doit voir, puis l'épaisseur que sa correction
 * impose, et seulement ensuite le confort. La gamme vient une fois la finesse
 * arrêtée : elle ne se discute qu'à indice connu, sans quoi on compare des
 * verres qui ne se fabriquent pas au même diamètre.
 *
 * La teinte n'en fait pas partie : elle se choisit à l'étape « Confort et
 * protection », avec les photochromiques et les polarisants. La poser aussi
 * ici obligeait à répondre deux fois à la même question, et l'écran
 * « Verre clair, photochromique ou teinté ? » n'offrait le plus souvent qu'une
 * seule réponse. Elle reste disponible dans l'administration pour qui veut
 * l'arbitrer dès le choix du verre.
 *
 * L'ordre reste modifiable dans l'administration.
 */
export const DEFAULT_LENS_STEP_ORDER: LensStepId[] = [
  'famille',
  'indice',
  'gamme',
  'traitement',
]

/** Étapes du dossier, hors accueil et récapitulatif qui restent aux extrémités. */
export type MovableStageId = 'correction' | 'mesures' | 'monture' | 'verres' | 'options' | 'deuxieme_paire'

export const DEFAULT_STAGE_ORDER: MovableStageId[] = [
  'correction',
  'mesures',
  'monture',
  'verres',
  'options',
  'deuxieme_paire',
]

export interface AppPreferences {
  /** Ordre des blocs à l'intérieur du choix du verre. */
  lensStepOrder: LensStepId[]
  /** Ordre des étapes du dossier de vente. */
  stageOrder: MovableStageId[]
  cylinderMode: CylinderMode
  /** Code d'acces a l'administration. Vide = pas de verrouillage. */
  adminPin: string
  /** Masque tout indicateur de marge, meme cote administration. */
  hideMarginsEverywhere: boolean
  /** Fournisseur OCR pour la lecture d'ordonnance. */
  ocrProvider: 'aucun' | 'manuel' | 'externe'
  ocrEndpoint: string
  /** Supprime l'image d'ordonnance des la validation des valeurs. */
  discardPrescriptionImage: boolean
  showTechnicalShortcuts: boolean
}

const defaultPreferences = (): AppPreferences => ({
  lensStepOrder: [...DEFAULT_LENS_STEP_ORDER],
  stageOrder: [...DEFAULT_STAGE_ORDER],
  cylinderMode: 'positif',
  adminPin: '',
  hideMarginsEverywhere: false,
  ocrProvider: 'manuel',
  ocrEndpoint: '',
  discardPrescriptionImage: true,
  showTechnicalShortcuts: true,
})

const defaultStores = (): StoreProfile[] => [
  { id: 'default', name: 'Mon magasin', accentColor: '#D4AC6A' },
]

/**
 * Un réglage enregistré par une version antérieure peut ne pas contenir les
 * listes d'ordre, ou en contenir une incomplète : on la reconstruit toujours
 * pour qu'aucune étape ne disparaisse silencieusement.
 */
function sanitizePreferences(stored: Partial<AppPreferences>): AppPreferences {
  const base = defaultPreferences()
  const merged = { ...base, ...stored }
  const complete = <T extends string>(value: unknown, reference: T[]): T[] => {
    const list = Array.isArray(value) ? (value.filter((v) => reference.includes(v as T)) as T[]) : []
    const seen = new Set(list)
    return [...list, ...reference.filter((r) => !seen.has(r))]
  }
  merged.lensStepOrder = complete(merged.lensStepOrder, DEFAULT_LENS_STEP_ORDER)
  merged.stageOrder = complete(merged.stageOrder, DEFAULT_STAGE_ORDER)
  return merged
}

interface SettingsState {
  ready: boolean
  pricing: PricingSettings
  scoped: ScopedRules
  componentPrices: ComponentPrices
  preferences: AppPreferences
  stores: StoreProfile[]
  activeStoreId: string
  overrides: Map<string, ProductOverride>

  load: () => Promise<void>
  setPricing: (patch: Partial<PricingSettings>) => Promise<void>
  setScoped: (patch: Partial<ScopedRules>) => Promise<void>
  setComponentPrice: (key: string, value: number | null) => Promise<void>
  resetComponentPrices: (prefix?: string) => Promise<void>
  setPreferences: (patch: Partial<AppPreferences>) => Promise<void>
  setStores: (stores: StoreProfile[]) => Promise<void>
  setActiveStore: (id: string) => Promise<void>
  setOverride: (productId: string, patch: Partial<ProductOverride>) => Promise<void>
  clearOverride: (productId: string) => Promise<void>
  bulkOverride: (productIds: string[], patch: Partial<ProductOverride>) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ready: false,
  pricing: defaultPricingSettings(),
  scoped: emptyScopedRules(),
  componentPrices: {},
  preferences: defaultPreferences(),
  stores: defaultStores(),
  activeStoreId: 'default',
  overrides: new Map(),

  load: async () => {
    const [pricing, scoped, componentPrices, preferences, stores, activeStoreId, overrideRows] =
      await Promise.all([
      getSetting('pricing', defaultPricingSettings()),
      getSetting('scoped', emptyScopedRules()),
      getSetting<ComponentPrices>('componentPrices', {}),
      getSetting('preferences', defaultPreferences()),
      getSetting('stores', defaultStores()),
      getSetting('activeStoreId', 'default'),
      db.overrides.toArray(),
    ])
    set({
      ready: true,
      pricing: { ...defaultPricingSettings(), ...pricing },
      scoped: { ...emptyScopedRules(), ...scoped },
      componentPrices,
      preferences: sanitizePreferences(preferences),
      stores: stores.length ? stores : defaultStores(),
      activeStoreId,
      overrides: new Map(overrideRows.map((o) => [o.productId, o])),
    })
  },

  setPricing: async (patch) => {
    const pricing = { ...get().pricing, ...patch }
    set({ pricing })
    await setSetting('pricing', pricing)
  },

  setScoped: async (patch) => {
    const scoped = { ...get().scoped, ...patch }
    set({ scoped })
    await setSetting('scoped', scoped)
  },

  setComponentPrice: async (key, value) => {
    const componentPrices = { ...get().componentPrices }
    if (value == null) delete componentPrices[key]
    else componentPrices[key] = value
    set({ componentPrices })
    await setSetting('componentPrices', componentPrices)
  },

  resetComponentPrices: async (prefix) => {
    const componentPrices = prefix
      ? Object.fromEntries(Object.entries(get().componentPrices).filter(([k]) => !k.startsWith(prefix)))
      : {}
    set({ componentPrices })
    await setSetting('componentPrices', componentPrices)
  },

  setPreferences: async (patch) => {
    const preferences = { ...get().preferences, ...patch }
    set({ preferences })
    await setSetting('preferences', preferences)
  },

  setStores: async (stores) => {
    set({ stores })
    await setSetting('stores', stores)
  },

  setActiveStore: async (id) => {
    set({ activeStoreId: id })
    await setSetting('activeStoreId', id)
  },

  setOverride: async (productId, patch) => {
    const current = get().overrides.get(productId) ?? { productId, updatedAt: Date.now() }
    const next: ProductOverride = { ...current, ...patch, productId, updatedAt: Date.now() }
    const empty =
      next.discountPct == null &&
      next.costHtOverride == null &&
      next.coefficient == null &&
      next.sellingPriceTtcOverride == null &&
      next.listPriceHtOverride == null &&
      !next.note
    const overrides = new Map(get().overrides)
    if (empty) {
      overrides.delete(productId)
      await db.overrides.delete(productId)
    } else {
      overrides.set(productId, next)
      await db.overrides.put(next)
    }
    set({ overrides })
  },

  clearOverride: async (productId) => {
    const overrides = new Map(get().overrides)
    overrides.delete(productId)
    set({ overrides })
    await db.overrides.delete(productId)
  },

  bulkOverride: async (productIds, patch) => {
    const overrides = new Map(get().overrides)
    const rows: ProductOverride[] = []
    for (const productId of productIds) {
      const current = overrides.get(productId) ?? { productId, updatedAt: Date.now() }
      const next: ProductOverride = { ...current, ...patch, productId, updatedAt: Date.now() }
      overrides.set(productId, next)
      rows.push(next)
    }
    set({ overrides })
    await db.overrides.bulkPut(rows)
  },
}))
