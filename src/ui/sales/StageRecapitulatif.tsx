/**
 * Recapitulatif.
 *
 * Deux lectures d'un meme devis. En mode client, aucun prix d'achat, aucune
 * marge, aucun menu d'administration : seulement l'equipement, ce qu'il
 * apporte, et son prix.
 */

import { fmtEye, isRxFilled } from '@/domain/prescription'
import { formatMoney, formatPct } from '@/domain/pricing'
import { useCatalogStore } from '@/state/catalogStore'
import { useSaleStore } from '@/state/saleStore'
import { useSettingsStore } from '@/state/settingsStore'
import { canSaveFiles } from '../shared/environment'
import { useSaleQuote } from './useSaleQuote'
import { EmptyState, Metric, Notice, Pill } from '../shared/primitives'
import { RecapThickness } from './LensThickness'

export function StageRecapitulatif() {
  const { priced } = useSaleQuote()
  const client = useSaleStore((s) => s.client)
  const prescription = useSaleStore((s) => s.prescription)
  const equipments = useSaleStore((s) => s.equipments)
  const clientView = useSaleStore((s) => s.clientView)
  const setClientView = useSaleStore((s) => s.setClientView)
  const save = useSaleStore((s) => s.save)
  const reset = useSaleStore((s) => s.reset)
  const notes = useSaleStore((s) => s.notes)
  const setNotes = useSaleStore((s) => s.setNotes)

  const productsById = useCatalogStore((s) => s.productsById)
  const hideMargins = useSettingsStore((s) => s.preferences.hideMarginsEverywhere)

  if (!priced.lines.length) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState icon="◇" title="Devis vide" message="Composez un équipement pour voir le récapitulatif." />
      </div>
    )
  }

  const showBackOffice = !clientView && !hideMargins

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Récapitulatif</span>
            <h1 className="display-1 mt-3 text-graphite">
              {[client.firstName, client.lastName].filter(Boolean).join(' ') || 'Votre équipement'}
            </h1>
          </div>
          <button type="button" className="btn-ghost" onClick={() => setClientView(!clientView)}>
            {clientView ? 'Revenir en vue vendeur' : 'Passer en vue client'}
          </button>
        </div>

        {isRxFilled(prescription) && !clientView && (
          <div className="card-dark mt-6 p-5">
            <span className="eyebrow">Correction retenue</span>
            <p className="num mt-2 text-sm text-graphite">OD {fmtEye(prescription.od)}</p>
            <p className="num text-sm text-graphite">OG {fmtEye(prescription.og)}</p>
          </div>
        )}

        {[...priced.byEquipment.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([rank, lines]) => {
            const equipment = equipments.find((e) => e.rank === rank)
            const lensLine = lines.find((l) => l.kind === 'verre')
            const product = lensLine ? productsById.get(lensLine.refId) : undefined
            const subtotal = lines.reduce((s, l) => s + (l.totalTtc ?? 0), 0)
            return (
              <section key={rank} className="card-dark mt-6 overflow-hidden">
                <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line-soft px-5 py-4">
                  <div>
                    <span className="eyebrow">{equipment?.label ?? `Équipement ${rank}`}</span>
                    {product && (
                      <>
                        {/* Le nom du catalogue en tete ; la lecture en clair,
                            deduite, ne vient qu'en dessous. */}
                        <h2 className="display-2 mt-1 text-graphite">
                          {product.commercialName || product.displayName}
                        </h2>
                        {product.commercialName && (
                          <p className="mt-0.5 text-xs text-ink-400">{product.displayName}</p>
                        )}
                      </>
                    )}
                  </div>
                  <span className="num text-xl text-brass-700">{formatMoney(subtotal)}</span>
                </header>

                <RecapThickness frame={equipment?.frame} product={product} clientView={clientView} />

                {product?.description && !clientView && (
                  <p className="border-b border-line-soft px-5 py-3 text-xs leading-relaxed text-ink-400">
                    {product.description}
                  </p>
                )}

                <ul className="divide-y divide-line-soft">
                  {lines.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-4 px-5 py-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-graphite">{l.label}</span>
                        {l.automatic && l.detail && !clientView && (
                          <span className="block truncate text-2xs text-ink-500">{l.detail}</span>
                        )}
                        <span className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Pill>{l.kind}</Pill>
                          {l.automatic && <Pill tone="brass">Automatique</Pill>}
                          {l.quantity > 1 && <span className="num text-2xs text-ink-400">×{l.quantity}</span>}
                          {l.missingPrice && <Pill tone="rust">Tarif non renseigné</Pill>}
                        </span>
                      </span>
                      <span className="num shrink-0 text-right text-sm">
                        {l.totalTtc == null ? (
                          <span className="text-ink-500">—</span>
                        ) : l.totalTtc === 0 ? (
                          <span className="text-jade-500">Inclus</span>
                        ) : (
                          <span className="text-graphite">{formatMoney(l.totalTtc)}</span>
                        )}
                        {showBackOffice && l.unitCostHt != null && (
                          <span className="block text-2xs text-ink-500">
                            revient {formatMoney(l.unitCostHt)} HT · coef {l.coefficient}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}

        {priced.offers.applied.length > 0 && (
          <section className="mt-6 rounded-xl2 border border-jade-500/30 bg-jade-500/[0.06] p-5">
            <span className="eyebrow">Vos avantages</span>
            <ul className="mt-3 space-y-2">
              {priced.offers.applied.flatMap((e) =>
                e.applied.map((a) => (
                  <li key={`${e.rule.id}-${a.label}`} className="flex items-center justify-between gap-4">
                    <span className="text-sm text-graphite">
                      {e.rule.clientLabel} · {a.label}
                    </span>
                    <span className="num text-sm text-jade-500">−{formatMoney(a.discountTtc)}</span>
                  </li>
                )),
              )}
            </ul>
          </section>
        )}

        <section className="mt-6 rounded-xl2 border border-brass-500/30 bg-brass-500/[0.05] p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eyebrow">Total à régler</span>
              <div className="num mt-1 font-display text-4xl text-graphite">
                {formatMoney(priced.totals.netTtc)}
              </div>
              {priced.totals.offersDiscountTtc > 0 && (
                <div className="num mt-1 text-sm text-ink-300">
                  <span className="line-through">{formatMoney(priced.totals.grossTtc)}</span>
                  <span className="ml-2 text-jade-500">
                    économie de {formatMoney(priced.totals.offersDiscountTtc)}
                  </span>
                </div>
              )}
            </div>
            {showBackOffice && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Metric label="Prix de revient" value={formatMoney(priced.totals.costHt)} hint="HT" />
                <Metric
                  label="Marge"
                  value={formatMoney(priced.totals.marginEur)}
                  tone={priced.totals.marginEur > 0 ? 'positif' : 'alerte'}
                  hint="HT"
                />
                <Metric label="Taux de marge" value={formatPct(priced.totals.marginPct)} />
              </div>
            )}
          </div>
        </section>

        {priced.totals.missingPriceCount > 0 && !clientView && (
          <div className="mt-4">
            <Notice tone="warn" title="Tarifs manquants">
              {priced.totals.missingPriceCount} ligne(s) sans tarif fournisseur. Renseignez-les dans
              Administration → Produits &amp; prix : aucun montant n’est inventé à votre place.
            </Notice>
          </div>
        )}

        {!clientView && (
          <div className="mt-6">
            <label className="field-label">Notes internes</label>
            <textarea
              className="field min-h-[80px] resize-y"
              value={notes}
              placeholder="Remarques sur le dossier, engagement pris, relance à prévoir…"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        )}

        {!clientView && (
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void save(priced.totals.netTtc, 'vendu')}
            >
              Enregistrer comme vendu
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => void save(priced.totals.netTtc, 'presente')}
            >
              Enregistrer le devis
            </button>
            {canSaveFiles() && (
              <button type="button" className="btn-quiet" onClick={() => window.print()}>
                Imprimer
              </button>
            )}
            <button type="button" className="btn-quiet" onClick={reset}>
              Nouveau dossier
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
