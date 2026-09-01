/**
 * Assemble le devis a partir de la selection en cours.
 * Un seul endroit fait le lien entre parcours, catalogue, prix et offres.
 */

import { useMemo } from 'react'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { useCommerceStore } from '@/state/commerceStore'
import { useSaleStore } from '@/state/saleStore'
import { emptyQuote, lensLine, priceQuote, supplementLine, type Quote } from '@/domain/quote'
import { strongestMeridian } from '@/domain/prescription'
import { deducePrestations } from '@/domain/prestations'
import type { EquipmentRank } from '@/domain/offers'

export function useSaleQuote() {
  const products = useCatalogStore((s) => s.productsById)
  const supplementsByCode = useCatalogStore((s) => s.supplementsByCode)
  const supplementPrice = useCatalogStore((s) => s.supplementPrice)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)
  const activeStoreId = useSettingsStore((s) => s.activeStoreId)
  const offers = useCommerceStore((s) => s.offers)
  const equipments = useSaleStore((s) => s.equipments)
  const prescription = useSaleStore((s) => s.prescription)

  return useMemo(() => {
    const quote: Quote = emptyQuote(activeStoreId)
    quote.equipments = equipments.map((e) => ({ rank: e.rank, label: e.label }))

    const odPower = strongestMeridian(prescription.od)
    const ogPower = strongestMeridian(prescription.og)
    const power = odPower != null && ogPower != null
      ? Math.abs(odPower) > Math.abs(ogPower)
        ? odPower
        : ogPower
      : (odPower ?? ogPower)
    const cylinder = prescription.od.cylinder ?? prescription.og.cylinder ?? null

    for (const equipment of equipments) {
      if (!equipment.productId) continue
      const product = products.get(equipment.productId)
      if (!product) continue
      quote.lines.push(lensLine(product, equipment.rank as EquipmentRank, { sphere: power, cylinder }))

      for (const code of equipment.supplementCodes) {
        const supplement = supplementsByCode.get(`${product.labId}:${code}`)
        if (!supplement) continue
        const price = supplementPrice(product.id, code)
        quote.lines.push(supplementLine(supplement, equipment.rank as EquipmentRank, price))
      }

      // Prestations techniques : déduites du dossier, jamais choisies au client.
      const deduced = deducePrestations({
        prescription,
        mount: equipment.frame?.mount ?? 'aucun',
        hasShape: Boolean(equipment.frame?.shapeId),
      })
      for (const prestation of deduced) {
        const supplement = supplementsByCode.get(`${product.labId}:${prestation.code}`)
        if (!supplement) continue
        // Le laboratoire doit l'accepter sur cette référence.
        if (supplementPrice(product.id, prestation.code) == null) continue
        const line = supplementLine(
          supplement,
          equipment.rank as EquipmentRank,
          supplementPrice(product.id, prestation.code),
        )
        quote.lines.push({ ...line, detail: prestation.reason, automatic: true })
      }

      const frame = equipment.frame
      if (frame && (frame.brand || frame.model) && frame.priceHt != null) {
        quote.lines.push({
          id: `line_${equipment.rank}_frame`,
          equipment: equipment.rank as EquipmentRank,
          kind: 'monture',
          refId: frame.frameId ?? `frame_manuel_${equipment.rank}`,
          labId: 'montures',
          label: `${frame.brand} ${frame.model}`.trim() || 'Monture',
          detail: [frame.color, frame.reference].filter(Boolean).join(' · '),
          category: 'monture',
          quantity: 1,
          listPriceHt: frame.priceHt,
        })
      }
    }

    return {
      quote,
      priced: priceQuote(quote, { settings: pricing, scoped, overrides, offers, now: Date.now() }),
    }
  }, [
    activeStoreId,
    equipments,
    offers,
    overrides,
    prescription,
    pricing,
    products,
    scoped,
    supplementPrice,
    supplementsByCode,
  ])
}
