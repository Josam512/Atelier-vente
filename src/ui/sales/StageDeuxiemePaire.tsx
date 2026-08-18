/**
 * Deuxieme paire.
 *
 * Les offres declarees dans l'administration sont evaluees en direct sur le
 * devis : on montre ce qui est deja acquis, et ce qu'il manque pour declencher
 * un avantage. Rien n'est code en dur.
 */

import { useMemo } from 'react'
import { evaluateOffer } from '@/domain/offers'
import { formatMoney } from '@/domain/pricing'
import { familyOf, SALES_FAMILY_LABELS, TIER_LABELS, tierOf } from '@/domain/classify'
import { useCatalogStore } from '@/state/catalogStore'
import { useCommerceStore } from '@/state/commerceStore'
import { useSaleStore } from '@/state/saleStore'
import { useSaleQuote } from './useSaleQuote'
import { EmptyState, Notice, Pill, cx } from '../shared/primitives'

export function StageDeuxiemePaire() {
  const offers = useCommerceStore((s) => s.offers)
  const products = useCatalogStore((s) => s.products)
  const productsById = useCatalogStore((s) => s.productsById)
  const equipments = useSaleStore((s) => s.equipments)
  const activeEquipment = useSaleStore((s) => s.activeEquipment)
  const addEquipment = useSaleStore((s) => s.addEquipment)
  const removeEquipment = useSaleStore((s) => s.removeEquipment)
  const setActiveEquipment = useSaleStore((s) => s.setActiveEquipment)
  const selectProduct = useSaleStore((s) => s.selectProduct)
  const next = useSaleStore((s) => s.next)

  const { priced } = useSaleQuote()
  const second = equipments.find((e) => e.rank === 2)
  const first = equipments.find((e) => e.rank === 1)
  const firstProduct = first?.productId ? productsById.get(first.productId) : undefined

  const snapshot = useMemo(
    () => ({
      storeId: 'default',
      now: Date.now(),
      lines: priced.lines
        .filter((l) => l.unitPriceTtc != null)
        .map((l) => ({
          lineId: l.id,
          equipment: l.equipment,
          kind: l.kind,
          productId: l.refId,
          labId: l.labId,
          category: l.category,
          tier: l.tier,
          index: l.index,
          family: l.family,
          supplementCode: l.supplementCode,
          quantity: l.quantity,
          unitPriceTtc: l.unitPriceTtc!,
        })),
    }),
    [priced.lines],
  )

  const evaluations = useMemo(
    () => offers.filter((o) => o.enabled).map((o) => evaluateOffer(o, snapshot)),
    [offers, snapshot],
  )

  /** Verres proposables pour la deuxieme paire, chez le meme laboratoire. */
  const candidates = useMemo(() => {
    if (!firstProduct) return []
    return products
      .filter((p) => p.labId === firstProduct.labId && p.active && p.listPriceHt != null)
      .sort((a, b) => (a.listPriceHt ?? 0) - (b.listPriceHt ?? 0))
      .slice(0, 60)
  }, [products, firstProduct])

  if (!firstProduct) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          icon="◎"
          title="Le premier équipement d’abord"
          message="Les avantages deuxième paire dépendent du verre principal retenu."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-ivory">Une deuxième paire&nbsp;?</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Une paire de secours, une paire solaire, une paire bureau. Les avantages ci-dessous sont
          ceux que vous avez paramétrés, évalués en direct sur ce devis.
        </p>

        <section className="mt-8 space-y-3">
          {evaluations.length === 0 && (
            <Notice tone="info">
              Aucune offre active. Créez-en une dans Administration → Offres &amp; deuxième paire.
            </Notice>
          )}
          {evaluations.map((e) => (
            <div
              key={e.rule.id}
              className={cx(
                'rounded-xl border px-5 py-4 transition-colors',
                e.eligible
                  ? 'border-jade-500/35 bg-jade-500/[0.06]'
                  : 'border-white/8 bg-white/[0.02]',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-lg text-ivory">{e.rule.clientLabel}</span>
                    {e.eligible ? <Pill tone="jade">Acquise</Pill> : <Pill>Conditions à réunir</Pill>}
                  </div>
                  {e.rule.description && (
                    <p className="mt-1 text-sm text-ink-300">{e.rule.description}</p>
                  )}
                  <ul className="mt-2 space-y-0.5">
                    {e.reasons.map((r) => (
                      <li key={r} className="text-xs text-ink-400">
                        {r}
                      </li>
                    ))}
                    {e.applied.map((a) => (
                      <li key={a.label} className="num text-xs text-jade-500">
                        {a.label} · −{formatMoney(a.discountTtc)}
                      </li>
                    ))}
                  </ul>
                </div>
                {e.totalDiscountTtc > 0 && (
                  <div className="num shrink-0 text-right">
                    <span className="eyebrow block">Économie</span>
                    <span className="text-xl text-jade-500">−{formatMoney(e.totalDiscountTtc)}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </section>

        <section className="mt-10">
          {!second ? (
            <button type="button" className="btn-primary" onClick={() => addEquipment('Deuxième paire')}>
              Ajouter une deuxième paire
            </button>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="eyebrow">Verre de la deuxième paire</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={cx('btn-quiet', activeEquipment === 2 && 'text-brass-400')}
                    onClick={() => setActiveEquipment(2)}
                  >
                    Modifier ses options
                  </button>
                  <button type="button" className="btn-quiet" onClick={() => removeEquipment(2)}>
                    Retirer
                  </button>
                </div>
              </div>
              <div className="mt-4 grid max-h-[420px] gap-2 overflow-y-auto pr-1 lg:grid-cols-2">
                {candidates.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-selected={second.productId === p.id}
                    onClick={() => {
                      setActiveEquipment(2)
                      selectProduct(p.labId, p.id)
                    }}
                    className="choice-card flex-row items-center justify-between gap-3 p-4"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-ivory">{p.displayName}</span>
                      <span className="mt-1 flex gap-1.5">
                        <Pill>{SALES_FAMILY_LABELS[familyOf(p)]}</Pill>
                        <Pill>{TIER_LABELS[tierOf(p)]}</Pill>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <div className="mt-12 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Voir le récapitulatif
          </button>
          <button type="button" className="btn-quiet" onClick={next}>
            Pas de deuxième paire
          </button>
        </div>
      </div>
    </div>
  )
}
