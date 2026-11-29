/**
 * Choix du verre : une question par écran.
 *
 * Le client répond à une chose à la fois — le type de vision, la gamme,
 * l'amincissement, le traitement, puis la photochromie — et la référence
 * catalogue est résolue à la fin. L'ordre des questions se règle dans
 * l'administration ; l'écran ne suppose jamais qu'une question précède l'autre.
 *
 * Tous les libellés viennent du catalogue du verrier. Rien n'est reformulé.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  INDEX_LABELS,
  INDEX_PITCH,
  SALES_FAMILY_LABELS,
  TIER_LABELS,
  familyOf,
  tierOf,
  type SalesFamily,
} from '@/domain/classify'
import {
  applyAnswer,
  coatingOptions,
  treatmentOptions,
  type TreatmentOption,
  emptySelection,
  gammeOptions,
  indexOptions,
  optionOptions,
  poolFor,
  resolveProducts,
  type LensOption,
  type LensSelection,
} from '@/domain/lensChoice'
import type { LensProduct } from '@/domain/types'
import { computePrice, formatMoney } from '@/domain/pricing'
import { additionOf, isRxFilled, maxAbsPower } from '@/domain/prescription'
import { recommend, FREE_EXPLORATION_MESSAGE } from '@/domain/recommendation'
import { compareIndexes, effectiveDiameterFromBoxing } from '@/domain/thickness'
import { useCatalogStore } from '@/state/catalogStore'
import { useSaleStore } from '@/state/saleStore'
import {
  LENS_STEP_LABELS,
  LENS_STEP_QUESTIONS,
  useSettingsStore,
  type LensStepId,
} from '@/state/settingsStore'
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

/** Une carte de choix, même forme pour toutes les questions. */
function Choice({
  title,
  detail,
  meta,
  price,
  badge,
  selected,
  disabled,
  onClick,
}: {
  title: string
  detail?: string
  meta?: string
  price?: string
  badge?: string
  selected: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-selected={selected}
      disabled={disabled}
      onClick={onClick}
      className="choice-card min-h-[136px] p-5 disabled:opacity-40"
    >
      {badge && (
        <span className="absolute right-3 top-3">
          <Pill tone="brass">{badge}</Pill>
        </span>
      )}
      <span className="font-display text-lg leading-snug text-graphite">{title}</span>
      {detail && <span className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-ink-300">{detail}</span>}
      <span className="mt-auto flex flex-wrap items-baseline gap-2 pt-4">
        {price && <span className="num text-base text-brass-700">{price}</span>}
        {meta && <span className="num text-2xs text-ink-500">{meta}</span>}
      </span>
    </button>
  )
}

export function StageVerres() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const allSupplements = useCatalogStore((s) => s.supplements)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)
  const stepOrder = useSettingsStore((s) => s.preferences.lensStepOrder)

  const client = useSaleStore((s) => s.client)
  const prescription = useSaleStore((s) => s.prescription)
  const activeEquipment = useSaleStore((s) => s.activeEquipment)
  const equipment = useSaleStore((s) => s.equipments.find((e) => e.rank === s.activeEquipment))
  const selectProduct = useSaleStore((s) => s.selectProduct)
  const setSupplements = useSaleStore((s) => s.setSupplements)
  const next = useSaleStore((s) => s.next)

  const [labId, setLabId] = useState<string>(() => labs[0]?.id ?? '')
  const [selection, setSelection] = useState<LensSelection>(emptySelection)
  const [stepIndex, setStepIndex] = useState(0)
  /**
   * Questions écartées faute d'alternative. Elles ne sont ni posées, ni
   * rappelées dans le fil : afficher « Amincissement · — » laisse croire à une
   * réponse manquante alors que le catalogue n'en proposait aucune.
   */
  const [skipped, setSkipped] = useState<Set<LensStepId>>(() => new Set())

  // Une question chasse l'autre : on remonte sur la question, sinon le client
  // arrive au milieu de la liste precedente sans voir ce qu'on lui demande.
  const topRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = topRef.current
    if (!node) return
    const header = document.querySelector('header')
    const offset = (header?.getBoundingClientRect().height ?? 0) + 8
    const y = node.getBoundingClientRect().top + window.scrollY - offset
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
  }, [stepIndex])

  const labProducts = useMemo(
    () => products.filter((p) => p.labId === labId && p.active),
    [products, labId],
  )
  const supplements = useMemo(
    () => allSupplements.filter((s) => s.labId === labId),
    [allSupplements, labId],
  )

  const advice = useMemo(() => recommend(client, prescription), [client, prescription])

  /**
   * Familles que l'ordonnance exclut.
   *
   * Une correction sans addition est unifocale : proposer un progressif ou un
   * degressif n'a alors aucun sens optique. L'opticien garde la main — une
   * addition non saisie n'est pas une addition nulle — mais il doit le vouloir.
   */
  const [forceAll, setForceAll] = useState(false)
  const rxFilled = isRxFilled(prescription)
  const addition = additionOf(prescription)
  const blockedFamilies = useMemo<Set<SalesFamily>>(() => {
    if (forceAll || !rxFilled || addition != null) return new Set()
    return new Set<SalesFamily>(['progressif', 'bureau'])
  }, [forceAll, rxFilled, addition])
  const power = maxAbsPower(prescription)
  const frame = equipment?.frame

  const step: LensStepId | undefined = stepOrder[stepIndex]
  const isLastStep = stepIndex >= stepOrder.length - 1

  /** Le catalogue filtré par tout sauf la question posée. */
  const pool = useMemo(
    () => poolFor(labProducts, selection, step ?? null),
    [labProducts, selection, step],
  )

  const resolved = useMemo(() => resolveProducts(labProducts, selection), [labProducts, selection])

  const priceOf = (product: LensProduct) =>
    computePrice(
      {
        productId: product.id,
        labId: product.labId,
        category: 'progressif',
        listPriceHt: product.listPriceHt ?? null,
      },
      pricing,
      scoped,
      overrides.get(product.id),
    ).sellingPriceTtc

  /**
   * Traitements proposables pour le verre en cours de composition.
   * Intégrés à la référence, ou facturés en supplément par le laboratoire :
   * les deux comptent, et le tarif est celui de cette gamme.
   */
  // Ce que la gamme propose, avant que l'indice ou l'option ne restreigne :
  // un traitement hors de portée reste visible, grisé, plutôt que de
  // disparaître sans un mot.
  const gammePool = useMemo(
    () =>
      poolFor(labProducts, {
        ...emptySelection(),
        famille: selection.famille,
        gamme: selection.gamme,
      }),
    [labProducts, selection.famille, selection.gamme],
  )
  const treatments = useMemo(
    () => treatmentOptions(pool, supplements, gammePool.length ? gammePool : pool),
    [pool, supplements, gammePool],
  )
  const bareLenses = useMemo(() => pool.filter((p) => p.coatingCode == null).length, [pool])
  /** Codes que cette étape pilote : les autres suppléments ne bougent pas. */
  const treatmentCodes = useMemo(
    () => new Set(supplements.filter((s) => s.kind === 'traitement').map((s) => s.code)),
    [supplements],
  )

  /** Surcoût du traitement, converti au tarif de vente du magasin. */
  const treatmentPrice = (o: TreatmentOption) => {
    if (o.origin === 'integre') return undefined
    if (o.priceHt == null) return undefined
    if (o.priceHt === 0 && (o.priceMaxHt ?? 0) === 0) return 'Inclus'
    const toTtc = (ht: number) =>
      computePrice(
        { productId: `sup_${o.code}`, labId, category: 'traitement', listPriceHt: ht },
        pricing,
        scoped,
        undefined,
      ).sellingPriceTtc
    const min = toTtc(o.priceHt)
    const max = o.priceMaxHt != null && o.priceMaxHt !== o.priceHt ? toTtc(o.priceMaxHt) : null
    if (min == null) return undefined
    if (max == null || max === min) return min === 0 ? 'Inclus' : `+ ${formatMoney(min)}`
    // Le laboratoire ne facture pas pareil toutes les références de la gamme.
    return min === 0
      ? `Inclus, jusqu’à + ${formatMoney(max)}`
      : `+ ${formatMoney(min)} à ${formatMoney(max)}`
  }

  /** Prix d'appel d'un groupe : le moins cher, tel qu'il sera facturé. */
  const fromPrice = (bucket: LensProduct[]) => {
    const prices = bucket.map(priceOf).filter((v): v is number => v != null)
    return prices.length ? formatMoney(Math.min(...prices)) : undefined
  }

  const thickness = useMemo(() => {
    if (power == null) return null
    const ed = effectiveDiameterFromBoxing({
      a: frame?.a ?? undefined,
      b: frame?.b ?? undefined,
      ed: frame?.ed ?? undefined,
    })
    const indices = indexOptions(poolFor(labProducts, selection, 'indice')).map((o) => o.value)
    if (indices.length < 2) return null
    return {
      diameter: ed ?? 55,
      measured: ed != null,
      rows: compareIndexes({ power, effectiveDiameter: ed ?? 55 }, indices),
    }
  }, [power, frame, labProducts, selection])

  // Dès qu'une seule référence subsiste, elle devient l'équipement retenu.
  useEffect(() => {
    if (resolved.length === 1 && equipment?.productId !== resolved[0].id) {
      selectProduct(resolved[0].labId, resolved[0].id)
    }
  }, [resolved, equipment?.productId, selectProduct])

  // Le traitement vendu en supplément se facture sur l'équipement, au tarif
  // que le laboratoire applique à cette référence précise.
  const currentSupplements = equipment?.supplementCodes
  useEffect(() => {
    if (!currentSupplements) return
    const chosen = selection.supplement
    const others = currentSupplements.filter((c) => !treatmentCodes.has(c))
    const wanted = chosen ? [...others, chosen] : others
    const same =
      wanted.length === currentSupplements.length &&
      wanted.every((c) => currentSupplements.includes(c))
    if (!same) setSupplements(wanted)
  }, [selection.supplement, currentSupplements, treatmentCodes, setSupplements])

  /**
   * Réponses possibles à la question posée, dans l'ordre d'affichage.
   * Sert à sauter une question qui n'en est pas une.
   */
  const answersFor = (id: LensStepId): Array<Partial<LensSelection>> => {
    switch (id) {
      case 'famille':
        return (Object.keys(SALES_FAMILY_LABELS) as SalesFamily[])
          .filter((f) => !blockedFamilies.has(f) && pool.some((p) => familyOf(p) === f))
          .map((f) => ({ famille: f, gamme: null, indice: null, traitement: null, supplement: null, option: null }))
      case 'gamme':
        return gammeOptions(pool).map((o) => ({ gamme: o.value, indice: null, traitement: null, supplement: null, option: null }))
      case 'indice':
        return indexOptions(pool).map((o) => ({ indice: o.value, traitement: null, supplement: null, option: null }))
      case 'traitement':
        return treatments
          .filter((t) => t.available)
          .map((t) => ({
            traitement: t.origin === 'integre' ? t.code : null,
            supplement: t.origin === 'supplement' ? t.code : null,
            option: null,
          }))
      case 'option':
        return optionOptions(pool).map((o) => ({ option: o.value }))
    }
  }

  /**
   * Une question sans alternative n'en est pas une.
   *
   * Un écran qui ne propose qu'un seul choix — « Verre clair », faute d'autre
   * nature disponible sur ce verre — fait perdre un geste sans rien décider.
   * On y répond donc d'office et on passe à la suivante. Une question sans
   * aucune réponse se saute tout autant.
   */
  useEffect(() => {
    if (!step || selection[step] != null) return
    if (step === 'traitement' && selection.supplement != null) return
    const possibles = answersFor(step)
    if (possibles.length > 1) return
    if (possibles.length === 1) {
      // La réponse d'office suit la même règle qu'un clic : elle n'efface que
      // les questions situées en aval dans l'ordre configuré. Appliquée telle
      // quelle, elle remettait l'amincissement à zéro dès qu'une seule gamme
      // restait et que l'amincissement se choisissait avant la gamme : le
      // verre ne pouvait alors plus être arrêté.
      const own = Object.fromEntries(
        Object.entries(possibles[0]).filter(([, v]) => v != null),
      ) as Partial<LensSelection>
      setSelection((current) => applyAnswer(current, step, own, stepOrder))
    }
    else setSkipped((current) => new Set(current).add(step))
    if (!isLastStep) setStepIndex((i) => i + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, stepIndex, pool, treatments, blockedFamilies])

  /** La question a-t-elle une réponse, ou a-t-elle été écartée ? */
  const settled = (id: LensStepId): boolean => {
    if (skipped.has(id)) return true
    if (id === 'traitement') return selection.traitement != null || selection.supplement != null
    return selection[id] != null
  }
  const allSettled = stepOrder.every(settled)

  /**
   * Enregistre la réponse à `id` et efface celles des questions qui suivent.
   *
   * Les remises à zéro étaient écrites à la main — « gamme, donc indice à
   * null » — ce qui supposait un ordre figé. L'ordre étant réglable, choisir
   * la gamme effaçait l'amincissement déjà répondu quand celui-ci passait en
   * premier. On se fie donc à l'ordre réellement configuré.
   */
  const answer = (id: LensStepId, patch: Partial<LensSelection>) => {
    setSelection((current) => applyAnswer(current, id, patch, stepOrder))
    setSkipped((current) => {
      const next = new Set(current)
      for (const aval of stepOrder.slice(stepOrder.indexOf(id) + 1)) next.delete(aval)
      return next
    })
    if (!isLastStep) setStepIndex((i) => i + 1)
  }

  const restart = () => {
    setSkipped(new Set())
    setSelection(emptySelection())
    setStepIndex(0)
  }

  if (!labs.length) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          icon="⊘"
          title="Aucun catalogue chargé"
          message="Importez le catalogue EDI d’un laboratoire dans l’administration. Le parcours se construit à partir des références réelles."
        />
      </div>
    )
  }

  /** Les réponses déjà données, cliquables pour revenir en arrière. */
  const trail = stepOrder.slice(0, stepIndex).filter((id) => !skipped.has(id)).map((id) => {
    const value = selection[id]
    let label = '—'
    if (id === 'famille' && value) label = SALES_FAMILY_LABELS[value as SalesFamily]
    else if (id === 'indice' && value != null) label = `Indice ${value}`
    else if (id === 'traitement') {
      // Le traitement peut avoir ete repondu de deux facons : integre a la
      // reference, ou pris en supplement. Les deux se lisent dans le fil.
      const code = selection.traitement ?? selection.supplement
      if (code) {
        label =
          treatments.find((t) => t.code === code)?.label ??
          coatingOptions(labProducts, supplements).find((o) => o.value === code)?.label ??
          code
      }
    } else if (value != null) label = String(value)
    return { id, label }
  })

  return (
    <div ref={topRef} className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <span className="eyebrow">
              Équipement {activeEquipment} · étape {Math.min(stepIndex + 1, stepOrder.length)} sur{' '}
              {stepOrder.length}
            </span>
            <h1 className="display-1 mt-3 text-graphite">
              {step ? LENS_STEP_QUESTIONS[step] : 'Verre retenu'}
            </h1>
          </div>
          {labs.length > 1 && (
            <select
              className="field w-52"
              value={labId}
              onChange={(e) => {
                setLabId(e.target.value)
                restart()
              }}
            >
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {trail.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {trail.map((entry, i) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setStepIndex(i)}
                className="rounded-full border border-line bg-ink-850 px-3 py-1 text-2xs text-ink-300 transition-colors hover:border-brass-500/40 hover:text-graphite"
              >
                {LENS_STEP_LABELS[entry.id]} · <span className="text-graphite">{entry.label}</span>
              </button>
            ))}
            <button type="button" className="btn-quiet px-2 text-2xs" onClick={restart}>
              Recommencer
            </button>
          </div>
        )}

        {stepIndex === 0 &&
          (advice.confidence === 'aucune' ? (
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
          ))}

        {/* ---------- La question du moment ---------- */}
        <section className="mt-8">
          {step === 'famille' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-5">
              {(Object.keys(SALES_FAMILY_LABELS) as SalesFamily[]).map((f) => {
                const bucket = pool.filter((p) => familyOf(p) === f)
                const blocked = blockedFamilies.has(f)
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={bucket.length === 0 || blocked}
                    data-selected={selection.famille === f}
                    onClick={() => answer('famille', { famille: f })}
                    className="choice-card min-h-[164px] disabled:opacity-30"
                  >
                    {advice.confidence !== 'aucune' && advice.family === f && !blocked && (
                      <span className="absolute right-3 top-3">
                        <Pill tone="brass">Conseillé</Pill>
                      </span>
                    )}
                    <span className="mb-3 text-2xl text-brass-700">{FAMILY_ICONS[f]}</span>
                    <span className="font-display text-lg text-graphite">{SALES_FAMILY_LABELS[f]}</span>
                    <span className="mt-1.5 text-xs leading-relaxed text-ink-300">
                      {blocked ? 'Sans addition à l’ordonnance, la correction est unifocale.' : FAMILY_PITCH[f]}
                    </span>
                    <span className="num mt-auto pt-3 text-2xs text-ink-500">
                      {bucket.length} références
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {step === 'famille' && blockedFamilies.size > 0 && (
            <button
              type="button"
              className="btn-quiet mt-4 text-xs"
              onClick={() => setForceAll(true)}
            >
              L’addition n’est pas sur l’ordonnance — tout afficher
            </button>
          )}

          {step === 'gamme' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {gammeOptions(pool)
                .slice(0, 12)
                .map((o) => (
                  <Choice
                    key={o.value}
                    title={o.value}
                    detail={o.sublabel}
                    price={fromPrice(o.products)}
                    meta={`${o.count} déclinaisons`}
                    badge={TIER_LABELS[tierOf(o.products[0])]}
                    selected={selection.gamme === o.value}
                    onClick={() => answer('gamme', { gamme: o.value })}
                  />
                ))}
            </div>
          )}

          {step === 'indice' && (
            <>
              {power == null && (
                <p className="mb-4 max-w-2xl text-sm text-ink-400">
                  Sans correction saisie, l’épaisseur ne peut pas être estimée. Les indices restent
                  disponibles librement.
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {indexOptions(pool).map((o) => {
                  const row = thickness?.rows.find((r) => r.index === o.value)
                  return (
                    <Choice
                      key={o.value}
                      title={INDEX_LABELS[String(o.value)] ?? `Indice ${o.value}`}
                      detail={INDEX_PITCH[String(o.value)] ?? 'Indice disponible au catalogue.'}
                      price={fromPrice(o.products)}
                      meta={
                        row
                          ? row.gainVsFirstMm > 0
                            ? `−${row.gainVsFirstMm} mm au bord`
                            : `${row.visibleThickness} mm au bord`
                          : undefined
                      }
                      badge={advice.suggestedIndexes[0] === o.value ? 'Adapté' : undefined}
                      selected={selection.indice === o.value}
                      onClick={() => answer('indice', { indice: o.value })}
                    />
                  )
                })}
              </div>
              {thickness && (
                <p className="mt-3 text-xs text-ink-500">
                  Épaisseurs estimées pour {power! > 0 ? '+' : ''}
                  {power!.toFixed(2)} dioptries sur un calibre de {thickness.diameter} mm
                  {thickness.measured ? ' (relevé sur la monture)' : ' (valeur par défaut)'}. Pour un
                  chiffre de fabrication, il faut le contour réel du calibre.
                </p>
              )}
            </>
          )}

          {step === 'traitement' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {treatments.map((o) => (
                  <Choice
                    key={o.code}
                    title={o.label}
                    detail={
                      o.available
                        ? o.gloss
                        : `Proposé sur cette gamme, mais pas avec l’indice ${selection.indice ?? ''} retenu.`
                    }
                    price={o.available ? treatmentPrice(o) : undefined}
                    meta={
                      !o.available
                        ? 'Indisponible sur ce verre'
                        : o.origin === 'integre'
                          ? `${o.products.length} référence(s)`
                          : 'Supplément du laboratoire'
                    }
                    disabled={!o.available}
                    selected={
                      o.origin === 'integre'
                        ? selection.traitement === o.code
                        : selection.supplement === o.code
                    }
                    onClick={() =>
                      answer('traitement', {
                        traitement: o.origin === 'integre' ? o.code : null,
                        supplement: o.origin === 'supplement' ? o.code : null,
                      })
                    }
                  />
                ))}
                {bareLenses > 0 && (
                  <Choice
                    title="Sans traitement"
                    detail="Le verre reste nu — rare, mais le catalogue le permet."
                    meta={`${bareLenses} référence(s)`}
                    selected={selection.traitement === 'aucun'}
                    onClick={() => answer('traitement', { traitement: 'aucun', supplement: null })}
                  />
                )}
              </div>
              <p className="mt-4 max-w-2xl text-xs leading-relaxed text-ink-500">
                Tous les traitements que le laboratoire propose sur cette gamme, sous leur nom de
                catalogue. Ceux que l’indice retenu ne permet pas restent affichés, grisés, plutôt
                que de disparaître. Le supplément affiché est celui de cette gamme : un même
                traitement n’est pas facturé au même prix d’une gamme à l’autre.
              </p>
            </>
          )}

          {step === 'option' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {optionOptions(pool).map((o) => (
                <Choice
                  key={o.value}
                  title={o.label}
                  detail={o.sublabel}
                  price={fromPrice(o.products)}
                  meta={`${o.count} référence(s)`}
                  selected={selection.option === o.value}
                  onClick={() => answer('option', { option: o.value as LensOption })}
                />
              ))}
            </div>
          )}
        </section>

        {/* ---------- La référence retenue ---------- */}
        {isLastStep && allSettled && (
          <section className="mt-12">
            <div className="flex items-baseline justify-between gap-4">
              <span className="eyebrow">Verre retenu</span>
              <span className="num text-2xs text-ink-500">
                {resolved.length.toLocaleString('fr-FR')} référence(s)
              </span>
            </div>
            {resolved.length === 0 ? (
              <p className="mt-4 text-sm text-ink-400">
                Aucune référence ne réunit ces choix chez ce laboratoire. Revenez sur une étape.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                {resolved.slice(0, 6).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    data-selected={equipment?.productId === p.id}
                    onClick={() => selectProduct(p.labId, p.id)}
                    className="choice-card flex-row items-center justify-between gap-4 p-5"
                  >
                    <span className="min-w-0">
                      {/* Le nom du catalogue, jamais un libellé reconstruit. */}
                      <span className="block font-display text-base text-graphite">{p.commercialName}</span>
                      {p.description && (
                        <span className="mt-1 line-clamp-2 block text-xs text-ink-400">{p.description}</span>
                      )}
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {p.minFittingHeight && <Pill>Hauteur min {p.minFittingHeight} mm</Pill>}
                        {p.uvNm && <Pill>UV {p.uvNm} nm</Pill>}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="num block text-lg text-brass-700">{formatMoney(priceOf(p))}</span>
                      <span className="text-2xs text-ink-400">la paire</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-center gap-3">
          {stepIndex > 0 && (
            <button type="button" className="btn-ghost" onClick={() => setStepIndex((i) => i - 1)}>
              ← Question précédente
            </button>
          )}
          {!isLastStep && step && selection[step] != null && (
            <button type="button" className="btn-ghost" onClick={() => setStepIndex((i) => i + 1)}>
              Question suivante →
            </button>
          )}
          <button type="button" className="btn-primary" disabled={!equipment?.productId} onClick={next}>
            Continuer
          </button>
          {!equipment?.productId && (
            <span className="text-xs text-ink-400">Répondez aux questions pour arrêter le verre.</span>
          )}
        </div>
      </div>
    </div>
  )
}
