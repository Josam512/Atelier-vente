/**
 * Produits & prix.
 *
 * La table affiche l'integralite du catalogue, pas un echantillon : 12 000
 * references restent fluides grace a une fenetre virtuelle. Chaque ligne
 * accepte une remise individuelle, un prix de revient force, un coefficient
 * propre et un prix de vente impose, en plus des regles globales.
 */

import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { categoryOf, subCategoryOf, tierOf, TIER_LABELS } from '@/domain/classify'
import {
  PRICE_CATEGORY_LABELS,
  computePrice,
  formatMoney,
  formatPct,
  type PriceCategory,
} from '@/domain/pricing'
import type { LensProduct } from '@/domain/types'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { cx } from '../shared/primitives'

const ROW_HEIGHT = 44
const OVERSCAN = 8

type SortKey = 'name' | 'list' | 'cost' | 'sell' | 'margin'

export function AdminProduits() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const upsertProduct = useCatalogStore((s) => s.upsertProduct)
  const removeProduct = useCatalogStore((s) => s.removeProduct)

  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)
  const setOverride = useSettingsStore((s) => s.setOverride)
  const clearOverride = useSettingsStore((s) => s.clearOverride)
  const bulkOverride = useSettingsStore((s) => s.bulkOverride)

  const [labId, setLabId] = useState('')
  const [category, setCategory] = useState<PriceCategory | ''>('')
  const [index, setIndex] = useState('')
  const [query, setQuery] = useState('')
  const [onlyOverridden, setOnlyOverridden] = useState(false)
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [sort, setSort] = useState<SortKey>('name')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [scrollTop, setScrollTop] = useState(0)
  const [showManual, setShowManual] = useState(false)
  const [bulk, setBulk] = useState({ discountPct: '', coefficient: '', costHtOverride: '' })

  const viewportRef = useRef<HTMLDivElement>(null)
  const deferredQuery = useDeferredValue(query)

  const indexes = useMemo(
    () => [...new Set(products.map((p) => p.index).filter((v): v is number => v != null))].sort((a, b) => a - b),
    [products],
  )

  const rows = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase()
    const out: Array<{ product: LensProduct; price: ReturnType<typeof computePrice>; category: PriceCategory }> = []
    for (const p of products) {
      if (labId && p.labId !== labId) continue
      const cat = categoryOf(p)
      if (category && cat !== category) continue
      if (index && String(p.index) !== index) continue
      const override = overrides.get(p.id)
      if (onlyOverridden && !override) continue
      if (q) {
        // Le libelle court du fournisseur est abrege ("Auto III") alors que le
        // nom commercial complet ("Autograph III") ne vit que dans la
        // description EDI : les deux doivent etre cherchables.
        const hay =
          `${p.supplierCode} ${p.rawName} ${p.displayName} ${p.family ?? ''} ${p.description ?? ''}`.toLowerCase()
        if (!hay.includes(q)) continue
      }
      const price = computePrice(
        {
          productId: p.id,
          labId: p.labId,
          category: cat,
          subCategory: subCategoryOf(p),
          listPriceHt: p.listPriceHt ?? null,
        },
        pricing,
        scoped,
        override,
      )
      if (onlyMissing && !price.missingPrice) continue
      out.push({ product: p, price, category: cat })
    }
    out.sort((a, b) => {
      switch (sort) {
        case 'list':
          return (b.price.listPriceHt ?? -1) - (a.price.listPriceHt ?? -1)
        case 'cost':
          return (b.price.retainedCostHt ?? -1) - (a.price.retainedCostHt ?? -1)
        case 'sell':
          return (b.price.sellingPriceTtc ?? -1) - (a.price.sellingPriceTtc ?? -1)
        case 'margin':
          return (b.price.marginPct ?? -1) - (a.price.marginPct ?? -1)
        default:
          return a.product.rawName.localeCompare(b.product.rawName, 'fr')
      }
    })
    return out
  }, [products, labId, category, index, deferredQuery, onlyOverridden, onlyMissing, overrides, pricing, scoped, sort])

  const viewportHeight = 560
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const end = Math.min(rows.length, start + Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2)
  const visible = rows.slice(start, end)

  const totals = useMemo(() => {
    let margin = 0
    let counted = 0
    for (const r of rows) {
      if (r.price.marginPct != null) {
        margin += r.price.marginPct
        counted++
      }
    }
    return { averageMargin: counted ? margin / counted : null, missing: rows.filter((r) => r.price.missingPrice).length }
  }, [rows])

  const toggleSelect = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelected(next)
  }

  const applyBulk = async () => {
    const patch: Record<string, number | undefined> = {}
    if (bulk.discountPct !== '') patch.discountPct = Number(bulk.discountPct)
    if (bulk.coefficient !== '') patch.coefficient = Number(bulk.coefficient)
    if (bulk.costHtOverride !== '') patch.costHtOverride = Number(bulk.costHtOverride)
    if (!Object.keys(patch).length) return
    const ids = selected.size ? [...selected] : rows.map((r) => r.product.id)
    await bulkOverride(ids, patch)
    setBulk({ discountPct: '', coefficient: '', costHtOverride: '' })
  }

  return (
    <>
      <PageHeader
        title="Produits & prix"
        subtitle="Toutes les références du catalogue, éditables une par une, en plus des règles globales."
        actions={
          <>
            <button type="button" className="console-btn" onClick={() => setShowManual(!showManual)}>
              {showManual ? 'Fermer' : 'Ajouter un produit manuel'}
            </button>
          </>
        }
      />

      {showManual && <ManualProductForm labs={labs} onCreate={upsertProduct} onDone={() => setShowManual(false)} />}

      <div className="mb-4 grid gap-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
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
        <Field label="Catégorie">
          <select
            className="console-field"
            value={category}
            onChange={(e) => setCategory(e.target.value as PriceCategory | '')}
          >
            <option value="">Toutes</option>
            {Object.entries(PRICE_CATEGORY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Indice">
          <select className="console-field" value={index} onChange={(e) => setIndex(e.target.value)}>
            <option value="">Tous</option>
            {indexes.map((i) => (
              <option key={i} value={String(i)}>
                {i}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Recherche" className="lg:col-span-2">
          <input
            className="console-field"
            placeholder="Code fournisseur, libellé, famille…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Field label="Tri">
          <select className="console-field" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            <option value="name">Libellé</option>
            <option value="list">Tarif EDI</option>
            <option value="cost">Prix de revient</option>
            <option value="sell">Prix de vente</option>
            <option value="margin">Taux de marge</option>
          </select>
        </Field>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onlyOverridden} onChange={(e) => setOnlyOverridden(e.target.checked)} />
          Réglages manuels uniquement
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
          Sans tarif fournisseur
        </label>
        <span className="num text-console-mute">
          {rows.length.toLocaleString('fr-FR')} référence(s) affichée(s) sur {products.length.toLocaleString('fr-FR')}
        </span>
        {totals.averageMargin != null && (
          <span className="num text-console-mute">Taux de marge moyen {formatPct(totals.averageMargin)}</span>
        )}
        {selected.size > 0 && <Tag tone="accent">{selected.size} sélectionnée(s)</Tag>}
      </div>

      <Card
        title="Actions de masse"
        description={
          selected.size
            ? `Appliqué aux ${selected.size} référence(s) cochées.`
            : `Appliqué aux ${rows.length.toLocaleString('fr-FR')} référence(s) actuellement filtrées.`
        }
        className="mb-4"
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Remise individuelle %">
            <input
              className="console-field num"
              inputMode="decimal"
              placeholder="—"
              value={bulk.discountPct}
              onChange={(e) => setBulk({ ...bulk, discountPct: e.target.value })}
            />
          </Field>
          <Field label="Coefficient">
            <input
              className="console-field num"
              inputMode="decimal"
              placeholder="—"
              value={bulk.coefficient}
              onChange={(e) => setBulk({ ...bulk, coefficient: e.target.value })}
            />
          </Field>
          <Field label="Prix de revient HT forcé">
            <input
              className="console-field num"
              inputMode="decimal"
              placeholder="—"
              value={bulk.costHtOverride}
              onChange={(e) => setBulk({ ...bulk, costHtOverride: e.target.value })}
            />
          </Field>
          <div className="flex items-end gap-2">
            <button type="button" className="console-btn-primary" onClick={() => void applyBulk()}>
              Appliquer
            </button>
            {selected.size > 0 && (
              <button type="button" className="console-btn" onClick={() => setSelected(new Set())}>
                Désélectionner
              </button>
            )}
          </div>
        </div>
      </Card>

      {totals.missing > 0 && (
        <div className="mb-4">
          <Banner tone="warn" title="Tarifs fournisseur manquants">
            {totals.missing} référence(s) sans tarif dans le fichier EDI. Elles affichent «&nbsp;—&nbsp;»
            plutôt qu’un montant inventé : saisissez le tarif HT dans la colonne correspondante.
          </Banner>
        </div>
      )}

      <div className="console-card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1080px]">
            <div className="grid grid-cols-[32px_minmax(190px,2fr)_96px_88px_84px_88px_92px_88px_92px_84px_58px] items-center gap-1.5 border-b border-console-line bg-console-bg px-3 py-2 text-2xs font-semibold uppercase tracking-[0.08em] text-console-mute">
              <span />
              <span>Référence</span>
              <span>Catégorie</span>
              <span className="text-right">Tarif EDI HT</span>
              <span className="text-right">Remise %</span>
              <span className="text-right">PR HT forcé</span>
              <span className="text-right">PR retenu</span>
              <span className="text-right">Coefficient</span>
              <span className="text-right">PV TTC</span>
              <span className="text-right">Marge</span>
              <span />
            </div>

            <div
              ref={viewportRef}
              className="relative overflow-y-auto"
              style={{ height: viewportHeight }}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            >
              <div style={{ height: rows.length * ROW_HEIGHT }}>
                <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
                  {visible.map(({ product, price, category: cat }) => {
                    const override = overrides.get(product.id)
                    return (
                      <div
                        key={product.id}
                        className={cx(
                          'grid grid-cols-[32px_minmax(190px,2fr)_96px_88px_84px_88px_92px_88px_92px_84px_58px] items-center gap-2 border-b border-console-line px-3',
                          override && 'bg-console-accentSoft/40',
                        )}
                        style={{ height: ROW_HEIGHT }}
                      >
                        <input
                          type="checkbox"
                          checked={selected.has(product.id)}
                          onChange={() => toggleSelect(product.id)}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="num text-2xs text-console-mute">{product.supplierCode}</span>
                            <span className="truncate text-sm">{product.rawName}</span>
                            {product.source === 'manual' && <Tag>Manuel</Tag>}
                          </div>
                          <div className="truncate text-2xs text-console-mute">
                            {TIER_LABELS[tierOf(product)]} · {product.displayName}
                          </div>
                        </div>
                        <span className="truncate text-xs text-console-mute">{PRICE_CATEGORY_LABELS[cat]}</span>

                        <NumCell
                          value={override?.listPriceHtOverride ?? product.listPriceHt ?? null}
                          placeholder={product.listPriceHt == null ? 'à saisir' : undefined}
                          highlight={override?.listPriceHtOverride != null}
                          onCommit={(v) => void setOverride(product.id, { listPriceHtOverride: v })}
                        />
                        <NumCell
                          value={override?.discountPct ?? null}
                          placeholder={price.discountPct ? String(price.discountPct) : '—'}
                          highlight={override?.discountPct != null}
                          onCommit={(v) => void setOverride(product.id, { discountPct: v })}
                        />
                        <NumCell
                          value={override?.costHtOverride ?? null}
                          placeholder="—"
                          highlight={override?.costHtOverride != null}
                          onCommit={(v) => void setOverride(product.id, { costHtOverride: v })}
                        />
                        <span className="num text-right text-sm">
                          {price.retainedCostHt == null ? '—' : formatMoney(price.retainedCostHt)}
                        </span>
                        <NumCell
                          value={override?.coefficient ?? null}
                          placeholder={String(price.coefficient)}
                          highlight={override?.coefficient != null}
                          onCommit={(v) => void setOverride(product.id, { coefficient: v })}
                        />
                        <NumCell
                          value={override?.sellingPriceTtcOverride ?? null}
                          placeholder={price.sellingPriceTtc == null ? '—' : formatMoney(price.sellingPriceTtc)}
                          highlight={override?.sellingPriceTtcOverride != null}
                          onCommit={(v) => void setOverride(product.id, { sellingPriceTtcOverride: v })}
                        />
                        <span
                          className={cx(
                            'num text-right text-sm',
                            price.marginPct == null
                              ? 'text-console-mute'
                              : price.marginPct < 40
                                ? 'text-rust-600'
                                : 'text-jade-600',
                          )}
                        >
                          {price.marginPct == null ? '—' : formatPct(price.marginPct)}
                        </span>
                        <div className="flex justify-end gap-1">
                          {override && (
                            <button
                              type="button"
                              title="Réinitialiser les réglages de cette référence"
                              className="rounded px-1.5 py-0.5 text-2xs text-console-mute hover:bg-console-bg"
                              onClick={() => void clearOverride(product.id)}
                            >
                              ↺
                            </button>
                          )}
                          {product.source === 'manual' && (
                            <button
                              type="button"
                              title="Supprimer ce produit manuel"
                              className="rounded px-1.5 py-0.5 text-2xs text-rust-600 hover:bg-rust-500/10"
                              onClick={() => void removeProduct(product.id)}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
              {rows.length === 0 && (
                <p className="px-4 py-8 text-center text-sm text-console-mute">
                  Aucune référence ne correspond à ces filtres.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

/** Cellule numerique : valide a la sortie du champ, vide = pas de reglage. */
function NumCell({
  value,
  placeholder,
  highlight,
  onCommit,
}: {
  value: number | null
  placeholder?: string
  highlight?: boolean
  onCommit: (value: number | undefined) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value == null ? '' : String(value))
  return (
    <input
      className={cx(
        'num w-full rounded border px-1.5 py-1 text-right text-sm transition-colors',
        highlight
          ? 'border-console-accent/40 bg-white font-medium text-console-accent'
          : 'border-transparent bg-transparent hover:border-console-line focus:border-console-accent focus:bg-white',
        'focus:outline-none',
      )}
      inputMode="decimal"
      placeholder={placeholder}
      value={shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft == null) return
        const trimmed = draft.trim().replace(',', '.')
        onCommit(trimmed === '' ? undefined : Number(trimmed))
        setDraft(null)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(null)
          e.currentTarget.blur()
        }
      }}
    />
  )
}

function ManualProductForm({
  labs,
  onCreate,
  onDone,
}: {
  labs: Array<{ id: string; name: string }>
  onCreate: (product: LensProduct) => Promise<void>
  onDone: () => void
}) {
  const [form, setForm] = useState({
    labId: labs[0]?.id ?? 'manuel',
    code: '',
    name: '',
    design: 'progressif' as LensProduct['design'],
    index: '1.6',
    listPriceHt: '',
  })

  const submit = async () => {
    if (!form.code || !form.name) return
    const labId = form.labId || 'manuel'
    await onCreate({
      id: `${labId}:${form.code}`,
      labId,
      supplierCode: form.code,
      rawName: form.name,
      commercialName: form.name,
      displayName: form.name,
      design: form.design,
      fabrication: 'rx',
      material: 'inconnu',
      index: form.index ? Number(form.index) : undefined,
      photochromic: false,
      polarized: false,
      blueFilter: false,
      mirror: false,
      officeUse: form.design === 'degressif',
      sunUse: false,
      priceZones: [],
      powerRanges: [],
      listPriceHt: form.listPriceHt ? Number(form.listPriceHt) : undefined,
      supplementCodes: [],
      supplementPrices: {},
      active: true,
      source: 'manual',
    })
    onDone()
  }

  return (
    <Card title="Nouveau produit manuel" description="Pour un verre qui ne figure dans aucun catalogue EDI." className="mb-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Field label="Laboratoire">
          <select
            className="console-field"
            value={form.labId}
            onChange={(e) => setForm({ ...form, labId: e.target.value })}
          >
            {labs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
            <option value="manuel">Hors catalogue</option>
          </select>
        </Field>
        <Field label="Code">
          <input className="console-field" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        </Field>
        <Field label="Libellé" className="sm:col-span-2">
          <input className="console-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Design">
          <select
            className="console-field"
            value={form.design}
            onChange={(e) => setForm({ ...form, design: e.target.value as LensProduct['design'] })}
          >
            <option value="unifocal">Unifocal</option>
            <option value="progressif">Progressif</option>
            <option value="degressif">Dégressif</option>
            <option value="bifocal">Double foyer</option>
            <option value="afocal">Afocal</option>
          </select>
        </Field>
        <Field label="Indice">
          <input className="console-field num" value={form.index} onChange={(e) => setForm({ ...form, index: e.target.value })} />
        </Field>
        <Field label="Tarif HT">
          <input
            className="console-field num"
            value={form.listPriceHt}
            onChange={(e) => setForm({ ...form, listPriceHt: e.target.value })}
          />
        </Field>
        <div className="flex items-end gap-2 sm:col-span-2">
          <button type="button" className="console-btn-primary" onClick={() => void submit()}>
            Créer
          </button>
          <button type="button" className="console-btn" onClick={onDone}>
            Annuler
          </button>
        </div>
      </div>
    </Card>
  )
}
