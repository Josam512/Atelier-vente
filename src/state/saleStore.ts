/**
 * Dossier de vente en cours.
 *
 * L'ordre est celui d'un vrai rendez-vous : on accueille la personne, on
 * regarde son ordonnance si elle en a une, puis seulement on parle verres.
 * Rien n'est obligatoire : on peut vendre en partant directement du choix de
 * verre, mais alors le logiciel ne pretend rien recommander.
 */

import { create } from 'zustand'
import { db, type SavedSale } from '@/db/database'
import {
  displayPrescription,
  emptyPrescription,
  type CylinderMode,
  type EyeRx,
  type Prescription,
} from '@/domain/prescription'
import type { ClientProfile } from '@/domain/recommendation'
import type { EquipmentRank } from '@/domain/offers'
import type { QuoteLine } from '@/domain/quote'
import type { GenericShapeId } from '@/domain/oma'
import type { MountType } from '@/domain/prestations'

export type SaleStage =
  | 'accueil'
  | 'correction'
  | 'mesures'
  | 'monture'
  | 'verres'
  | 'options'
  | 'deuxieme_paire'
  | 'recapitulatif'

export const STAGE_LABELS: Record<SaleStage, { label: string; optional: boolean }> = {
  accueil: { label: 'Le client', optional: false },
  correction: { label: 'Sa vue', optional: true },
  mesures: { label: 'Ses mesures', optional: true },
  monture: { label: 'Sa monture', optional: true },
  verres: { label: 'Ses verres', optional: false },
  options: { label: 'Confort & protection', optional: true },
  deuxieme_paire: { label: 'Deuxième paire', optional: true },
  recapitulatif: { label: 'Récapitulatif', optional: false },
}

/**
 * Le déroulé réel du dossier.
 *
 * L'accueil ouvre et le récapitulatif ferme : le reste se réordonne dans
 * l'administration, parce que tous les opticiens ne vendent pas dans le même
 * ordre.
 */
export function stagesFor(order: SaleStage[]): Array<{ id: SaleStage; label: string; optional: boolean }> {
  const middle = order.filter((id) => id !== 'accueil' && id !== 'recapitulatif')
  return (['accueil', ...middle, 'recapitulatif'] as SaleStage[]).map((id) => ({
    id,
    ...STAGE_LABELS[id],
  }))
}

/** Ordre par défaut, utilisé tant que l'opticien n'a rien changé. */
export const STAGES = stagesFor([
  'accueil',
  'correction',
  'mesures',
  'monture',
  'verres',
  'options',
  'deuxieme_paire',
  'recapitulatif',
])

export interface Measurements {
  /**
   * Ecart total. Non saisi : deduit des deux demi-ecarts, qui sont les seules
   * valeurs utilisees au centrage. Conserve pour les dossiers deja enregistres.
   */
  pdTotal: number | null
  pdRight: number | null
  pdLeft: number | null
  heightRight: number | null
  heightLeft: number | null
  vertex: number | null
  pantoscopic: number | null
  wrap: number | null
}

/** Ecart pupillaire total, deduit des demi-ecarts. */
export function totalPd(m: Measurements): number | null {
  if (m.pdRight != null && m.pdLeft != null) return Math.round((m.pdRight + m.pdLeft) * 10) / 10
  return m.pdTotal
}

export const emptyMeasurements = (): Measurements => ({
  pdTotal: null,
  pdRight: null,
  pdLeft: null,
  heightRight: null,
  heightLeft: null,
  vertex: null,
  pantoscopic: null,
  wrap: null,
})

export interface FrameSelection {
  frameId?: string
  brand: string
  model: string
  reference: string
  color: string
  a: number | null
  b: number | null
  dbl: number | null
  ed: number | null
  priceHt: number | null
  shapeId?: string
  genericShape?: GenericShapeId
  /** Type de montage : il determine la prestation de detourage. */
  mount: MountType
}

export const emptyFrame = (): FrameSelection => ({
  mount: 'aucun',
  brand: '',
  model: '',
  reference: '',
  color: '',
  a: null,
  b: null,
  dbl: null,
  ed: null,
  priceHt: null,
})

export interface EquipmentSelection {
  rank: EquipmentRank
  label: string
  labId?: string
  productId?: string
  supplementCodes: string[]
  frame?: FrameSelection
}

interface SaleState {
  stage: SaleStage
  client: ClientProfile
  prescription: Prescription
  /** Prescription telle que saisie, jamais reecrite par la transposition. */
  originalPrescription: Prescription
  measurements: Measurements
  equipments: EquipmentSelection[]
  activeEquipment: EquipmentRank
  /** Image d'ordonnance importee, effacee des validation si le magasin le veut. */
  prescriptionImage: string | null
  notes: string
  savedId: string | null
  /** Presentation plein ecran, sans aucun element d'administration. */
  clientView: boolean

  setStage: (stage: SaleStage) => void
  next: () => void
  previous: () => void
  setClient: (patch: Partial<ClientProfile>) => void
  setEye: (eye: 'od' | 'og', patch: Partial<EyeRx>) => void
  /** Remplace la prescription d'origine, par exemple après lecture d'une ordonnance. */
  setPrescription: (rx: Prescription) => void
  copyEye: (from: 'od' | 'og') => void
  applyCylinderMode: (mode: CylinderMode) => void
  setPrescriptionImage: (dataUrl: string | null) => void
  setMeasurements: (patch: Partial<Measurements>) => void
  setFrame: (patch: Partial<FrameSelection>) => void
  setActiveEquipment: (rank: EquipmentRank) => void
  addEquipment: (label?: string) => void
  removeEquipment: (rank: EquipmentRank) => void
  selectProduct: (labId: string, productId: string) => void
  toggleSupplement: (code: string) => void
  setSupplements: (codes: string[]) => void
  setNotes: (notes: string) => void
  setClientView: (on: boolean) => void
  reset: () => void
  save: (totalTtc: number | null, status?: SavedSale['status']) => Promise<void>
  restore: (sale: SavedSale) => void
}

const emptyClient = (): ClientProfile => ({ firstName: '', lastName: '', age: null, needs: [] })

const emptyEquipments = (): EquipmentSelection[] => [
  { rank: 1, label: 'Équipement principal', supplementCodes: [], frame: emptyFrame() },
]

/** Ordre courant, tenu à jour par la coquille de vente. */
let stageOrder: SaleStage[] = STAGES.map((s) => s.id)

export function setStageOrder(order: SaleStage[]): void {
  stageOrder = order
}

export const useSaleStore = create<SaleState>((set, get) => ({
  stage: 'accueil',
  client: emptyClient(),
  prescription: emptyPrescription(),
  originalPrescription: emptyPrescription(),
  measurements: emptyMeasurements(),
  equipments: emptyEquipments(),
  activeEquipment: 1,
  prescriptionImage: null,
  notes: '',
  savedId: null,
  clientView: false,

  setStage: (stage) => set({ stage }),

  next: () => {
    const i = stageOrder.indexOf(get().stage)
    if (i >= 0 && i < stageOrder.length - 1) set({ stage: stageOrder[i + 1] })
  },

  previous: () => {
    const i = stageOrder.indexOf(get().stage)
    if (i > 0) set({ stage: stageOrder[i - 1] })
  },

  setClient: (patch) => set({ client: { ...get().client, ...patch } }),

  setEye: (eye, patch) => {
    const rx = { ...get().prescription, [eye]: { ...get().prescription[eye], ...patch } }
    set({ prescription: rx, originalPrescription: { ...get().originalPrescription, [eye]: { ...rx[eye] } } })
  },

  setPrescription: (rx) => set({ prescription: rx, originalPrescription: rx }),

  copyEye: (from) => {
    const rx = get().prescription
    const to = from === 'od' ? 'og' : 'od'
    set({ prescription: { ...rx, [to]: { ...rx[from] } } })
  },

  applyCylinderMode: (mode) => {
    set({ prescription: displayPrescription(get().originalPrescription, mode) })
  },

  setPrescriptionImage: (dataUrl) => set({ prescriptionImage: dataUrl }),

  setMeasurements: (patch) => set({ measurements: { ...get().measurements, ...patch } }),

  setFrame: (patch) => {
    const rank = get().activeEquipment
    set({
      equipments: get().equipments.map((e) =>
        e.rank === rank ? { ...e, frame: { ...(e.frame ?? emptyFrame()), ...patch } } : e,
      ),
    })
  },

  setActiveEquipment: (rank) => set({ activeEquipment: rank }),

  addEquipment: (label) => {
    const equipments = get().equipments
    const rank = (Math.min(3, equipments.length + 1) as EquipmentRank)
    if (equipments.some((e) => e.rank === rank)) return
    set({
      equipments: [
        ...equipments,
        {
          rank,
          label: label ?? (rank === 2 ? 'Deuxième paire' : 'Troisième paire'),
          supplementCodes: [],
          frame: emptyFrame(),
        },
      ],
      activeEquipment: rank,
    })
  },

  removeEquipment: (rank) => {
    if (rank === 1) return
    const equipments = get().equipments.filter((e) => e.rank !== rank)
    set({ equipments, activeEquipment: 1 })
  },

  selectProduct: (labId, productId) => {
    const rank = get().activeEquipment
    set({
      equipments: get().equipments.map((e) =>
        e.rank === rank ? { ...e, labId, productId } : e,
      ),
    })
  },

  toggleSupplement: (code) => {
    const rank = get().activeEquipment
    set({
      equipments: get().equipments.map((e) => {
        if (e.rank !== rank) return e
        const has = e.supplementCodes.includes(code)
        return {
          ...e,
          supplementCodes: has
            ? e.supplementCodes.filter((c) => c !== code)
            : [...e.supplementCodes, code],
        }
      }),
    })
  },

  setSupplements: (codes) => {
    const rank = get().activeEquipment
    set({ equipments: get().equipments.map((e) => (e.rank === rank ? { ...e, supplementCodes: codes } : e)) })
  },

  setNotes: (notes) => set({ notes }),
  setClientView: (on) => set({ clientView: on }),

  reset: () =>
    set({
      stage: 'accueil',
      client: emptyClient(),
      prescription: emptyPrescription(),
      originalPrescription: emptyPrescription(),
      measurements: emptyMeasurements(),
      equipments: emptyEquipments(),
      activeEquipment: 1,
      prescriptionImage: null,
      notes: '',
      savedId: null,
      clientView: false,
    }),

  save: async (totalTtc, status = 'brouillon') => {
    const s = get()
    const id = s.savedId ?? `sale_${Date.now().toString(36)}`
    const record: SavedSale = {
      id,
      createdAt: s.savedId ? Date.now() : Date.now(),
      updatedAt: Date.now(),
      clientName: `${s.client.firstName} ${s.client.lastName}`.trim() || 'Dossier sans nom',
      totalTtc,
      status,
      payload: {
        client: s.client,
        prescription: s.prescription,
        originalPrescription: s.originalPrescription,
        measurements: s.measurements,
        equipments: s.equipments,
        notes: s.notes,
      },
    }
    await db.sales.put(record)
    set({ savedId: id })
  },

  restore: (sale) => {
    const p = sale.payload as {
      client: ClientProfile
      prescription: Prescription
      originalPrescription: Prescription
      measurements: Measurements
      equipments: EquipmentSelection[]
      notes: string
    }
    set({
      savedId: sale.id,
      client: p.client,
      prescription: p.prescription,
      originalPrescription: p.originalPrescription,
      measurements: p.measurements,
      equipments: p.equipments,
      notes: p.notes,
      stage: 'recapitulatif',
    })
  },
}))

/** Lignes de devis derivees de la selection courante. */
export type { QuoteLine }
