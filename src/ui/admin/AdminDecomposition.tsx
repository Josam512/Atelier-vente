/**
 * Décomposition des prix.
 *
 * Deux usages, dans les deux sens :
 *  — descendant : le catalogue livre un tarif « en bloc », on l'éclate en
 *    verre nu, amincissement et traitement, chacun modifiable séparément ;
 *  — remontant : l'opticien annonce le prix auquel il veut vendre
 *    l'équipement, et l'application propose des répartitions tenables.
 */

import { useMemo, useState } from 'react'
import {
  ALLOCATION_STRATEGIES,
  COMPONENT_LABELS,
  allocatePrice,
  decomposeCatalog,
  type AllocationStrategyId,
  type FamilyBreakdown,
} from '@/domain/decompose'
import { formatMoney } from '@/domain/pricing'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { cx } from '../shared/primitives'

const componentKey = (b: FamilyBreakdown, kind: string, value: string) =>
  `${b.labId}|${b.family}|${b.design}|${kind}|${value}`
const baseKey = (b: FamilyBreakdown) => `${b.labId}|${b.family}|${b.design}|base`

export function AdminDecomposition() {
  const products = useCatalogStore((s) => s.products)
  const labs = useCatalogStore((s) => s.labs)
  const pricing = useSettingsStore((s) => s.pricing)
  const componentPrices = useSettingsStore((s) => s.componentPrices)
  const setComponentPrice = useSettingsStore((s) => s.setComponentPrice)
  const resetComponentPrices = useSettingsStore((s) => s.resetComponentPrices)

  const [labId, setLabId] = useState('')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [target, setTarget] = useState('')
  const [strategy, setStrategy] = useState<AllocationStrategyId>('proportionnelle')

  const breakdowns = useMemo(() => decomposeCatalog(products), [products])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return breakdowns
      .filter((b) => !labId || b.labId === labId)
      .filter((b) => !q || b.family.toLowerCase().includes(q))
  }, [breakdowns, labId, query])

  const selected = visible.find((b) => b.id === selectedId) ?? visible[0]

  const costOf = (b: FamilyBreakdown, kind: string, value: string, fallback: number) =>
    componentPrices[componentKey(b, kind, value)] ?? fallback
  const baseCostOf = (b: FamilyBreakdown) => componentPrices[baseKey(b)] ?? b.basePriceHt

  const allocation = useMemo(() => {
    if (!selected || target === '') return null
    const value = Number(target.replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) return null
    return allocatePrice(
      {
        targetTtc: value,
        baseCostHt: baseCostOf(selected),
        components: selected.components
          .filter((c) => c.reliable)
          .map((c) => ({
            kind: c.kind,
            label: c.label,
            supplementHt: costOf(selected, c.kind, c.key, c.supplementHt),
          })),
      },
      strategy,
    )
  }, [selected, target, strategy, componentPrices])

  if (!products.length) {
    return (
      <>
        <PageHeader title="Décomposition des prix" />
        <Banner tone="info" title="Aucun catalogue chargé">
          Importez un catalogue verres : la décomposition se déduit des écarts de tarif entre
          références d’une même gamme.
        </Banner>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Décomposition des prix"
        subtitle="Le verrier vend des références complètes. Ici, chaque poste redevient éditable séparément."
        actions={
          Object.keys(componentPrices).length > 0 ? (
            <button type="button" className="console-btn" onClick={() => void resetComponentPrices()}>
              Tout réinitialiser
            </button>
          ) : undefined
        }
      />

      <Banner tone="info" title="D’où viennent ces montants">
        Au sein d’une gamme, deux références qui ne diffèrent que par l’indice donnent le prix de
        l’amincissement ; deux qui ne diffèrent que par le traitement donnent le prix du traitement.
        Chaque ligne indique sur combien de comparaisons elle repose. Un supplément incohérent est
        signalé plutôt qu’appliqué.
      </Banner>

      <div className="mt-5 grid gap-5 xl:grid-cols-[320px_1fr]">
        <div className="space-y-3">
          <div className="grid gap-2">
            {labs.length > 1 && (
              <select className="console-field" value={labId} onChange={(e) => setLabId(e.target.value)}>
                <option value="">Tous les laboratoires</option>
                {labs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            <input
              className="console-field"
              placeholder="Chercher une gamme"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="max-h-[560px] space-y-1.5 overflow-y-auto pr-1">
            {visible.slice(0, 120).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedId(b.id)}
                className={cx(
                  'console-card w-full p-3 text-left transition-colors hover:border-console-accent/40',
                  selected?.id === b.id && 'border-console-accent',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{b.family}</span>
                  <span className="num shrink-0 text-xs text-console-mute">{b.productCount}</span>
                </div>
                <div className="mt-0.5 text-2xs text-console-mute">
                  {b.design} · verre nu {formatMoney(baseCostOf(b))} HT
                </div>
              </button>
            ))}
            {visible.length === 0 && (
              <p className="text-sm text-console-mute">Aucune gamme ne correspond.</p>
            )}
          </div>
        </div>

        {selected && (
          <div className="space-y-5">
            <Card
              title={`${selected.family} — ${selected.design}`}
              description={`${selected.productCount} références du catalogue, réduites à un verre nu et ${selected.components.length} suppléments.`}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr>
                      <th className="table-head">Poste</th>
                      <th className="table-head">Détail</th>
                      <th className="table-head text-right">Déduit du catalogue</th>
                      <th className="table-head text-right">Prix retenu HT</th>
                      <th className="table-head text-right">Fiabilité</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-console-line">
                    <tr className="bg-console-accentSoft/40">
                      <td className="table-cell font-medium">Verre nu</td>
                      <td className="table-cell text-console-mute">
                        Indice {selected.baseIndex ?? '—'} · {selected.baseLabel}
                      </td>
                      <td className="table-cell num text-right text-console-mute">
                        {formatMoney(selected.basePriceHt)}
                      </td>
                      <td className="table-cell text-right">
                        <input
                          className="console-field num w-28 text-right"
                          inputMode="decimal"
                          placeholder={String(selected.basePriceHt)}
                          value={componentPrices[baseKey(selected)] ?? ''}
                          onChange={(e) =>
                            void setComponentPrice(
                              baseKey(selected),
                              e.target.value === '' ? null : Number(e.target.value.replace(',', '.')),
                            )
                          }
                        />
                      </td>
                      <td className="table-cell text-right">
                        <Tag tone="ok">Référence</Tag>
                      </td>
                    </tr>

                    {selected.components.map((c) => {
                      const key = componentKey(selected, c.kind, c.key)
                      return (
                        <tr key={key} className={cx(!c.reliable && 'bg-rust-500/[0.05]')}>
                          <td className="table-cell">{COMPONENT_LABELS[c.kind]}</td>
                          <td className="table-cell text-console-mute">{c.label}</td>
                          <td className="table-cell num text-right text-console-mute">
                            {formatMoney(c.supplementHt)}
                          </td>
                          <td className="table-cell text-right">
                            <input
                              className="console-field num w-28 text-right"
                              inputMode="decimal"
                              placeholder={String(c.supplementHt)}
                              value={componentPrices[key] ?? ''}
                              onChange={(e) =>
                                void setComponentPrice(
                                  key,
                                  e.target.value === ''
                                    ? null
                                    : Number(e.target.value.replace(',', '.')),
                                )
                              }
                            />
                          </td>
                          <td className="table-cell text-right">
                            {c.reliable ? (
                              <span className="text-2xs text-console-mute">
                                {c.samples} comparaisons
                              </span>
                            ) : (
                              <Tag tone="warn">À confirmer</Tag>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-console-mute">
                Un poste « à confirmer » signifie que le catalogue ne permet pas de trancher : trop
                peu de références comparables, ou écarts contradictoires. Saisissez alors le montant
                que vous voulez retenir.
              </p>
            </Card>

            <Card
              title="Partir du prix de vente"
              description="Annoncez le prix auquel vous voulez vendre l’équipement complet : l’application propose des répartitions cohérentes entre les postes."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Prix de vente visé, TTC">
                  <input
                    className="console-field num"
                    inputMode="decimal"
                    placeholder="par exemple 390"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </Field>
                <Field label="Ce que vous voulez mettre en avant">
                  <select
                    className="console-field"
                    value={strategy}
                    onChange={(e) => setStrategy(e.target.value as AllocationStrategyId)}
                  >
                    {ALLOCATION_STRATEGIES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="mt-2 text-xs text-console-mute">
                {ALLOCATION_STRATEGIES.find((s) => s.id === strategy)?.description}
              </p>

              {allocation && (
                <div className="mt-4 overflow-hidden rounded-lg border border-console-line">
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className="table-head">Poste présenté au client</th>
                        <th className="table-head text-right">Part</th>
                        <th className="table-head text-right">Prix TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-console-line">
                      {allocation.map((line) => (
                        <tr key={`${line.kind}-${line.label}`}>
                          <td className="table-cell">{line.label}</td>
                          <td className="table-cell num text-right text-console-mute">{line.share} %</td>
                          <td className="table-cell num text-right font-medium">
                            {line.priceTtc === 0 ? (
                              <span className="text-jade-600">Offert</span>
                            ) : (
                              formatMoney(line.priceTtc)
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-console-bg">
                        <td className="table-cell font-semibold">Total</td>
                        <td className="table-cell" />
                        <td className="table-cell num text-right font-semibold">
                          {formatMoney(allocation.reduce((s, l) => s + l.priceTtc, 0))}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {target !== '' && !allocation && (
                <p className="mt-3 text-sm text-rust-600">Saisissez un montant supérieur à zéro.</p>
              )}

              <p className="mt-3 text-xs text-console-mute">
                Répartition indicative : elle ne modifie pas vos tarifs tant que vous ne reportez pas
                les montants dans le tableau du dessus. TVA appliquée : {pricing.vatRate} %.
              </p>
            </Card>
          </div>
        )}
      </div>
    </>
  )
}
