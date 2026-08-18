/** Vue d'ensemble : ce qui est charge, ce qui est parametre, ce qui manque. */

import { useMemo } from 'react'
import { categoryOf } from '@/domain/classify'
import { PRICE_CATEGORY_LABELS, formatMoney } from '@/domain/pricing'
import { useCatalogStore } from '@/state/catalogStore'
import { useCommerceStore } from '@/state/commerceStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, PageHeader, Stat } from './AdminPrimitives'

export function AdminDashboard() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const supplements = useCatalogStore((s) => s.supplements)
  const reports = useCatalogStore((s) => s.reports)
  const offers = useCommerceStore((s) => s.offers)
  const journeys = useCommerceStore((s) => s.journeys)
  const frames = useCommerceStore((s) => s.frames)
  const overrides = useSettingsStore((s) => s.overrides)
  const pricing = useSettingsStore((s) => s.pricing)

  const stats = useMemo(() => {
    const byCategory = new Map<string, { count: number; min: number; max: number; missing: number }>()
    let missing = 0
    for (const p of products) {
      const key = categoryOf(p)
      const row = byCategory.get(key) ?? { count: 0, min: Infinity, max: 0, missing: 0 }
      row.count++
      if (p.listPriceHt == null) {
        row.missing++
        missing++
      } else {
        row.min = Math.min(row.min, p.listPriceHt)
        row.max = Math.max(row.max, p.listPriceHt)
      }
      byCategory.set(key, row)
    }
    return { byCategory: [...byCategory.entries()].sort((a, b) => b[1].count - a[1].count), missing }
  }, [products])

  const lastImport = reports[0]

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        subtitle="Ce que l’application connaît réellement, et ce qui reste à paramétrer."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Laboratoires" value={labs.length} hint={labs.map((l) => l.name).join(', ') || '—'} />
        <Stat label="Références verres" value={products.length.toLocaleString('fr-FR')} />
        <Stat label="Traitements & teintes" value={supplements.length} />
        <Stat
          label="Réglages manuels"
          value={overrides.size}
          hint="Remises, prix de revient forcés, coefficients"
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Offres actives" value={offers.filter((o) => o.enabled).length} hint={`${offers.length} au total`} />
        <Stat label="Parcours" value={journeys.length} />
        <Stat label="Montures" value={frames.length} />
        <Stat
          label="Sans tarif fournisseur"
          value={stats.missing}
          tone={stats.missing > 0 ? 'alerte' : 'positif'}
          hint={stats.missing > 0 ? 'À renseigner dans Produits & prix' : 'Tous les tarifs sont connus'}
        />
      </div>

      {products.length === 0 && (
        <div className="mt-5">
          <Banner tone="info" title="Aucun catalogue chargé">
            Commencez par Laboratoires &amp; EDI : importez le fichier livré par votre verrier. Le
            parcours de vente et les prix se construisent à partir de ce fichier, pas d’exemples
            fictifs.
          </Banner>
        </div>
      )}

      {lastImport && (
        <div className="mt-5">
          <Card title="Dernier import" description={`${lastImport.labName} · ${lastImport.fileName}`}>
            <div className="grid gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ['Références', lastImport.counts.products],
                  ['Zones tarifaires', lastImport.counts.priceZones],
                  ['Plages de puissance', lastImport.counts.powerRanges],
                  ['Suppléments', lastImport.counts.supplements],
                  ['Associations', lastImport.counts.associations],
                  ['Incompatibilités', lastImport.counts.exclusions],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <div className="text-2xs uppercase tracking-[0.1em] text-console-mute">{label}</div>
                  <div className="num mt-0.5 text-lg">{value.toLocaleString('fr-FR')}</div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-console-mute">
              Analysé en {lastImport.durationMs} ms · {lastImport.preserved} réglage(s) commercial(aux)
              préservé(s) lors de ce réimport.
            </p>
            {lastImport.warnings.map((w) => (
              <div key={w} className="mt-3">
                <Banner tone="warn">{w}</Banner>
              </div>
            ))}
          </Card>
        </div>
      )}

      {stats.byCategory.length > 0 && (
        <div className="mt-5">
          <Card
            title="Répartition du catalogue"
            description={`Tarifs fournisseur HT lus dans les fichiers EDI. Coefficient global actuel : ${pricing.globalCoefficient}.`}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className="table-head">Catégorie</th>
                    <th className="table-head text-right">Références</th>
                    <th className="table-head text-right">Tarif HT le plus bas</th>
                    <th className="table-head text-right">Tarif HT le plus haut</th>
                    <th className="table-head text-right">Sans tarif</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-console-line">
                  {stats.byCategory.map(([key, row]) => (
                    <tr key={key}>
                      <td className="table-cell font-medium">
                        {PRICE_CATEGORY_LABELS[key as keyof typeof PRICE_CATEGORY_LABELS] ?? key}
                      </td>
                      <td className="table-cell num text-right">{row.count.toLocaleString('fr-FR')}</td>
                      <td className="table-cell num text-right">
                        {row.min === Infinity ? '—' : formatMoney(row.min)}
                      </td>
                      <td className="table-cell num text-right">{row.max ? formatMoney(row.max) : '—'}</td>
                      <td className="table-cell num text-right">
                        {row.missing ? <span className="text-rust-600">{row.missing}</span> : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  )
}
