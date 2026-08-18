/**
 * Offres & deuxieme paire.
 *
 * Editeur SI / ALORS complet, avec test immediat sur un panier fictif :
 * on choisit un premier equipement, une deuxieme paire, et on voit si la
 * regle se declenche et ce qu'elle retire du devis.
 */

import { useMemo, useState } from 'react'
import {
  emptyCondition,
  evaluateOffer,
  newOffer,
  type OfferBenefit,
  type OfferRule,
  type QuoteLineSnapshot,
  type RelativeTier,
} from '@/domain/offers'
import { PRICE_CATEGORY_LABELS, formatMoney, type PriceCategory } from '@/domain/pricing'
import { TIER_LABELS, categoryOf, tierOf } from '@/domain/classify'
import type { Tier } from '@/domain/types'
import { useCatalogStore } from '@/state/catalogStore'
import { useCommerceStore } from '@/state/commerceStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { cx } from '../shared/primitives'

const RELATIVE_LABELS: Record<RelativeTier, string> = {
  inferieure: 'Gamme inférieure au premier équipement',
  identique: 'Même gamme que le premier équipement',
  superieure: 'Gamme supérieure au premier équipement',
  libre: 'N’importe quelle gamme',
  liste: 'Liste de références choisie',
}

const BENEFIT_LABELS: Record<OfferBenefit['type'], string> = {
  deuxieme_paire: 'Avantage deuxième paire',
  verre_offert: 'Verre offert',
  traitement_offert: 'Traitement offert',
  supplement_seul: 'Le client ne paie que le supplément',
  remise_pct: 'Remise en pourcentage',
  remise_eur: 'Remise en euros',
  prix_fixe: 'Prix fixe de l’équipement',
}

const newBenefit = (type: OfferBenefit['type']): OfferBenefit => {
  switch (type) {
    case 'deuxieme_paire':
      return {
        type,
        relativeTier: 'inferieure',
        allowedProductIds: [],
        allowedCategories: [],
        lensPricePct: 0,
        freeSupplementCodes: [],
        supplementOnly: false,
      }
    case 'verre_offert':
      return { type, quantity: 2 }
    case 'traitement_offert':
      return { type, supplementCodes: [] }
    case 'supplement_seul':
      return { type, supplementCodes: [], supplementPriceTtc: 49 }
    case 'remise_pct':
      return { type, percent: 10, appliesTo: 'devis' }
    case 'remise_eur':
      return { type, amount: 50 }
    case 'prix_fixe':
      return { type, totalTtc: 399 }
  }
}

export function AdminOffres() {
  const offers = useCommerceStore((s) => s.offers)
  const saveOffer = useCommerceStore((s) => s.saveOffer)
  const deleteOffer = useCommerceStore((s) => s.deleteOffer)
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const supplements = useCatalogStore((s) => s.supplements)

  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = offers.find((o) => o.id === editingId) ?? null

  const create = async () => {
    const offer = newOffer({
      name: 'Deuxième paire progressive',
      clientLabel: 'Deuxième paire offerte',
      description: 'Pour un premier équipement progressif, la seconde paire de gamme inférieure est offerte.',
      when: { ...emptyCondition(), minEquipments: 2, categories: ['progressif'] },
      then: [newBenefit('deuxieme_paire')],
    })
    await saveOffer(offer)
    setEditingId(offer.id)
  }

  return (
    <>
      <PageHeader
        title="Offres & deuxième paire"
        subtitle="Des règles, pas des promotions codées en dur. Chaque offre se teste avant d’être activée."
        actions={
          <button type="button" className="console-btn-primary" onClick={() => void create()}>
            Nouvelle offre
          </button>
        }
      />

      {offers.length === 0 && (
        <Banner tone="info" title="Aucune offre">
          Créez votre première règle : « SI premier équipement progressif premium chez Shamir, ALORS
          deuxième paire de gamme inférieure offerte ».
        </Banner>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-3">
          {offers
            .slice()
            .sort((a, b) => b.priority - a.priority)
            .map((offer) => (
              <button
                key={offer.id}
                type="button"
                onClick={() => setEditingId(offer.id)}
                className={cx(
                  'console-card w-full p-4 text-left transition-colors hover:border-console-accent/40',
                  editingId === offer.id && 'border-console-accent',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{offer.name}</span>
                  <span className="flex items-center gap-1.5">
                    {offer.enabled ? <Tag tone="ok">Active</Tag> : <Tag>Désactivée</Tag>}
                    {offer.stackable ? <Tag>Cumulable</Tag> : <Tag tone="warn">Exclusive</Tag>}
                    <Tag tone="accent">Priorité {offer.priority}</Tag>
                  </span>
                </div>
                <p className="mt-1 text-xs text-console-mute">{offer.clientLabel}</p>
                <p className="mt-1.5 text-2xs text-console-mute">
                  {offer.then.map((b) => BENEFIT_LABELS[b.type]).join(' · ') || 'Aucun avantage défini'}
                </p>
              </button>
            ))}
        </div>

        {editing && (
          <OfferEditor
            key={editing.id}
            offer={editing}
            labs={labs}
            products={products}
            supplements={supplements}
            onSave={saveOffer}
            onDelete={async (id) => {
              await deleteOffer(id)
              setEditingId(null)
            }}
          />
        )}
      </div>
    </>
  )
}

function OfferEditor({
  offer,
  labs,
  products,
  supplements,
  onSave,
  onDelete,
}: {
  offer: OfferRule
  labs: Array<{ id: string; name: string }>
  products: ReturnType<typeof useCatalogStore.getState>['products']
  supplements: ReturnType<typeof useCatalogStore.getState>['supplements']
  onSave: (offer: OfferRule) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<OfferRule>(offer)
  const [testFirst, setTestFirst] = useState<string>('')
  const [testSecond, setTestSecond] = useState<string>('')

  const patch = (p: Partial<OfferRule>) => setDraft({ ...draft, ...p })
  const patchWhen = (p: Partial<OfferRule['when']>) => setDraft({ ...draft, when: { ...draft.when, ...p } })

  const toggleIn = <T,>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const testResult = useMemo(() => {
    const lines: QuoteLineSnapshot[] = []
    const first = products.find((p) => p.id === testFirst)
    const second = products.find((p) => p.id === testSecond)
    if (first) {
      lines.push({
        lineId: 'test1',
        equipment: 1,
        kind: 'verre',
        productId: first.id,
        labId: first.labId,
        category: categoryOf(first),
        tier: tierOf(first),
        index: first.index,
        family: first.family,
        quantity: 2,
        unitPriceTtc: (first.listPriceHt ?? 100) * 2.5 * 1.2,
      })
    }
    if (second) {
      lines.push({
        lineId: 'test2',
        equipment: 2,
        kind: 'verre',
        productId: second.id,
        labId: second.labId,
        category: categoryOf(second),
        tier: tierOf(second),
        index: second.index,
        family: second.family,
        quantity: 2,
        unitPriceTtc: (second.listPriceHt ?? 80) * 2.5 * 1.2,
      })
    }
    if (!lines.length) return null
    return evaluateOffer(draft, { storeId: 'default', lines, now: Date.now() })
  }, [draft, products, testFirst, testSecond])

  const sample = useMemo(() => products.slice(0, 400), [products])

  return (
    <div className="space-y-4">
      <Card
        title="Identité"
        actions={
          <>
            <button type="button" className="console-btn-primary" onClick={() => void onSave(draft)}>
              Enregistrer
            </button>
            <button type="button" className="console-btn-danger" onClick={() => void onDelete(draft.id)}>
              Supprimer
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nom interne">
            <input className="console-field" value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
          </Field>
          <Field label="Phrase montrée au client">
            <input
              className="console-field"
              value={draft.clientLabel}
              onChange={(e) => patch({ clientLabel: e.target.value })}
            />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <input
              className="console-field"
              value={draft.description ?? ''}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </Field>
          <Field label="Priorité" hint="La plus élevée l’emporte entre offres exclusives">
            <input
              className="console-field num"
              inputMode="numeric"
              value={draft.priority}
              onChange={(e) => patch({ priority: Number(e.target.value) || 0 })}
            />
          </Field>
          <div className="flex items-end gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
              Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.stackable}
                onChange={(e) => patch({ stackable: e.target.checked })}
              />
              Cumulable
            </label>
          </div>
          <Field label="Valable à partir du">
            <input
              type="date"
              className="console-field"
              value={draft.activeFrom ?? ''}
              onChange={(e) => patch({ activeFrom: e.target.value || undefined })}
            />
          </Field>
          <Field label="Jusqu’au">
            <input
              type="date"
              className="console-field"
              value={draft.activeTo ?? ''}
              onChange={(e) => patch({ activeTo: e.target.value || undefined })}
            />
          </Field>
        </div>
      </Card>

      <Card title="SI — conditions sur le premier équipement">
        <div className="space-y-4">
          <Field label="Laboratoires">
            <div className="flex flex-wrap gap-1.5">
              {labs.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => patchWhen({ labIds: toggleIn(draft.when.labIds, l.id) })}
                  className={cx(
                    'rounded border px-2 py-1 text-xs transition-colors',
                    draft.when.labIds.includes(l.id)
                      ? 'border-console-accent bg-console-accentSoft text-console-accent'
                      : 'border-console-line text-console-mute hover:bg-console-bg',
                  )}
                >
                  {l.name}
                </button>
              ))}
              {!draft.when.labIds.length && <span className="text-xs text-console-mute">Tous</span>}
            </div>
          </Field>

          <Field label="Catégories">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(PRICE_CATEGORY_LABELS) as PriceCategory[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => patchWhen({ categories: toggleIn(draft.when.categories, c) })}
                  className={cx(
                    'rounded border px-2 py-1 text-xs transition-colors',
                    draft.when.categories.includes(c)
                      ? 'border-console-accent bg-console-accentSoft text-console-accent'
                      : 'border-console-line text-console-mute hover:bg-console-bg',
                  )}
                >
                  {PRICE_CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Niveaux de gamme">
            <div className="flex flex-wrap gap-1.5">
              {(['essentiel', 'confort', 'premium'] as Tier[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => patchWhen({ tiers: toggleIn(draft.when.tiers, t) })}
                  className={cx(
                    'rounded border px-2 py-1 text-xs transition-colors',
                    draft.when.tiers.includes(t)
                      ? 'border-console-accent bg-console-accentSoft text-console-accent'
                      : 'border-console-line text-console-mute hover:bg-console-bg',
                  )}
                >
                  {TIER_LABELS[t]}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Indice minimum">
              <input
                className="console-field num"
                inputMode="decimal"
                placeholder="—"
                value={draft.when.minIndex ?? ''}
                onChange={(e) => patchWhen({ minIndex: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </Field>
            <Field label="Indice maximum">
              <input
                className="console-field num"
                inputMode="decimal"
                placeholder="—"
                value={draft.when.maxIndex ?? ''}
                onChange={(e) => patchWhen({ maxIndex: e.target.value === '' ? undefined : Number(e.target.value) })}
              />
            </Field>
            <Field label="Nombre d’équipements">
              <input
                className="console-field num"
                inputMode="numeric"
                value={draft.when.minEquipments}
                onChange={(e) => patchWhen({ minEquipments: Number(e.target.value) || 1 })}
              />
            </Field>
            <Field label="Devis minimum TTC">
              <input
                className="console-field num"
                inputMode="decimal"
                placeholder="—"
                value={draft.when.minTotalTtc ?? ''}
                onChange={(e) =>
                  patchWhen({ minTotalTtc: e.target.value === '' ? undefined : Number(e.target.value) })
                }
              />
            </Field>
          </div>

          <Field label="Traitements obligatoires sur le premier équipement">
            <select
              className="console-field"
              value=""
              onChange={(e) => {
                if (!e.target.value) return
                patchWhen({ requiredSupplementCodes: toggleIn(draft.when.requiredSupplementCodes, e.target.value) })
              }}
            >
              <option value="">Ajouter un traitement…</option>
              {supplements
                .filter((s) => s.kind === 'traitement')
                .map((s) => (
                  <option key={s.id} value={s.code}>
                    {s.label}
                  </option>
                ))}
            </select>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {draft.when.requiredSupplementCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="rounded border border-console-accent bg-console-accentSoft px-2 py-0.5 text-xs text-console-accent"
                  onClick={() =>
                    patchWhen({ requiredSupplementCodes: draft.when.requiredSupplementCodes.filter((c) => c !== code) })
                  }
                >
                  {supplements.find((s) => s.code === code)?.label ?? code} ×
                </button>
              ))}
            </div>
          </Field>
        </div>
      </Card>

      <Card
        title="ALORS — avantages accordés"
        actions={
          <select
            className="console-field w-56"
            value=""
            onChange={(e) => {
              if (!e.target.value) return
              patch({ then: [...draft.then, newBenefit(e.target.value as OfferBenefit['type'])] })
            }}
          >
            <option value="">Ajouter un avantage…</option>
            {Object.entries(BENEFIT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        }
      >
        {draft.then.length === 0 && <p className="text-sm text-console-mute">Aucun avantage défini.</p>}
        <div className="space-y-3">
          {draft.then.map((benefit, i) => (
            <div key={i} className="rounded-lg border border-console-line p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium">{BENEFIT_LABELS[benefit.type]}</span>
                <button
                  type="button"
                  className="text-xs text-rust-600"
                  onClick={() => patch({ then: draft.then.filter((_, j) => j !== i) })}
                >
                  Retirer
                </button>
              </div>
              <BenefitFields
                benefit={benefit}
                supplements={supplements}
                onChange={(b) => patch({ then: draft.then.map((x, j) => (j === i ? b : x)) })}
              />
            </div>
          ))}
        </div>
      </Card>

      <Card title="Tester l’offre" description="Panier fictif : choisissez un premier équipement et une deuxième paire.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Premier équipement">
            <select className="console-field" value={testFirst} onChange={(e) => setTestFirst(e.target.value)}>
              <option value="">—</option>
              {sample.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.rawName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Deuxième paire">
            <select className="console-field" value={testSecond} onChange={(e) => setTestSecond(e.target.value)}>
              <option value="">—</option>
              {sample.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.rawName}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {testResult && (
          <div className="mt-4">
            <Banner tone={testResult.eligible ? 'ok' : 'warn'} title={testResult.eligible ? 'Offre déclenchée' : 'Offre non déclenchée'}>
              <ul className="mt-1 space-y-0.5">
                {testResult.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
                {testResult.applied.map((a) => (
                  <li key={a.label} className="num font-medium">
                    {a.label} · −{formatMoney(a.discountTtc)}
                  </li>
                ))}
              </ul>
              {testResult.totalDiscountTtc > 0 && (
                <p className="num mt-2 font-semibold">
                  Économie totale pour le client : {formatMoney(testResult.totalDiscountTtc)}
                </p>
              )}
            </Banner>
          </div>
        )}
      </Card>
    </div>
  )
}

function BenefitFields({
  benefit,
  supplements,
  onChange,
}: {
  benefit: OfferBenefit
  supplements: ReturnType<typeof useCatalogStore.getState>['supplements']
  onChange: (b: OfferBenefit) => void
}) {
  switch (benefit.type) {
    case 'deuxieme_paire':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Gamme autorisée">
            <select
              className="console-field"
              value={benefit.relativeTier}
              onChange={(e) => onChange({ ...benefit, relativeTier: e.target.value as RelativeTier })}
            >
              {Object.entries(RELATIVE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Part du prix payée par le client %" hint="0 = verres offerts, 50 = moitié prix">
            <input
              className="console-field num"
              inputMode="decimal"
              value={benefit.lensPricePct}
              onChange={(e) => onChange({ ...benefit, lensPricePct: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Ou prix fixe TTC de la deuxième paire">
            <input
              className="console-field num"
              inputMode="decimal"
              placeholder="—"
              value={benefit.lensFixedPriceTtc ?? ''}
              onChange={(e) =>
                onChange({
                  ...benefit,
                  lensFixedPriceTtc: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
            />
          </Field>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={benefit.supplementOnly}
                onChange={(e) => onChange({ ...benefit, supplementOnly: e.target.checked })}
              />
              Le client ne paie que le traitement
            </label>
          </div>
          <Field label="Traitements offerts sur la deuxième paire" className="sm:col-span-2">
            <select
              className="console-field"
              value=""
              onChange={(e) => {
                if (!e.target.value) return
                onChange({
                  ...benefit,
                  freeSupplementCodes: benefit.freeSupplementCodes.includes(e.target.value)
                    ? benefit.freeSupplementCodes
                    : [...benefit.freeSupplementCodes, e.target.value],
                })
              }}
            >
              <option value="">Ajouter…</option>
              {supplements.map((s) => (
                <option key={s.id} value={s.code}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {benefit.freeSupplementCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="rounded border border-console-accent bg-console-accentSoft px-2 py-0.5 text-xs text-console-accent"
                  onClick={() =>
                    onChange({ ...benefit, freeSupplementCodes: benefit.freeSupplementCodes.filter((c) => c !== code) })
                  }
                >
                  {supplements.find((s) => s.code === code)?.label ?? code} ×
                </button>
              ))}
            </div>
          </Field>
        </div>
      )
    case 'verre_offert':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre de verres offerts">
            <input
              className="console-field num"
              inputMode="numeric"
              value={benefit.quantity}
              onChange={(e) => onChange({ ...benefit, quantity: Number(e.target.value) || 1 })}
            />
          </Field>
          <Field label="Prix unitaire TTC maximum">
            <input
              className="console-field num"
              inputMode="decimal"
              placeholder="—"
              value={benefit.maxUnitPriceTtc ?? ''}
              onChange={(e) =>
                onChange({ ...benefit, maxUnitPriceTtc: e.target.value === '' ? undefined : Number(e.target.value) })
              }
            />
          </Field>
        </div>
      )
    case 'traitement_offert':
    case 'supplement_seul':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Traitements concernés">
            <select
              className="console-field"
              value=""
              onChange={(e) => {
                if (!e.target.value) return
                onChange({
                  ...benefit,
                  supplementCodes: benefit.supplementCodes.includes(e.target.value)
                    ? benefit.supplementCodes
                    : [...benefit.supplementCodes, e.target.value],
                })
              }}
            >
              <option value="">Ajouter…</option>
              {supplements.map((s) => (
                <option key={s.id} value={s.code}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {benefit.supplementCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="rounded border border-console-accent bg-console-accentSoft px-2 py-0.5 text-xs text-console-accent"
                  onClick={() =>
                    onChange({ ...benefit, supplementCodes: benefit.supplementCodes.filter((c) => c !== code) })
                  }
                >
                  {supplements.find((s) => s.code === code)?.label ?? code} ×
                </button>
              ))}
            </div>
          </Field>
          {benefit.type === 'supplement_seul' && (
            <Field label="Prix TTC du supplément">
              <input
                className="console-field num"
                inputMode="decimal"
                value={benefit.supplementPriceTtc}
                onChange={(e) => onChange({ ...benefit, supplementPriceTtc: Number(e.target.value) || 0 })}
              />
            </Field>
          )}
        </div>
      )
    case 'remise_pct':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pourcentage">
            <input
              className="console-field num"
              inputMode="decimal"
              value={benefit.percent}
              onChange={(e) => onChange({ ...benefit, percent: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Périmètre">
            <select
              className="console-field"
              value={benefit.appliesTo}
              onChange={(e) => onChange({ ...benefit, appliesTo: e.target.value as typeof benefit.appliesTo })}
            >
              <option value="devis">Tout le devis</option>
              <option value="verres">Les verres</option>
              <option value="traitements">Traitements et teintes</option>
              <option value="monture">La monture</option>
            </select>
          </Field>
        </div>
      )
    case 'remise_eur':
      return (
        <Field label="Montant en euros">
          <input
            className="console-field num"
            inputMode="decimal"
            value={benefit.amount}
            onChange={(e) => onChange({ ...benefit, amount: Number(e.target.value) || 0 })}
          />
        </Field>
      )
    case 'prix_fixe':
      return (
        <Field label="Prix total TTC">
          <input
            className="console-field num"
            inputMode="decimal"
            value={benefit.totalTtc}
            onChange={(e) => onChange({ ...benefit, totalTtc: Number(e.target.value) || 0 })}
          />
        </Field>
      )
  }
}
