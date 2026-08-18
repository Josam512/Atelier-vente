/**
 * Traitements, teintes et prestations.
 *
 * Les majorations affichees viennent des associations EDI : ce sont les vrais
 * tarifs du laboratoire, reference par reference. Un montant a zero signifie
 * que le traitement est deja inclus dans le verre, pas qu'il est inconnu.
 */

import { useMemo, useState } from 'react'
import { computePrice, formatMoney, formatPct } from '@/domain/pricing'
import type { Supplement } from '@/domain/types'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { cx } from '../shared/primitives'

const KIND_LABELS: Record<Supplement['kind'], string> = {
  traitement: 'Traitements',
  teinte: 'Teintes & solaire',
  prestation: 'Prestations',
  autre: 'Autres',
}

export function AdminSupplements() {
  const labs = useCatalogStore((s) => s.labs)
  const supplements = useCatalogStore((s) => s.supplements)
  const exclusionKeys = useCatalogStore((s) => s.exclusionKeys)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)
  const setOverride = useSettingsStore((s) => s.setOverride)

  const [labId, setLabId] = useState('')
  const [kind, setKind] = useState<Supplement['kind'] | ''>('')
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return supplements
      .filter((s) => (!labId || s.labId === labId) && (!kind || s.kind === kind))
      .filter((s) => !q || `${s.code} ${s.label}`.toLowerCase().includes(q))
      .map((s) => {
        const override = overrides.get(s.id)
        const price = computePrice(
          {
            productId: s.id,
            labId: s.labId,
            category: s.kind === 'teinte' ? 'teinte' : s.kind === 'traitement' ? 'traitement' : 'prestation',
            listPriceHt: s.defaultPriceHt ?? null,
          },
          pricing,
          scoped,
          override,
        )
        const conflicts = [...exclusionKeys].filter((k) => k.split('|').includes(s.code)).length
        return { supplement: s, price, override, conflicts }
      })
      .sort((a, b) => a.supplement.label.localeCompare(b.supplement.label, 'fr'))
  }, [supplements, labId, kind, query, overrides, pricing, scoped, exclusionKeys])

  return (
    <>
      <PageHeader
        title="Traitements & teintes"
        subtitle="Suppléments déclarés par les laboratoires, avec leur majoration réelle et leurs incompatibilités."
      />

      {supplements.length === 0 ? (
        <Banner tone="info" title="Aucun supplément">
          Importez un catalogue EDI : les traitements, teintes et prestations sont lus avec leurs
          tarifs et leurs compatibilités.
        </Banner>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:w-2/3">
            <Field label="Laboratoire">
              <select className="console-field" value={labId} onChange={(e) => setLabId(e.target.value)}>
                <option value="">Tous</option>
                {labs.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type">
              <select
                className="console-field"
                value={kind}
                onChange={(e) => setKind(e.target.value as Supplement['kind'] | '')}
              >
                <option value="">Tous</option>
                {Object.entries(KIND_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Recherche">
              <input
                className="console-field"
                placeholder="Nom ou code"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </Field>
          </div>

          <Card title={`${rows.length} supplément(s)`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px]">
                <thead>
                  <tr>
                    <th className="table-head">Supplément</th>
                    <th className="table-head">Type</th>
                    <th className="table-head text-right">Majoration EDI HT</th>
                    <th className="table-head text-right">Plage constatée</th>
                    <th className="table-head text-right">Remise %</th>
                    <th className="table-head text-right">Coefficient</th>
                    <th className="table-head text-right">Prix client TTC</th>
                    <th className="table-head text-right">Marge</th>
                    <th className="table-head text-right">Incompat.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-console-line">
                  {rows.map(({ supplement: s, price, override, conflicts }) => (
                    <tr key={s.id} className={cx(override && 'bg-console-accentSoft/40')}>
                      <td className="table-cell">
                        <div className="flex items-center gap-1.5">
                          <span className="num text-2xs text-console-mute">{s.code}</span>
                          <span className="font-medium">{s.label}</span>
                        </div>
                        <div className="mt-0.5 flex gap-1">
                          {s.photochromic && <Tag>Photochromique</Tag>}
                          {s.polarized && <Tag>Polarisant</Tag>}
                          {s.blueFilter && <Tag>Lumière bleue</Tag>}
                          {s.mirror && <Tag>Miroir</Tag>}
                          {s.gradient && <Tag>Dégradé</Tag>}
                          {s.solarCategory ? <Tag>Cat. {s.solarCategory}</Tag> : null}
                        </div>
                      </td>
                      <td className="table-cell text-console-mute">{KIND_LABELS[s.kind]}</td>
                      <td className="table-cell num text-right">
                        {s.defaultPriceHt == null ? (
                          '—'
                        ) : s.defaultPriceHt === 0 ? (
                          <span className="text-jade-600">Inclus</span>
                        ) : (
                          formatMoney(s.defaultPriceHt)
                        )}
                      </td>
                      <td className="table-cell num text-right text-xs text-console-mute">
                        {s.priceMinHt == null
                          ? '—'
                          : s.priceMinHt === s.priceMaxHt
                            ? formatMoney(s.priceMinHt)
                            : `${formatMoney(s.priceMinHt)} → ${formatMoney(s.priceMaxHt)}`}
                      </td>
                      <td className="table-cell text-right">
                        <input
                          className="console-field num w-20 text-right"
                          inputMode="decimal"
                          placeholder={String(price.discountPct)}
                          value={override?.discountPct ?? ''}
                          onChange={(e) =>
                            void setOverride(s.id, {
                              discountPct: e.target.value === '' ? undefined : Number(e.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="table-cell text-right">
                        <input
                          className="console-field num w-20 text-right"
                          inputMode="decimal"
                          placeholder={String(price.coefficient)}
                          value={override?.coefficient ?? ''}
                          onChange={(e) =>
                            void setOverride(s.id, {
                              coefficient: e.target.value === '' ? undefined : Number(e.target.value),
                            })
                          }
                        />
                      </td>
                      <td className="table-cell num text-right font-medium">
                        {price.sellingPriceTtc === 0 ? (
                          <span className="text-jade-600">Inclus</span>
                        ) : (
                          formatMoney(price.sellingPriceTtc)
                        )}
                      </td>
                      <td className="table-cell num text-right text-console-mute">
                        {formatPct(price.marginPct)}
                      </td>
                      <td className="table-cell num text-right text-console-mute">{conflicts || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  )
}
