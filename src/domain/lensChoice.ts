/**
 * Choix du verre, dimension par dimension.
 *
 * Un verrier ne vend pas un verre puis des options : il publie une référence
 * par combinaison. Pour laisser le client choisir sa gamme, son amincissement
 * puis son traitement, il faut donc décomposer le catalogue en dimensions
 * indépendantes, et ne résoudre la référence qu'à la fin.
 *
 * Chaque dimension calcule ses options à partir de *toutes les autres* déjà
 * répondues, jamais à partir d'un ordre figé : commencer par l'amincissement
 * marche exactement comme commencer par la gamme.
 */

import type { LensProduct, Supplement } from './types'
import { familyOf, type SalesFamily } from './classify'

export type LensDimension = 'famille' | 'gamme' | 'indice' | 'traitement' | 'option'

/** Ce que le porteur arbitre en dernier : verre clair, qui fonce, ou teinté. */
export type LensOption = 'clair' | 'photochromique' | 'polarisant' | 'teinte'

export const OPTION_LABELS: Record<LensOption, string> = {
  clair: 'Verre clair',
  photochromique: 'Photochromique',
  polarisant: 'Polarisé',
  teinte: 'Teinté solaire',
}

export const OPTION_PITCH: Record<LensOption, string> = {
  clair: 'Le verre reste transparent en toutes circonstances.',
  photochromique: 'Il fonce au soleil et redevient clair à l’intérieur.',
  polarisant: 'Il supprime les reflets : route mouillée, eau, neige.',
  teinte: 'Teinte permanente, pour une paire dédiée au soleil.',
}

export interface LensSelection {
  famille: SalesFamily | null
  gamme: string | null
  indice: number | null
  /** Traitement intégré à la référence, ou `null` pour « sans traitement ». */
  traitement: string | null
  /**
   * Traitement facturé en supplément sur un verre nu. Exclusif du précédent :
   * le laboratoire vend le même traitement d'une manière ou de l'autre.
   */
  supplement: string | null
  option: LensOption | null
}

export const emptySelection = (): LensSelection => ({
  famille: null,
  gamme: null,
  indice: null,
  traitement: null,
  supplement: null,
  option: null,
})

/** Nature optique d'une référence, telle que le client la perçoit. */
export function optionOf(product: LensProduct): LensOption {
  if (product.photochromic) return 'photochromique'
  if (product.polarized) return 'polarisant'
  if ((product.solarCategory ?? 0) > 0) return 'teinte'
  return 'clair'
}

export const coatingKeyOf = (product: LensProduct): string => product.coatingCode ?? 'aucun'

/** La référence correspond-elle à ce qui a déjà été choisi ? */
export function matchesSelection(
  product: LensProduct,
  selection: LensSelection,
  ignore: LensDimension | null = null,
): boolean {
  if (ignore !== 'famille' && selection.famille && familyOf(product) !== selection.famille) return false
  if (ignore !== 'gamme' && selection.gamme && (product.family ?? 'Autres') !== selection.gamme) return false
  if (ignore !== 'indice' && selection.indice != null && product.index !== selection.indice) return false
  if (ignore !== 'traitement') {
    if (selection.traitement && coatingKeyOf(product) !== selection.traitement) return false
    // Un traitement en supplément ne change pas la référence, mais tous les
    // verres ne l'acceptent pas : ceux-là sortent du choix.
    if (selection.supplement && product.supplementPrices[selection.supplement] == null) return false
  }
  if (ignore !== 'option' && selection.option && optionOf(product) !== selection.option) return false
  return true
}

/** Références encore atteignables, une dimension pouvant être neutralisée. */
export function poolFor(
  products: LensProduct[],
  selection: LensSelection,
  ignore: LensDimension | null = null,
): LensProduct[] {
  return products.filter((p) => p.active && matchesSelection(p, selection, ignore))
}

export interface DimensionOption<T> {
  value: T
  label: string
  /** Détail repris du catalogue, jamais reformulé. */
  sublabel?: string
  count: number
  /** Tarif fournisseur le plus bas parmi les références concernées. */
  fromListPriceHt: number | null
  products: LensProduct[]
}

function group<T>(
  products: LensProduct[],
  keyOf: (p: LensProduct) => T | null,
  labelOf: (key: T, sample: LensProduct) => { label: string; sublabel?: string },
): Array<DimensionOption<T>> {
  const map = new Map<string, { key: T; products: LensProduct[] }>()
  for (const p of products) {
    const key = keyOf(p)
    if (key == null) continue
    const id = String(key)
    const entry = map.get(id) ?? { key, products: [] }
    entry.products.push(p)
    map.set(id, entry)
  }
  return [...map.values()].map(({ key, products: bucket }) => {
    const prices = bucket.map((p) => p.listPriceHt).filter((v): v is number => v != null)
    return {
      value: key,
      ...labelOf(key, bucket[0]),
      count: bucket.length,
      fromListPriceHt: prices.length ? Math.min(...prices) : null,
      products: bucket,
    }
  })
}

/** Gammes proposables, les plus fournies d'abord. */
export function gammeOptions(products: LensProduct[]): Array<DimensionOption<string>> {
  return group(
    products,
    (p) => p.family ?? 'Autres',
    (key, sample) => ({
      label: key,
      // La description du verrier, débarrassée de son en-tête technique.
      sublabel: sample.description?.split(',').slice(1).join(',').trim() || sample.description,
    }),
  ).sort((a, b) => b.count - a.count)
}

export function indexOptions(products: LensProduct[]): Array<DimensionOption<number>> {
  return group(
    products,
    (p) => p.index ?? null,
    (key) => ({ label: String(key) }),
  ).sort((a, b) => a.value - b.value)
}

/** Traitements intégrés à une référence, nommés comme au catalogue. */
export function coatingOptions(
  products: LensProduct[],
  supplements: Supplement[] = [],
): Array<DimensionOption<string>> {
  const byCode = new Map(supplements.map((s) => [s.code, s]))
  return group(
    products,
    coatingKeyOf,
    (key, sample) => ({
      // Le nom vendu est celui du catalogue. La glose maison n'est là que pour
      // traduire le sigle au porteur : « HMC » d'abord, « antireflet
      // standard » en dessous.
      label: byCode.get(key)?.label ?? (key === 'aucun' ? 'Sans traitement' : key),
      sublabel: sample.coatingGloss,
    }),
  ).sort((a, b) => (a.fromListPriceHt ?? 0) - (b.fromListPriceHt ?? 0))
}

/**
 * Traitement proposable, quelle que soit la façon dont le verrier le vend.
 *
 * Un laboratoire publie ses traitements de deux manières, et les deux comptent :
 * intégrés à une référence complète (« Attitude III 1.6 HMC »), ou vendus en
 * supplément sur un verre nu. N'afficher que les premiers, comme le faisait la
 * version précédente, cachait la majorité du catalogue — six traitements
 * intégrés contre vingt-deux suppléments sur une même gamme Shamir.
 *
 * Le prix est celui de CE verre : un même traitement ne vaut pas le même
 * montant d'une gamme à l'autre, et le tarif fournisseur est porté par
 * l'association verre × supplément, pas par le supplément seul.
 */
export interface TreatmentOption {
  code: string
  /** Nom du catalogue, jamais reformulé. */
  label: string
  /** Traduction maison du sigle, quand elle existe. */
  gloss?: string
  origin: 'integre' | 'supplement'
  /**
   * Majoration HT pour ce verre. `null` quand le traitement est déjà dans la
   * référence ; zéro veut dire « inclus », pas « inconnu ».
   */
  priceHt: number | null
  /** Majoration la plus haute, quand elle varie d'une référence à l'autre. */
  priceMaxHt: number | null
  /** Références concernées, pour la suite du parcours. */
  products: LensProduct[]
  /**
   * Le traitement est-il atteignable avec les réponses déjà données ?
   * Un traitement que la gamme propose mais que l'indice retenu exclut reste
   * affiché, grisé, avec sa raison : sans cela il disparaît sans un mot et
   * l'écran a l'air d'avoir oublié la moitié du catalogue.
   */
  available: boolean
}

/**
 * @param products  références encore atteignables, réponses en cours comprises
 * @param supplements table des suppléments du laboratoire
 * @param offered   références de la gamme, avant filtrage par indice ou option.
 *                  Sert à montrer ce que la gamme propose, même hors de portée.
 */
export function treatmentOptions(
  products: LensProduct[],
  supplements: Supplement[],
  offered: LensProduct[] = products,
): TreatmentOption[] {
  const treatments = supplements.filter((s) => s.kind === 'traitement' && s.active)
  const out = new Map<string, TreatmentOption>()
  const reachable = new Set(products.map((p) => p.id))
  const isReachable = (bucket: LensProduct[]) => bucket.some((p) => reachable.has(p.id))

  // 1. Ceux que la référence porte déjà.
  for (const option of coatingOptions(offered, supplements)) {
    if (option.value === 'aucun') continue
    out.set(option.value, {
      code: option.value,
      label: option.label,
      gloss: option.sublabel,
      origin: 'integre',
      priceHt: null,
      priceMaxHt: null,
      products: option.products,
      available: isReachable(option.products),
    })
  }

  // 2. Ceux que le laboratoire facture en supplément sur ces mêmes verres.
  for (const supplement of treatments) {
    const concerned = offered.filter((p) => p.supplementPrices[supplement.code] != null)
    if (concerned.length === 0) continue
    // Un traitement déjà intégré n'est pas reproposé en supplément.
    if (out.has(supplement.code)) continue
    // Le tarif annoncé est celui des références encore atteignables : c'est
    // celui que le client paiera.
    const priced = concerned.filter((p) => reachable.has(p.id))
    const prices = [...new Set((priced.length ? priced : concerned).map((p) => p.supplementPrices[supplement.code]))]
    out.set(supplement.code, {
      code: supplement.code,
      label: supplement.label,
      gloss: undefined,
      origin: 'supplement',
      priceHt: Math.min(...prices),
      priceMaxHt: Math.max(...prices),
      products: concerned,
      available: priced.length > 0,
    })
  }

  return [...out.values()].sort((a, b) => {
    // Ce qui est réellement commandable passe devant.
    if (a.available !== b.available) return a.available ? -1 : 1
    // Sans surcoût connu d'abord, puis du moins cher au plus cher.
    const pa = a.priceHt ?? 0
    const pb = b.priceHt ?? 0
    if (pa !== pb) return pa - pb
    return a.label.localeCompare(b.label, 'fr')
  })
}

/** Le code désigne-t-il un traitement vendu en supplément sur ce verre ? */
export function isSupplementTreatment(
  code: string,
  product: LensProduct,
  supplements: Supplement[],
): boolean {
  if ((product.coatingCode ?? 'aucun') === code) return false
  return (
    supplements.some((s) => s.code === code && s.kind === 'traitement') &&
    product.supplementPrices[code] != null
  )
}

export function optionOptions(products: LensProduct[]): Array<DimensionOption<LensOption>> {
  const order: LensOption[] = ['clair', 'photochromique', 'polarisant', 'teinte']
  return group(products, optionOf, (key) => ({
    label: OPTION_LABELS[key],
    sublabel: OPTION_PITCH[key],
  })).sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value))
}

/**
 * Réponse enregistrée, réponses suivantes effacées.
 *
 * Les remises à zéro étaient écrites à la main — « on choisit la gamme, donc
 * on efface l'indice » — ce qui supposait un ordre figé. L'ordre des questions
 * étant réglable, répondre à la gamme effaçait l'amincissement déjà choisi dès
 * que celui-ci passait en premier. On se fie donc à l'ordre réellement
 * configuré : seules les questions situées en aval sont remises à zéro.
 */
export function applyAnswer(
  selection: LensSelection,
  id: LensDimension,
  patch: Partial<LensSelection>,
  order: LensDimension[],
): LensSelection {
  const next: LensSelection = { ...selection, ...patch }
  const position = order.indexOf(id)
  if (position < 0) return next
  for (const aval of order.slice(position + 1)) {
    if (aval === 'traitement') {
      next.traitement = null
      next.supplement = null
    } else {
      next[aval] = null as never
    }
  }
  return next
}

/**
 * Références retenues, la moins chère d'abord.
 * Une sélection complète en laisse en général une poignée.
 */
export function resolveProducts(products: LensProduct[], selection: LensSelection): LensProduct[] {
  return poolFor(products, selection)
    .slice()
    .sort((a, b) => (a.listPriceHt ?? Infinity) - (b.listPriceHt ?? Infinity))
}

/**
 * Dimensions qui n'ont qu'une seule réponse possible : inutile de poser la
 * question, on la remplit et on passe.
 */
export function autoResolve(
  products: LensProduct[],
  selection: LensSelection,
  dimensions: LensDimension[],
): Partial<LensSelection> {
  const patch: Partial<LensSelection> = {}
  for (const dimension of dimensions) {
    if (selection[dimension] != null) continue
    const pool = poolFor(products, { ...selection, ...patch }, dimension)
    switch (dimension) {
      case 'gamme': {
        const options = gammeOptions(pool)
        if (options.length === 1) patch.gamme = options[0].value
        break
      }
      case 'indice': {
        const options = indexOptions(pool)
        if (options.length === 1) patch.indice = options[0].value
        break
      }
      case 'traitement': {
        const options = coatingOptions(pool)
        if (options.length === 1) patch.traitement = options[0].value
        break
      }

      case 'option': {
        const options = optionOptions(pool)
        if (options.length === 1) patch.option = options[0].value
        break
      }
      case 'famille':
        break
    }
  }
  return patch
}


/* ------------------------------------------------------------------ */
/* Deuxieme paire                                                      */
/* ------------------------------------------------------------------ */

/**
 * Suggestions de deuxieme paire.
 *
 * Personne n'equipe une deuxieme paire en verre sans correction : proposer
 * l'integralite du catalogue par ordre de prix n'aide pas, cela noie. On part
 * donc de la premiere paire — un progressif appelle un progressif — et on
 * propose trois usages clairs, avec le meme amincissement suggere par defaut.
 */
export type SecondPairIntent = 'identique' | 'solaire' | 'bureau'

export const SECOND_PAIR_LABELS: Record<SecondPairIntent, string> = {
  identique: 'La même chose, en secours',
  solaire: 'Une paire solaire',
  bureau: 'Une paire bureau',
}

export const SECOND_PAIR_PITCH: Record<SecondPairIntent, string> = {
  identique: 'Même type de vision que la paire principale.',
  solaire: 'Teintée ou polarisée, pour l’extérieur.',
  bureau: 'Champ élargi sur écran et à distance de bureau.',
}

export interface SecondPairContext {
  /** Verre de la paire principale. */
  first: LensProduct
  intent: SecondPairIntent
  /** Indice retenu pour la deuxieme paire. `null` = tous. */
  index: number | null
}

/**
 * Verres proposables pour la deuxieme paire.
 * Les verres sans correction sont toujours ecartes : ce n'est pas un
 * equipement de porteur.
 */
export function secondPairCandidates(
  products: LensProduct[],
  ctx: SecondPairContext,
): LensProduct[] {
  return products.filter((p) => {
    if (!p.active) return false
    if (p.labId !== ctx.first.labId) return false
    // Un afocal n'equipe personne : il ne corrige rien.
    if (p.design === 'afocal') return false
    if (ctx.index != null && p.index !== ctx.index) return false

    switch (ctx.intent) {
      case 'identique':
        // Meme geometrie que la premiere paire, et un verre clair.
        return p.design === ctx.first.design && optionOf(p) === 'clair'
      case 'solaire':
        return (
          p.design === ctx.first.design &&
          (optionOf(p) === 'teinte' || optionOf(p) === 'polarisant' || optionOf(p) === 'photochromique')
        )
      case 'bureau':
        return p.officeUse || p.design === 'degressif'
    }
  })
}

/** Indices disponibles pour une intention donnee, le meme que la premiere paire d'abord. */
export function secondPairIndexes(
  products: LensProduct[],
  ctx: Omit<SecondPairContext, 'index'>,
): number[] {
  const set = new Set<number>()
  for (const p of secondPairCandidates(products, { ...ctx, index: null })) {
    if (p.index != null) set.add(p.index)
  }
  return [...set].sort((a, b) => a - b)
}
