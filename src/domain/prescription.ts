/**
 * Prescription : saisie, transposition cylindrique, lecture optique.
 *
 * Regle produit : la prescription d'origine n'est JAMAIS ecrasee. On conserve
 * ce que l'ordonnance dit, et on calcule une vue d'affichage selon le reglage
 * du magasin (cylindre positif par defaut).
 */

export type CylinderMode = 'positif' | 'negatif' | 'tel_que_prescrit'

export type PrismBase = 'nasal' | 'temporal' | 'sup' | 'inf' | ''

export interface EyeRx {
  sphere: number | null
  cylinder: number | null
  axis: number | null
  addition: number | null
  prism: number | null
  prismBase: PrismBase
}

export interface Prescription {
  od: EyeRx
  og: EyeRx
  /** Mode dans lequel l'ordonnance a ete saisie. */
  enteredAs: 'positif' | 'negatif'
  prescriberDate?: string
}

export const emptyEye = (): EyeRx => ({
  sphere: null,
  cylinder: null,
  axis: null,
  addition: null,
  prism: null,
  prismBase: '',
})

export const emptyPrescription = (): Prescription => ({
  od: emptyEye(),
  og: emptyEye(),
  enteredAs: 'negatif',
})

/** Ramene un axe dans ]0, 180]. */
export function normalizeAxis(axis: number): number {
  let a = axis % 180
  if (a <= 0) a += 180
  return a
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Transposition optique : S' = S + C, C' = -C, A' = A +/- 90 (normalise).
 * Exemple : -2.00 (-1.50) 20 devient -3.50 (+1.50) 110.
 */
export function transpose(eye: EyeRx): EyeRx {
  if (eye.sphere == null || eye.cylinder == null || eye.cylinder === 0) return { ...eye }
  const axis = eye.axis == null ? null : normalizeAxis(eye.axis + 90)
  return {
    ...eye,
    sphere: r2(eye.sphere + eye.cylinder),
    cylinder: r2(-eye.cylinder),
    axis,
  }
}

/** Vue d'affichage d'un oeil selon le reglage magasin. */
export function displayEye(eye: EyeRx, mode: CylinderMode): EyeRx {
  if (mode === 'tel_que_prescrit' || eye.cylinder == null || eye.cylinder === 0) return { ...eye }
  if (mode === 'positif' && eye.cylinder < 0) return transpose(eye)
  if (mode === 'negatif' && eye.cylinder > 0) return transpose(eye)
  return { ...eye }
}

export function displayPrescription(rx: Prescription, mode: CylinderMode): Prescription {
  return { ...rx, od: displayEye(rx.od, mode), og: displayEye(rx.og, mode) }
}

/** Equivalent spherique : S + C/2. Base des recommandations d'amincissement. */
export function sphericalEquivalent(eye: EyeRx): number | null {
  if (eye.sphere == null) return null
  return r2(eye.sphere + (eye.cylinder ?? 0) / 2)
}

/** Puissance la plus forte en valeur absolue, tous meridiens confondus. */
export function strongestMeridian(eye: EyeRx): number | null {
  if (eye.sphere == null) return null
  const other = r2(eye.sphere + (eye.cylinder ?? 0))
  return Math.abs(other) > Math.abs(eye.sphere) ? other : eye.sphere
}

export function isEyeFilled(eye: EyeRx): boolean {
  return eye.sphere != null || eye.cylinder != null || eye.addition != null
}

export function isRxFilled(rx: Prescription): boolean {
  return isEyeFilled(rx.od) || isEyeFilled(rx.og)
}

/** Addition retenue pour le dossier (la plus forte des deux yeux). */
export function additionOf(rx: Prescription): number | null {
  const values = [rx.od.addition, rx.og.addition].filter((v): v is number => v != null && v > 0)
  return values.length ? Math.max(...values) : null
}

/** Sphere la plus forte du dossier, en valeur absolue. */
export function maxAbsPower(rx: Prescription): number | null {
  const values = [strongestMeridian(rx.od), strongestMeridian(rx.og)].filter(
    (v): v is number => v != null,
  )
  if (!values.length) return null
  return values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a))
}

export function maxAbsCylinder(rx: Prescription): number | null {
  const values = [rx.od.cylinder, rx.og.cylinder].filter((v): v is number => v != null)
  if (!values.length) return null
  return values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a))
}

/** Anisometropie : ecart d'equivalent spherique entre les deux yeux. */
export function anisometropia(rx: Prescription): number | null {
  const a = sphericalEquivalent(rx.od)
  const b = sphericalEquivalent(rx.og)
  if (a == null || b == null) return null
  return r2(Math.abs(a - b))
}

/** Listes deroulantes : pas de 0.25 dioptrie, bornes usuelles. */
export function steps(min: number, max: number, step: number): number[] {
  const out: number[] = []
  const n = Math.round((max - min) / step)
  for (let i = 0; i <= n; i++) out.push(r2(min + i * step))
  return out
}

export const SPHERE_VALUES = steps(-25, 25, 0.25)
export const CYLINDER_NEG_VALUES = steps(-10, 0, 0.25).reverse()
export const CYLINDER_POS_VALUES = steps(0, 10, 0.25)
/**
 * Mode « tel que prescrit » : aucune conversion, donc les deux signes.
 *
 * N'offrir que des cylindres positifs dans ce mode rendait impossible la
 * saisie d'une ordonnance en cylindre negatif — la forme la plus courante en
 * France — et vidait silencieusement le champ quand la lecture d'ordonnance y
 * reportait une valeur negative.
 */
export const CYLINDER_ANY_VALUES = steps(-10, 10, 0.25)
export const AXIS_VALUES = steps(1, 180, 1)
export const ADDITION_VALUES = steps(0.75, 4, 0.25)
export const PRISM_VALUES = steps(0.25, 10, 0.25)

/** Formatage optique : signe explicite, deux decimales. */
export function fmtDiopter(v: number | null | undefined): string {
  if (v == null) return '—'
  const s = v.toFixed(2)
  return v > 0 ? `+${s}` : s
}

export function fmtEye(eye: EyeRx): string {
  if (!isEyeFilled(eye)) return 'non renseigné'
  const parts = [fmtDiopter(eye.sphere)]
  if (eye.cylinder != null && eye.cylinder !== 0) {
    parts.push(`(${fmtDiopter(eye.cylinder)})`)
    if (eye.axis != null) parts.push(`${eye.axis}°`)
  }
  if (eye.addition != null && eye.addition > 0) parts.push(`Add ${fmtDiopter(eye.addition)}`)
  return parts.join(' ')
}
