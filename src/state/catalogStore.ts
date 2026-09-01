/**
 * Etat catalogue : laboratoires, references, suppléments, compatibilites.
 *
 * Tout est charge une fois au demarrage depuis IndexedDB puis garde en
 * memoire, avec des index prets a l'emploi. Un clic dans le parcours de vente
 * ne declenche donc aucune requete.
 */

import { create } from 'zustand'
import { decodeEdi, detectEncoding } from '@/domain/edi/encoding'
import { db, replaceLabCatalog, deleteLab as dbDeleteLab } from '@/db/database'
import { parseAlfCatalog } from '@/domain/edi/alf'
import type {
  ImportReport,
  Lab,
  LensProduct,
  Supplement,
  SupplementExclusion,
} from '@/domain/types'
import type { AlfParseResult, ParseProgress } from '@/domain/edi/alf'
import type { CatalogSlice } from '@/domain/journey'

export interface ImportState {
  running: boolean
  fileName: string
  progress: ParseProgress | null
  error: string | null
  lastReport: ImportReport | null
}

interface CatalogState {
  ready: boolean
  labs: Lab[]
  products: LensProduct[]
  supplements: Supplement[]
  exclusions: SupplementExclusion[]
  reports: ImportReport[]
  /** productId -> codes supplements compatibles. */
  compatibility: Map<string, Set<string>>
  /** `${a}|${b}` trie alphabetiquement. */
  exclusionKeys: Set<string>
  productsById: Map<string, LensProduct>
  supplementsByCode: Map<string, Supplement>
  importState: ImportState

  load: () => Promise<void>
  importCatalog: (file: File, options?: { labName?: string; labId?: string }) => Promise<void>
  applyParseResult: (result: AlfParseResult) => Promise<void>
  removeLab: (labId: string) => Promise<void>
  upsertProduct: (product: LensProduct) => Promise<void>
  removeProduct: (productId: string) => Promise<void>
  upsertSupplement: (supplement: Supplement) => Promise<void>
  slice: (labId: string) => CatalogSlice
  supplementPrice: (productId: string, code: string) => number | null
}

const exclusionKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

function buildIndexes(state: {
  products: LensProduct[]
  supplements: Supplement[]
  exclusions: SupplementExclusion[]
}) {
  const compatibility = new Map<string, Set<string>>()
  for (const p of state.products) compatibility.set(p.id, new Set(p.supplementCodes))
  return {
    compatibility,
    exclusionKeys: new Set(state.exclusions.map((e) => exclusionKey(e.a, e.b))),
    productsById: new Map(state.products.map((p) => [p.id, p])),
    supplementsByCode: new Map(state.supplements.map((s) => [`${s.labId}:${s.code}`, s])),
  }
}

export const useCatalogStore = create<CatalogState>((set, get) => ({
  ready: false,
  labs: [],
  products: [],
  supplements: [],
  exclusions: [],
  reports: [],
  compatibility: new Map(),
  exclusionKeys: new Set(),
  productsById: new Map(),
  supplementsByCode: new Map(),
  importState: { running: false, fileName: '', progress: null, error: null, lastReport: null },

  load: async () => {
    const [labs, products, supplements, exclusions, reports] = await Promise.all([
      db.labs.toArray(),
      db.products.toArray(),
      db.supplements.toArray(),
      db.exclusions.toArray(),
      db.imports.orderBy('importedAt').reverse().toArray(),
    ])
    set({
      ready: true,
      labs,
      products,
      supplements,
      exclusions,
      reports,
      ...buildIndexes({ products, supplements, exclusions }),
    })
  },

  importCatalog: async (file, options) => {
    set({
      importState: { running: true, fileName: file.name, progress: null, error: null, lastReport: null },
    })
    try {
      const buffer = await file.arrayBuffer()
      const id = `import_${Date.now()}`

      // Le Web Worker garde l'interface fluide pendant l'analyse. Certains
      // contextes l'interdisent — page servie en fichier unique, cadre isolé :
      // on retombe alors sur une analyse directe, plus lente à l'affichage
      // mais identique dans son résultat.
      let worker: Worker | null = null
      try {
        worker = new Worker(new URL('../workers/edi.worker.ts', import.meta.url), { type: 'module' })
      } catch {
        worker = null
      }

      if (!worker) {
        const { text } = decodeEdi(buffer)
        const parsed = parseAlfCatalog(text, {
          fileName: file.name,
          fileSize: buffer.byteLength,
          labId: options?.labId,
          labName: options?.labName,
          onProgress: (progress) => set((s) => ({ importState: { ...s.importState, progress } })),
        })
        await get().applyParseResult(parsed)
        return
      }

      const result = await new Promise<AlfParseResult>((resolve, reject) => {
        const active = worker as Worker
        active.onmessage = (event: MessageEvent) => {
          const data = event.data as { type: string; progress?: ParseProgress; result?: AlfParseResult; message?: string }
          if (data.type === 'progress' && data.progress) {
            set((s) => ({ importState: { ...s.importState, progress: data.progress! } }))
          } else if (data.type === 'done' && data.result) {
            resolve(data.result)
            active.terminate()
          } else if (data.type === 'error') {
            reject(new Error(data.message ?? 'Import impossible'))
            active.terminate()
          }
        }
        active.onerror = (e) => {
          reject(new Error(e.message))
          active.terminate()
        }
        active.postMessage(
          {
            id,
            buffer,
            fileName: file.name,
            encoding: detectEncoding(buffer),
            labId: options?.labId,
            labName: options?.labName,
          },
          [buffer],
        )
      })

      await get().applyParseResult(result)
    } catch (error) {
      set((s) => ({
        importState: {
          ...s.importState,
          running: false,
          error: error instanceof Error ? error.message : String(error),
        },
      }))
    }
  },

  applyParseResult: async (result) => {
    const { preserved } = await replaceLabCatalog(result)
    const report: ImportReport = {
      ...result.report,
      id: `report_${Date.now().toString(36)}`,
      importedAt: Date.now(),
      preserved,
    }
    await db.imports.put(report)
    await get().load()
    set((s) => ({
      importState: { ...s.importState, running: false, progress: null, lastReport: report },
    }))
  },

  removeLab: async (labId) => {
    await dbDeleteLab(labId)
    await get().load()
  },

  upsertProduct: async (product) => {
    await db.products.put(product)
    await get().load()
  },

  removeProduct: async (productId) => {
    await db.products.delete(productId)
    await get().load()
  },

  upsertSupplement: async (supplement) => {
    await db.supplements.put(supplement)
    await get().load()
  },

  slice: (labId) => {
    const s = get()
    return {
      products: s.products.filter((p) => p.labId === labId),
      supplements: s.supplements.filter((x) => x.labId === labId),
      compatibility: s.compatibility,
      exclusions: s.exclusionKeys,
    }
  },

  supplementPrice: (productId, code) => {
    const v = get().productsById.get(productId)?.supplementPrices?.[code]
    return v == null ? null : v
  },
}))
