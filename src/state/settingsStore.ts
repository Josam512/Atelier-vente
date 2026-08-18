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

export interface AppPreferences {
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

interface SettingsState {
  ready: boolean
  pricing: PricingSettings
  scoped: ScopedRules
  preferences: AppPreferences
  stores: StoreProfile[]
  activeStoreId: string
  overrides: Map<string, ProductOverride>

  load: () => Promise<void>
  setPricing: (patch: Partial<PricingSettings>) => Promise<void>
  setScoped: (patch: Partial<ScopedRules>) => Promise<void>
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
  preferences: defaultPreferences(),
  stores: defaultStores(),
  activeStoreId: 'default',
  overrides: new Map(),

  load: async () => {
    const [pricing, scoped, preferences, stores, activeStoreId, overrideRows] = await Promise.all([
      getSetting('pricing', defaultPricingSettings()),
      getSetting('scoped', emptyScopedRules()),
      getSetting('preferences', defaultPreferences()),
      getSetting('stores', defaultStores()),
      getSetting('activeStoreId', 'default'),
      db.overrides.toArray(),
    ])
    set({
      ready: true,
      pricing: { ...defaultPricingSettings(), ...pricing },
      scoped: { ...emptyScopedRules(), ...scoped },
      preferences: { ...defaultPreferences(), ...preferences },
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
