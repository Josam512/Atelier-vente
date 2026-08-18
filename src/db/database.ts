/**
 * Persistance locale.
 *
 * IndexedDB via Dexie : un catalogue de 12 000 references et 250 000
 * associations tient sans effort et se relit instantanement au demarrage,
 * sans serveur. La separation des tables est volontaire :
 *
 *   donnees fournisseur : labs, products, supplements, exclusions
 *   reglages magasin    : overrides, scopedRules, settings
 *   presentation        : journeys, media, offers
 *
 * Un reimport EDI ne touche jamais aux deux dernieres familles.
 */

import Dexie, { type Table } from 'dexie'
import { MemoryTable, isIndexedDbUsable, memoryTransaction, type StoreTable } from './memory'
import type {
  ImportReport,
  Lab,
  LensProduct,
  Supplement,
  SupplementExclusion,
} from '@/domain/types'
import type { ProductOverride } from '@/domain/pricing'
import type { OfferRule } from '@/domain/offers'
import type { Journey } from '@/domain/journey'
import type { FrameRecord } from '@/domain/frames'

export interface MediaAsset {
  id: string
  name: string
  mime: string
  /** Image encodee en data URL, pour rester autonome hors ligne. */
  dataUrl: string
  createdAt: number
}

export interface StoredShape {
  id: string
  label: string
  frameId?: string
  right: Array<[number, number]>
  left: Array<[number, number]>
  a?: number
  b?: number
  dbl?: number
  ed?: number
  source: 'fichier_oma' | 'forme_generique' | 'catalogue'
  createdAt: number
}

export interface SavedSale {
  id: string
  createdAt: number
  updatedAt: number
  clientName: string
  /** Instantane complet du dossier, pour reprise ou historique. */
  payload: unknown
  totalTtc: number | null
  status: 'brouillon' | 'presente' | 'vendu' | 'abandonne'
}

export interface KeyValue {
  key: string
  value: unknown
}

export class AtelierDatabase extends Dexie {
  labs!: Table<Lab, string>
  products!: Table<LensProduct, string>
  supplements!: Table<Supplement, string>
  exclusions!: Table<SupplementExclusion, string>
  overrides!: Table<ProductOverride, string>
  offers!: Table<OfferRule, string>
  journeys!: Table<Journey, string>
  media!: Table<MediaAsset, string>
  frames!: Table<FrameRecord, string>
  shapes!: Table<StoredShape, string>
  imports!: Table<ImportReport, string>
  sales!: Table<SavedSale, string>
  settings!: Table<KeyValue, string>

  constructor() {
    super('atelier-verre')
    this.version(1).stores({
      labs: 'id, name',
      products: 'id, labId, design, index, family, fabrication, [labId+design], [labId+index]',
      supplements: 'id, labId, code, kind, [labId+kind]',
      exclusions: 'id, labId, a, b',
      overrides: 'productId',
      offers: 'id, priority, enabled',
      journeys: 'id, labId, family',
      media: 'id, name',
      frames: 'id, brand, reference, gtin',
      shapes: 'id, frameId',
      imports: 'id, labId, importedAt',
      sales: 'id, createdAt, status',
      settings: 'key',
    })
  }
}

/** Ce que le reste de l'application attend d'une base, quelle qu'elle soit. */
export interface AtelierStore {
  labs: StoreTable<Lab>
  products: StoreTable<LensProduct>
  supplements: StoreTable<Supplement>
  exclusions: StoreTable<SupplementExclusion>
  overrides: StoreTable<ProductOverride>
  offers: StoreTable<OfferRule>
  journeys: StoreTable<Journey>
  media: StoreTable<MediaAsset>
  frames: StoreTable<FrameRecord>
  shapes: StoreTable<StoredShape>
  imports: StoreTable<ImportReport>
  sales: StoreTable<SavedSale>
  settings: StoreTable<KeyValue>
  transaction<T>(mode: string, tables: unknown, fn: () => Promise<T>): Promise<T>
}

function createMemoryStore(): AtelierStore {
  return {
    labs: new MemoryTable<Lab>('id'),
    products: new MemoryTable<LensProduct>('id'),
    supplements: new MemoryTable<Supplement>('id'),
    exclusions: new MemoryTable<SupplementExclusion>('id'),
    overrides: new MemoryTable<ProductOverride>('productId'),
    offers: new MemoryTable<OfferRule>('id'),
    journeys: new MemoryTable<Journey>('id'),
    media: new MemoryTable<MediaAsset>('id'),
    frames: new MemoryTable<FrameRecord>('id'),
    shapes: new MemoryTable<StoredShape>('id'),
    imports: new MemoryTable<ImportReport>('id'),
    sales: new MemoryTable<SavedSale>('id'),
    settings: new MemoryTable<KeyValue>('key'),
    transaction: memoryTransaction,
  }
}

/**
 * `db` est résolu au démarrage : IndexedDB si le navigateur l'autorise,
 * mémoire volatile sinon. Le reste du code ne fait aucune différence.
 */
export let db: AtelierStore = new AtelierDatabase()

/** Vrai quand les données ne survivront pas à la fermeture de l'onglet. */
export let isEphemeral = false

export async function initDatabase(
  options: { forceMemory?: boolean } = {},
): Promise<{ persistent: boolean }> {
  if (!options.forceMemory && (await isIndexedDbUsable())) {
    isEphemeral = false
    return { persistent: true }
  }
  db = createMemoryStore()
  isEphemeral = true
  return { persistent: false }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row ? (row.value as T) : fallback
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value })
}

/**
 * Remplace les donnees fournisseur d'un laboratoire en preservant tout le
 * parametrage commercial. C'est la garantie « importer un nouveau tarif ne
 * detruit rien ».
 */
export async function replaceLabCatalog(payload: {
  lab: Lab
  products: LensProduct[]
  supplements: Supplement[]
  exclusions: SupplementExclusion[]
}): Promise<{ preserved: number }> {
  const { lab, products, supplements, exclusions } = payload

  const keptOverrides = await db.overrides.toArray()
  const preserved = keptOverrides.filter((o) => o.productId.startsWith(`${lab.id}:`)).length

  await db.transaction('rw', [db.labs, db.products, db.supplements, db.exclusions], async () => {
    await db.products.where('labId').equals(lab.id).delete()
    await db.supplements.where('labId').equals(lab.id).delete()
    await db.exclusions.where('labId').equals(lab.id).delete()

    await db.labs.put(lab)
    await db.products.bulkPut(products)
    await db.supplements.bulkPut(supplements)
    await db.exclusions.bulkPut(exclusions)
  })

  return { preserved }
}

export async function deleteLab(labId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.labs, db.products, db.supplements, db.exclusions, db.journeys],
    async () => {
      await db.products.where('labId').equals(labId).delete()
      await db.supplements.where('labId').equals(labId).delete()
      await db.exclusions.where('labId').equals(labId).delete()
      await db.journeys.where('labId').equals(labId).delete()
      await db.labs.delete(labId)
    },
  )
}

/** Export complet du parametrage, hors donnees fournisseur : sauvegarde magasin. */
export async function exportStoreConfiguration() {
  const [overrides, offers, journeys, media, settings, frames, shapes] = await Promise.all([
    db.overrides.toArray(),
    db.offers.toArray(),
    db.journeys.toArray(),
    db.media.toArray(),
    db.settings.toArray(),
    db.frames.toArray(),
    db.shapes.toArray(),
  ])
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    overrides,
    offers,
    journeys,
    media,
    settings,
    frames,
    shapes,
  }
}

export async function importStoreConfiguration(payload: Awaited<ReturnType<typeof exportStoreConfiguration>>) {
  await db.transaction(
    'rw',
    [db.overrides, db.offers, db.journeys, db.media, db.settings, db.frames, db.shapes],
    async () => {
      if (payload.overrides) await db.overrides.bulkPut(payload.overrides)
      if (payload.offers) await db.offers.bulkPut(payload.offers)
      if (payload.journeys) await db.journeys.bulkPut(payload.journeys)
      if (payload.media) await db.media.bulkPut(payload.media)
      if (payload.settings) await db.settings.bulkPut(payload.settings)
      if (payload.frames) await db.frames.bulkPut(payload.frames)
      if (payload.shapes) await db.shapes.bulkPut(payload.shapes)
    },
  )
}
