/**
 * Essayage des teintes en direct.
 *
 * Le catalogue d'un laboratoire nomme ses teintes — « Brun 3 (C) », « DEGRADE
 * Gris Smoke 2 (B) », « Jaune 20% » — mais n'en donne jamais la couleur. Pour
 * les montrer sur le visage du client, il faut pourtant une couleur et une
 * intensité. Ce module les déduit du libellé, et de lui seul :
 *
 * - la **couleur** vient du mot de couleur du libellé ; un nom de fantaisie
 *   (« India », « Sahara ») ne dit rien de sa couleur, donc la teinte n'est pas
 *   simulée plutôt que montrée dans une couleur inventée ;
 * - l'**intensité** vient de la lettre de catégorie entre parenthèses, sinon
 *   d'un pourcentage d'absorption, sinon de la catégorie solaire du fichier.
 *   La lettre passe avant le champ du fichier : sur le catalogue Shamir,
 *   « DEGRADE Vert 4 (D) » porte la catégorie 0 dans son champ, par erreur.
 *
 * L'essayage lui-même tourne sur une page à part (la caméra, le repérage des
 * verres et le rendu y sont déjà au point) : on lui passe la liste des teintes
 * dans le fragment de l'adresse, qui n'est jamais envoyé à un serveur.
 */

import type { Supplement } from './types'

/**
 * Page d'essayage : elle lit la liste des teintes dans `#c=`.
 *
 * C'est la variante « image fluide » : l'image reste en direct quand le client
 * tourne la tête, au lieu de se figer le temps de recalculer le contour des
 * verres. L'autre variante, `/essayage-solaire-ia/`, lit la même liste : il
 * suffit de changer cette adresse pour y revenir.
 */
export const TRY_ON_URL = 'https://pro.luneyes.com/essayage-solaire-ia-fluide/'

export interface TintPreview {
  code: string
  name: string
  /** Couleur indicative du verre, `#rrggbb`. */
  hex: string
  /** Catégorie solaire, de 0 (très clair) à 4 (très foncé). */
  category: 0 | 1 | 2 | 3 | 4
  gradient: boolean
}

/**
 * Couleurs indicatives des teintes solaires courantes. L'ordre compte : la
 * première règle qui reconnaît le libellé l'emporte, d'où « gris smoke » et
 * « gris vert » avant « gris ».
 */
const COLOURS: Array<[RegExp, string]> = [
  [/\bgris[\s-]*(smoke|fum[eé])\b|\bsmoke\b|\bfum[eé]\b/, '#5A5651'],
  [/\bgris[\s-]*vert\b|\bg[\s-]?15\b/, '#4A5A48'],
  [/\b(gris|grey|gray)\b/, '#54585C'],
  [/\b(brun|brown|marron|havane)\b/, '#6B4226'],
  [/\b(vert|green)\b/, '#47583F'],
  [/\b(jaune|yellow)\b/, '#D9B93A'],
  [/\b(orange)\b/, '#D07A2D'],
  [/\b(bleu|blue)\b/, '#2F5F96'],
  [/\b(rose|pink)\b/, '#C98AA0'],
  [/\b(violet|purple|mauve)\b/, '#5B4A80'],
  [/\b(rouge|red)\b/, '#A33A2E'],
]

const LETTER_CATEGORY: Record<string, TintPreview['category']> = { A: 0, AB: 1, B: 2, C: 3, D: 4 }

/** Sans accents ni majuscules : « DÉGRADÉ » et « degrade » se valent. */
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Catégorie solaire d'une part de lumière transmise (ISO 12312-1). */
function categoryOfTransmission(tau: number): TintPreview['category'] {
  if (tau >= 0.8) return 0
  if (tau > 0.43) return 1
  if (tau > 0.18) return 2
  if (tau > 0.08) return 3
  return 4
}

function categoryOf(s: Pick<Supplement, 'label' | 'solarCategory'>): TintPreview['category'] {
  const letter = s.label.match(/\(\s*(AB|A|B|C|D)\s*\)/i)
  if (letter) return LETTER_CATEGORY[letter[1].toUpperCase()]
  // « Jaune 20% » : la teinte absorbe 20 % de la lumière, elle en transmet 80 %.
  const percent = s.label.match(/(\d{1,2})\s*%/)
  if (percent) return categoryOfTransmission(1 - Number(percent[1]) / 100)
  const c = Math.round(s.solarCategory ?? 0)
  return (c >= 0 && c <= 4 ? c : 0) as TintPreview['category']
}

/** Ce qu'on peut montrer d'une teinte du catalogue, ou `null` si sa couleur n'est pas connue. */
export function tintPreviewOf(
  s: Pick<Supplement, 'code' | 'label' | 'kind' | 'gradient' | 'solarCategory'>,
): TintPreview | null {
  if (s.kind !== 'teinte') return null
  const text = plain(s.label)
  const colour = COLOURS.find(([re]) => re.test(text))
  if (!colour) return null
  return {
    code: s.code,
    name: s.label,
    hex: colour[1],
    category: categoryOf(s),
    gradient: s.gradient || /\bdegrade\b/.test(text),
  }
}

/** Base64 pour adresse, depuis du texte quelconque (les libellés portent des accents). */
function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * Adresse de l'essayage pour ces teintes. La liste voyage dans le fragment
 * (`#c=`), donc elle n'apparaît dans aucun journal de serveur et n'est pas
 * limitée par la longueur d'une requête.
 */
export function buildTryOnUrl(
  tints: TintPreview[],
  opts: { selectedCode?: string; label?: string; base?: string } = {},
): string {
  const payload = {
    l: opts.label ?? '',
    s: opts.selectedCode ?? '',
    t: tints.slice(0, 60).map((t) => ({
      i: t.code,
      n: t.name,
      h: t.hex,
      k: t.category,
      ...(t.gradient ? { g: 1 } : {}),
    })),
  }
  return `${opts.base ?? TRY_ON_URL}#c=${base64Url(JSON.stringify(payload))}`
}
