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

import type { LensProduct } from './types'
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
  /** Code de traitement du catalogue, ou `null` pour « sans traitement ». */
  traitement: string | null
  option: LensOption | null
}

export const emptySelection = (): LensSelection => ({
  famille: null,
  gamme: null,
  indice: null,
  traitement: null,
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
  if (ignore !== 'traitement' && selection.traitement && coatingKeyOf(product) !== selection.traitement) {
    return false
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

/** Traitements réellement présents, nommés comme au catalogue. */
export function coatingOptions(products: LensProduct[]): Array<DimensionOption<string>> {
  return group(
    products,
    coatingKeyOf,
    (key, sample) => ({
      label: sample.coatingLabel ?? (key === 'aucun' ? 'Sans traitement' : key),
    }),
  ).sort((a, b) => (a.fromListPriceHt ?? 0) - (b.fromListPriceHt ?? 0))
}

export function optionOptions(products: LensProduct[]): Array<DimensionOption<LensOption>> {
  const order: LensOption[] = ['clair', 'photochromique', 'polarisant', 'teinte']
  return group(products, optionOf, (key) => ({
    label: OPTION_LABELS[key],
    sublabel: OPTION_PITCH[key],
  })).sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value))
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
