/**
 * Remises et coefficients.
 *
 * Trois portees : globale, laboratoire, categorie — la remise individuelle
 * se regle directement sur la ligne du verre, dans Produits & prix. Le
 * simulateur montre en direct l'effet d'un reglage sur un tarif donne.
 */

import { useMemo, useState } from 'react'
import {
  PRICE_CATEGORY_LABELS,
  ROUNDING_LABELS,
  computePrice,
  formatMoney,
  formatPct,
  type PriceCategory,
  type RoundingMode,
} from '@/domain/pricing'
import { categoryOf } from '@/domain/classify'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, Field, PageHeader } from './AdminPrimitives'

const CATEGORIES = Object.keys(PRICE_CATEGORY_LABELS) as PriceCategory[]

export function AdminRemises() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const setPricing = useSettingsStore((s) => s.setPricing)
  const setScoped = useSettingsStore((s) => s.setScoped)

  const [simulation, setSimulation] = useState({ listPriceHt: '132', category: 'progressif' as PriceCategory })

  const counts = useMemo(() => {
    const map = new Map<PriceCategory, number>()
    for (const p of products) {
      const c = categoryOf(p)
      map.set(c, (map.get(c) ?? 0) + 1)
    }
    return map
  }, [products])

  const preview = useMemo(() => {
    const listPriceHt = simulation.listPriceHt === '' ? null : Number(simulation.listPriceHt)
    return computePrice(
      {
        productId: 'simulation',
        labId: labs[0]?.id ?? '',
        category: simulation.category,
        listPriceHt,
      },
      pricing,
      scoped,
    )
  }, [simulation, pricing, scoped, labs])

  return (
    <>
      <PageHeader
        title="Remises & coefficients"
        subtitle="Le niveau le plus précis gagne : produit, puis catégorie, puis laboratoire, puis global."
      />

      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Card title="Règles globales">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="TVA %" hint="Appliquée au passage HT → TTC">
                <input
                  className="console-field num"
                  inputMode="decimal"
                  value={pricing.vatRate}
                  onChange={(e) => void setPricing({ vatRate: Number(e.target.value) || 0 })}
                />
              </Field>
              <Field label="Remise globale %" hint="Utilisée si aucune règle plus précise n’existe">
                <input
                  className="console-field num"
                  inputMode="decimal"
                  value={pricing.globalDiscountPct}
                  onChange={(e) => void setPricing({ globalDiscountPct: Number(e.target.value) || 0 })}
                />
              </Field>
              <Field label="Coefficient global" hint="Multiplicateur appliqué au prix de revient">
                <input
                  className="console-field num"
                  inputMode="decimal"
                  value={pricing.globalCoefficient}
                  onChange={(e) => void setPricing({ globalCoefficient: Number(e.target.value) || 1 })}
                />
              </Field>
              <Field label="Arrondi commercial">
                <select
                  className="console-field"
                  value={pricing.rounding}
                  onChange={(e) => void setPricing({ rounding: e.target.value as RoundingMode })}
                >
                  {Object.entries(ROUNDING_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Arrondir sur">
                <select
                  className="console-field"
                  value={pricing.roundOn}
                  onChange={(e) => void setPricing({ roundOn: e.target.value as 'ht' | 'ttc' })}
                >
                  <option value="ttc">Le prix TTC</option>
                  <option value="ht">Le prix HT</option>
                </select>
              </Field>
            </div>
          </Card>

          <Card
            title="Par catégorie"
            description="C’est ici que se règlent « −12 % sur les progressifs », « −5 % sur l’unifocal stock »."
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr>
                    <th className="table-head">Catégorie</th>
                    <th className="table-head text-right">Références</th>
                    <th className="table-head text-right">Remise %</th>
                    <th className="table-head text-right">Coefficient</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-console-line">
                  {CATEGORIES.map((c) => (
                    <tr key={c}>
                      <td className="table-cell font-medium">{PRICE_CATEGORY_LABELS[c]}</td>
                      <td className="table-cell num text-right text-console-mute">{counts.get(c) ?? 0}</td>
                      <td className="table-cell text-right">
                        <input
                          className="console-field num w-24 text-right"
                          inputMode="decimal"
                          placeholder="—"
                          value={scoped.categoryDiscountPct[c] ?? ''}
                          onChange={(e) =>
                            void setScoped({
                              categoryDiscountPct: {
                                ...scoped.categoryDiscountPct,
                                [c]: e.target.value === '' ? undefined : Number(e.target.value),
                              },
                            })
                          }
                        />
                      </td>
                      <td className="table-cell text-right">
                        <input
                          className="console-field num w-24 text-right"
                          inputMode="decimal"
                          placeholder={String(pricing.globalCoefficient)}
                          value={scoped.categoryCoefficient[c] ?? ''}
                          onChange={(e) =>
                            void setScoped({
                              categoryCoefficient: {
                                ...scoped.categoryCoefficient,
                                [c]: e.target.value === '' ? undefined : Number(e.target.value),
                              },
                            })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="Par laboratoire">
            {labs.length === 0 ? (
              <p className="text-sm text-console-mute">Importez d’abord un catalogue.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px]">
                  <thead>
                    <tr>
                      <th className="table-head">Laboratoire</th>
                      <th className="table-head text-right">Remise %</th>
                      <th className="table-head text-right">Coefficient</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-console-line">
                    {labs.map((l) => (
                      <tr key={l.id}>
                        <td className="table-cell font-medium">{l.name}</td>
                        <td className="table-cell text-right">
                          <input
                            className="console-field num w-24 text-right"
                            inputMode="decimal"
                            placeholder="—"
                            value={scoped.labDiscountPct[l.id] ?? ''}
                            onChange={(e) =>
                              void setScoped({
                                labDiscountPct: {
                                  ...scoped.labDiscountPct,
                                  [l.id]: e.target.value === '' ? 0 : Number(e.target.value),
                                },
                              })
                            }
                          />
                        </td>
                        <td className="table-cell text-right">
                          <input
                            className="console-field num w-24 text-right"
                            inputMode="decimal"
                            placeholder={String(pricing.globalCoefficient)}
                            value={scoped.labCoefficient[l.id] ?? ''}
                            onChange={(e) =>
                              void setScoped({
                                labCoefficient: {
                                  ...scoped.labCoefficient,
                                  [l.id]: e.target.value === '' ? 0 : Number(e.target.value),
                                },
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Simulateur" description="Effet immédiat des règles sur un tarif donné.">
            <div className="grid gap-3">
              <Field label="Tarif fournisseur HT">
                <input
                  className="console-field num"
                  inputMode="decimal"
                  value={simulation.listPriceHt}
                  onChange={(e) => setSimulation({ ...simulation, listPriceHt: e.target.value })}
                />
              </Field>
              <Field label="Catégorie">
                <select
                  className="console-field"
                  value={simulation.category}
                  onChange={(e) => setSimulation({ ...simulation, category: e.target.value as PriceCategory })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {PRICE_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <dl className="mt-4 space-y-2 text-sm">
              {(
                [
                  ['Remise appliquée', `${formatPct(preview.discountPct)} (${preview.discountOrigin})`],
                  ['Prix de revient HT', formatMoney(preview.retainedCostHt)],
                  ['Coefficient', `${preview.coefficient} (${preview.coefficientOrigin})`],
                  ['Prix avant arrondi', formatMoney(preview.rawSellingPriceHt)],
                  ['Prix de vente HT', formatMoney(preview.sellingPriceHt)],
                  ['Prix de vente TTC', formatMoney(preview.sellingPriceTtc)],
                  ['Marge', formatMoney(preview.marginEur)],
                  ['Taux de marge', formatPct(preview.marginPct)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-console-line pb-1.5">
                  <dt className="text-console-mute">{label}</dt>
                  <dd className="num font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Banner tone="info" title="Ordre de priorité">
            Remise : produit → sous-catégorie → catégorie → laboratoire → globale.
            <br />
            Coefficient : produit → catégorie → laboratoire → global.
            <br />
            Un prix de revient forcé ignore toutes les remises.
          </Banner>
        </div>
      </div>
    </>
  )
}
