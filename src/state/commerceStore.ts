/**
 * Offres, parcours, medias, montures et formes : la couche presentation.
 * Elle est independante des catalogues fournisseur.
 */

import { create } from 'zustand'
import { db, type MediaAsset, type StoredShape } from '@/db/database'
import type { OfferRule } from '@/domain/offers'
import type { Journey } from '@/domain/journey'
import type { FrameRecord } from '@/domain/frames'

interface CommerceState {
  ready: boolean
  offers: OfferRule[]
  journeys: Journey[]
  media: MediaAsset[]
  frames: FrameRecord[]
  shapes: StoredShape[]

  load: () => Promise<void>
  saveOffer: (offer: OfferRule) => Promise<void>
  deleteOffer: (id: string) => Promise<void>
  saveJourney: (journey: Journey) => Promise<void>
  deleteJourney: (id: string) => Promise<void>
  addMedia: (file: File) => Promise<MediaAsset>
  deleteMedia: (id: string) => Promise<void>
  saveFrames: (frames: FrameRecord[]) => Promise<void>
  deleteFrame: (id: string) => Promise<void>
  saveShape: (shape: StoredShape) => Promise<void>
  deleteShape: (id: string) => Promise<void>
  mediaUrl: (id?: string) => string | undefined
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

export const useCommerceStore = create<CommerceState>((set, get) => ({
  ready: false,
  offers: [],
  journeys: [],
  media: [],
  frames: [],
  shapes: [],

  load: async () => {
    const [offers, journeys, media, frames, shapes] = await Promise.all([
      db.offers.toArray(),
      db.journeys.toArray(),
      db.media.toArray(),
      db.frames.toArray(),
      db.shapes.toArray(),
    ])
    set({ ready: true, offers, journeys, media, frames, shapes })
  },

  saveOffer: async (offer) => {
    const next = { ...offer, updatedAt: Date.now() }
    await db.offers.put(next)
    set({ offers: upsert(get().offers, next) })
  },

  deleteOffer: async (id) => {
    await db.offers.delete(id)
    set({ offers: get().offers.filter((o) => o.id !== id) })
  },

  saveJourney: async (journey) => {
    const next = { ...journey, updatedAt: Date.now() }
    await db.journeys.put(next)
    set({ journeys: upsert(get().journeys, next) })
  },

  deleteJourney: async (id) => {
    await db.journeys.delete(id)
    set({ journeys: get().journeys.filter((j) => j.id !== id) })
  },

  addMedia: async (file) => {
    const asset: MediaAsset = {
      id: `media_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
      name: file.name,
      mime: file.type,
      dataUrl: await readAsDataUrl(file),
      createdAt: Date.now(),
    }
    await db.media.put(asset)
    set({ media: [...get().media, asset] })
    return asset
  },

  deleteMedia: async (id) => {
    await db.media.delete(id)
    set({ media: get().media.filter((m) => m.id !== id) })
  },

  saveFrames: async (frames) => {
    await db.frames.bulkPut(frames)
    const map = new Map(get().frames.map((f) => [f.id, f]))
    for (const f of frames) map.set(f.id, f)
    set({ frames: [...map.values()] })
  },

  deleteFrame: async (id) => {
    await db.frames.delete(id)
    set({ frames: get().frames.filter((f) => f.id !== id) })
  },

  saveShape: async (shape) => {
    await db.shapes.put(shape)
    set({ shapes: upsert(get().shapes, shape) })
  },

  deleteShape: async (id) => {
    await db.shapes.delete(id)
    set({ shapes: get().shapes.filter((s) => s.id !== id) })
  },

  mediaUrl: (id) => (id ? get().media.find((m) => m.id === id)?.dataUrl : undefined),
}))

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id)
  if (i < 0) return [...list, item]
  const copy = list.slice()
  copy[i] = item
  return copy
}
