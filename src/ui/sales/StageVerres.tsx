/**
 * Choix du verre.
 *
 * Le client ne voit jamais SAT822 ni AIA118 : il voit une famille, un niveau
 * de confort, un indice et ce que cela change pour lui. Les options proposees
 * sortent du catalogue EDI reel, filtrees par les compatibilites du
 * laboratoire.
 */

import { useCallback, useMemo, useState } from 'react'
import {
  INDEX_LABELS,
  INDEX_PITCH,
  SALES_FAMILY_LABELS,
  TIER_LABELS,
  TIER_PITCH,
  familyOf,
  tierOf,
  type SalesFamily,
} from '@/domain/classify'
import type { LensProduct, Tier } from '@/domain/types'
import { computePrice } from '@/domain/pricing'
import { formatMoney } from '@/domain/pricing'
import { maxAbsPower } from '@/domain/prescription'
import { recommend, FREE_EXPLORATION_MESSAGE } from '@/domain/recommendation'
import { compareIndexes, effectiveDiameterFromBoxing } from '@/domain/thickness'
import { useCatalogStore } from '@/state/catalogStore'
import { useSaleStore } from '@/state/saleStore'
import { useSettingsStore, type LensStepId } from '@/state/settingsStore'
import { EmptyState, Notice, Pill } from '../shared/primitives'

const FAMILY_ICONS: Record<SalesFamily, string> = {
  unifocal: '◉',
  progressif: '∞',
  bureau: '▤',
  solaire: '☀',
  specifique: '◈',
}

const FAMILY_PITCH: Record<SalesFamily, string> = {
  unifocal: 'Une seule distance, une vision parfaitement nette.',
  progressif: 'De loin à tout près, sans changer de lunettes.',
  bureau: 'Le champ le plus large sur écran et à distance de bureau.',
  solaire: 'Protection, contraste et confort en pleine lumière.',
  specifique: 'Double foyer, verre sans correction, cas particulier.',
}

export function StageVerres() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)

  const client = useSaleStore((s) => s.client)
  const prescription = useSaleStore((s) => s.prescription)
  const equipment = useSaleStore((s) => s.equipments.find((e) => e.rank === s.activeEquipment))
  const activeEquipment = useSaleStore((s) => s.activeEquipment)
  const selectProduct = useSaleStore((s) => s.selectProduct)
  const next = useSaleStore((s) => s.next)

  const lensStepOrder = useSettingsStore((s) => s.preferences.lensStepOrder)
  const [labId, setLabId] = useState<string>(() => labs[0]?.id ?? '')
  const [selection, setSelection] = useState<{
    famille: SalesFamily | null
    niveau: Tier | null
    gamme: string | null
    indice: number | null
  }>({ famille: null, niveau: null, gamme: null, indice: null })

  const family = selection.famille
  const tier = selection.niveau
  const gamme = selection.gamme
  const index = selection.indice

  /**
   * Les blocs étant réordonnables, aucun ne peut supposer qu'un autre a déjà
   * répondu. Chacun calcule donc ses options sur le catalogue filtré par tous
   * les *autres* choix : ce qui reste affiché est toujours réellement
   * atteignable, quel que soit l'ordre de présentation.
   */
  const poolExcluding = useCallback(
    (ignore: LensStepId | null) =>
      products.filter((p) => {
        if (p.labId !== labId || !p.active) return false
        if (ignore !== 'famille' && selection.famille && familyOf(p) !== selection.famille) return false
        if (ignore !== 'niveau' && selection.niveau && tierOf(p) !== selection.niveau) return false
        if (ignore !== 'gamme' && selection.gamme && (p.family ?? 'Autres') !== selection.gamme) return false
        if (ignore !== 'indice' && selection.indice != null && p.index !== selection.indice) return false
        return true
      }),
    [products, labId, selection],
  )

  /**
   * Choisir une valeur, ou la retirer si on reclique dessus. Si la combinaison
   * obtenue ne correspond plus à aucune référence, les autres critères sont
   * libérés : le dernier choix de l'opticien prime, l'écran ne se vide jamais.
   */
  const choose = (key: LensStepId, value: SalesFamily | Tier | string | number | null) =>
    setSelection((current) => {
      const next = { ...current, [key]: current[key] === value ? null : value }
      const reachable = products.some((p) => {
        if (p.labId !== labId || !p.active) return false
        if (next.famille && familyOf(p) !== next.famille) return false
        if (next.niveau && tierOf(p) !== next.niveau) return false
        if (next.gamme && (p.family ?? 'Autres') !== next.gamme) return false
        if (next.indice != null && p.index !== next.indice) return false
        return true
      })
      if (reachable) return next
      return { famille: null, niveau: null, gamme: null, indice: null, [key]: next[key] }
    })

  const advice = useMemo(() => recommend(client, prescription), [client, prescription])
  const power = maxAbsPower(prescription)

  const familyPool = useMemo(() => poolExcluding('famille'), [poolExcluding])
  const tierPool = useMemo(() => poolExcluding('niveau'), [poolExcluding])
  const gammePool = useMemo(() => poolExcluding('gamme'), [poolExcluding])
  const indexPool = useMemo(() => poolExcluding('indice'), [poolExcluding])

  const availableTiers = useMemo(() => {
    const set = new Set<Tier>()
    for (const p of tierPool) set.add(tierOf(p))
    return (['essentiel', 'confort', 'premium'] as Tier[]).filter((t) => set.has(t))
  }, [tierPool])

  /** Gammes proposables : le client choisit une gamme, pas une référence. */
  const availableGammes = useMemo(() => {
    const map = new Map<string, { name: string; count: number; products: LensProduct[] }>()
    for (const p of gammePool) {
      const key = p.family ?? 'Autres'
      const row = map.get(key) ?? { name: key, count: 0, products: [] }
      row.count++
      row.products.push(p)
      map.set(key, row)
    }
    return [...map.values()].sort((a, b) => b.count - a.count)
  }, [gammePool])

  const availableIndexes = useMemo(() => {
    const set = new Set<number>()
    for (const p of indexPool) if (p.index != null) set.add(p.index)
    return [...set].sort((a, b) => a - b)
  }, [indexPool])

  const candidates = useMemo(
    () => poolExcluding(null).slice().sort((a, b) => (a.listPriceHt ?? 1e9) - (b.listPriceHt ?? 1e9)),
    [poolExcluding],
  )

  const priceOf = (product: LensProduct) => {
    const r = computePrice(
      {
        productId: product.id,
        labId: product.labId,
        category: 'progressif',
        listPriceHt: product.listPriceHt ?? null,
      },
      pricing,
      scoped,
      overrides.get(product.id),
    )
    return r.sellingPriceTtc
  }

  /** Prix d'appel par niveau : la carte annonce « à partir de ». */
  const tierPrice = (t: Tier) => {
    const prices = tierPool
      .filter((p) => tierOf(p) === t)
      .map(priceOf)
      .filter((v): v is number => v != null)
    return prices.length ? Math.min(...prices) : null
  }

  const frame = equipment?.frame
  const thickness = useMemo(() => {
    if (power == null) return null
    const ed = effectiveDiameterFromBoxing({
      a: frame?.a ?? undefined,
      b: frame?.b ?? undefined,
      ed: frame?.ed ?? undefined,
    })
    const list = availableIndexes.length ? availableIndexes : [1.5, 1.6, 1.67, 1.74]
    return compareIndexes({ power, effectiveDiameter: ed ?? 55 }, list)
  }, [power, frame, availableIndexes])

  if (!labs.length) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          icon="⊘"
          title="Aucun catalogue chargé"
          message="Importez le catalogue EDI d’un laboratoire dans l’administration. Le parcours de vente se construit à partir des références réelles, pas d’exemples fictifs."
        />
      </div>
    )
  }

  /**
   * Chaque bloc est rendu à la demande, dans l'ordre configuré. Un bloc dont
   * les options ne dépendent pas encore d'un choix reste utilisable : c'est ce
   * qui permet de commencer par l'amincissement plutôt que par la famille.
   */
  const blockRenderers: Record<LensStepId, () => JSX.Element | null> = {
    famille: () =>
      true ? (
<div className="mt-9 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-5">
          {(Object.keys(SALES_FAMILY_LABELS) as SalesFamily[]).map((f) => {
            const count = familyPool.filter((p) => familyOf(p) === f).length
            const isAdvised = advice.confidence !== 'aucune' && advice.family === f
            return (
              <button
                key={f}
                type="button"
                disabled={count === 0}
                data-selected={family === f}
                onClick={() => choose('famille', f)}
                className="choice-card min-h-[164px] disabled:opacity-30"
              >
                {isAdvised && (
                  <span className="absolute right-3 top-3">
                    <Pill tone="brass">Conseillé</Pill>
                  </span>
                )}
                <span className="mb-3 text-2xl text-brass-400">{FAMILY_ICONS[f]}</span>
                <span className="font-display text-lg text-ivory">{SALES_FAMILY_LABELS[f]}</span>
                <span className="mt-1.5 text-xs leading-relaxed text-ink-300">{FAMILY_PITCH[f]}</span>
                <span className="num mt-auto pt-3 text-2xs text-ink-500">{count} références</span>
              </button>
            )
          })}
        </div>
      ) : null,
    niveau: () =>
      availableTiers.length > 0 ? (
          <section className="mt-12">
            <span className="eyebrow">Quel niveau de confort&nbsp;?</span>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3">
              {availableTiers.map((t) => {
                const from = tierPrice(t)
                return (
                  <button
                    key={t}
                    type="button"
                    data-selected={tier === t}
                    onClick={() => choose('niveau', t)}
                    className="choice-card min-h-[180px] p-6"
                  >
                    {t === 'premium' && (
                      <span className="absolute right-4 top-4">
                        <Pill tone="brass">Le plus confortable</Pill>
                      </span>
                    )}
                    <span className="font-display text-2xl text-ivory">{TIER_LABELS[t]}</span>
                    <span className="mt-2 text-sm leading-relaxed text-ink-300">{TIER_PITCH[t]}</span>
                    <span className="mt-auto pt-5">
                      <span className="eyebrow block">À partir de</span>
                      <span className="num text-xl text-brass-400">{formatMoney(from)}</span>
                      <span className="ml-1 text-xs text-ink-400">la paire</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
      ) : null,
    gamme: () =>
      availableGammes.length > 1 ? (
          <section className="mt-12">
            <span className="eyebrow">Quelle gamme&nbsp;?</span>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {availableGammes.slice(0, 9).map((g) => {
                const prices = g.products.map(priceOf).filter((v): v is number => v != null)
                const from = prices.length ? Math.min(...prices) : null
                const sample = g.products[0]
                return (
                  <button
                    key={g.name}
                    type="button"
                    data-selected={gamme === g.name}
                    onClick={() => choose('gamme', g.name)}
                    className="choice-card min-h-[140px] p-5"
                  >
                    <span className="font-display text-lg text-ivory">{g.name}</span>
                    {sample?.description && (
                      <span className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-300">
                        {sample.description.split(',').slice(1).join(',').trim() || sample.description}
                      </span>
                    )}
                    <span className="mt-auto flex items-baseline gap-2 pt-4">
                      <span className="num text-base text-brass-400">{formatMoney(from)}</span>
                      <span className="num text-2xs text-ink-500">{g.count} déclinaisons</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
      ) : null,
    indice: () =>
      availableIndexes.length > 0 ? (
          <section className="mt-12">
            <span className="eyebrow">Quelle finesse de verre&nbsp;?</span>
            {power == null && (
              <p className="mt-2 max-w-2xl text-sm text-ink-400">
                Sans correction saisie, l’épaisseur ne peut pas être estimée. Les indices restent
                disponibles librement.
              </p>
            )}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {availableIndexes.map((i) => {
                const row = thickness?.find((t) => t.index === i)
                const advised = advice.suggestedIndexes[0] === i
                return (
                  <button
                    key={i}
                    type="button"
                    data-selected={index === i}
                    onClick={() => choose('indice', i)}
                    className="choice-card min-h-[150px] p-5"
                  >
                    {advised && (
                      <span className="absolute right-3 top-3">
                        <Pill tone="brass">Adapté</Pill>
                      </span>
                    )}
                    <span className="font-display text-lg text-ivory">
                      {INDEX_LABELS[String(i)] ?? `Indice ${i}`}
                    </span>
                    <span className="mt-1.5 text-xs leading-relaxed text-ink-300">
                      {INDEX_PITCH[String(i)] ?? 'Indice disponible au catalogue.'}
                    </span>
                    {row && row.gainVsFirstMm > 0 && (
                      <span className="num mt-auto pt-3 text-xs text-jade-500">
                        −{row.gainVsFirstMm} mm au bord ({row.gainVsFirstPct} % plus fin)
                      </span>
                    )}
                    {row && row.gainVsFirstMm === 0 && (
                      <span className="num mt-auto pt-3 text-xs text-ink-500">
                        Épaisseur de référence {row.visibleThickness} mm
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            {thickness && (
              <p className="mt-3 text-xs text-ink-500">
                Épaisseurs estimées géométriquement à partir de la correction et du calibre. Pour un
                chiffre de fabrication, il faut le contour réel du calibre.
              </p>
            )}
          </section>
      ) : null,
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow">Équipement {activeEquipment}</span>
            <h1 className="display-1 mt-3 text-ivory">
              {family ? SALES_FAMILY_LABELS[family] : 'Quel type de vision ?'}
            </h1>
          </div>
          {labs.length > 1 && (
            <select className="field w-52" value={labId} onChange={(e) => setLabId(e.target.value)}>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {advice.confidence === 'aucune' ? (
          <div className="mt-5 max-w-3xl">
            <Notice tone="info">{FREE_EXPLORATION_MESSAGE}</Notice>
          </div>
        ) : (
          <div className="mt-5 max-w-3xl space-y-2">
            {advice.arguments.slice(0, 2).map((a) => (
              <p key={a} className="text-sm leading-relaxed text-ink-200">
                {a}
              </p>
            ))}
          </div>
        )}

        {/* Les blocs de choix, dans l'ordre décidé par l'opticien. */}
        {lensStepOrder.map((step) => (
          <div key={step}>{blockRenderers[step]()}</div>
        ))}

        {/* 5. Reference retenue */}
        {family && (
          <section className="mt-12">
            <div className="flex items-baseline justify-between gap-4">
              <span className="eyebrow">Verre retenu</span>
              <span className="num text-2xs text-ink-500">
                {candidates.length.toLocaleString('fr-FR')} référence(s) compatible(s)
              </span>
            </div>
            {candidates.length > 12 && (
              <p className="mt-2 text-xs text-ink-500">
                Les 12 références les moins chères sont affichées. Affinez la gamme ou l’indice pour
                réduire la liste.
              </p>
            )}
            {candidates.length === 0 ? (
              <p className="mt-4 text-sm text-ink-400">
                Aucune référence ne correspond à cette combinaison chez ce laboratoire. Modifiez le
                niveau ou l’indice.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                {candidates.slice(0, 12).map((p) => {
                  const price = priceOf(p)
                  const selected = equipment?.productId === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      data-selected={selected}
                      onClick={() => selectProduct(p.labId, p.id)}
                      className="choice-card flex-row items-center justify-between gap-4 p-5"
                    >
                      <span className="min-w-0">
                        <span className="block font-display text-base text-ivory">{p.commercialName}</span>
                        <span className="mt-0.5 block text-xs text-ink-400">{p.displayName}</span>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {p.coatingLabel && <Pill>{p.coatingLabel}</Pill>}
                          {p.photochromic && <Pill>Photochromique</Pill>}
                          {p.polarized && <Pill>Polarisé</Pill>}
                          {p.blueFilter && <Pill>Lumière bleue</Pill>}
                          {p.minFittingHeight && <Pill>Hauteur min {p.minFittingHeight} mm</Pill>}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="num block text-lg text-brass-400">{formatMoney(price)}</span>
                        <span className="text-2xs text-ink-400">la paire</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        )}

        <div className="mt-12 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-primary"
            disabled={!equipment?.productId}
            onClick={next}
          >
            Continuer
          </button>
          {!equipment?.productId && (
            <span className="text-xs text-ink-400">Choisissez un verre pour poursuivre.</span>
          )}
        </div>
      </div>
    </div>
  )
}
