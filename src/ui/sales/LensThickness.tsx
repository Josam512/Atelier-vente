/**
 * Épaisseur du verre dans la monture choisie — à titre indicatif.
 *
 * Tout vient de ce qui est déjà saisi : la correction de chaque œil, les
 * demi-écarts et hauteurs, et les cotes de la monture (A, B, pont) lues dans
 * le catalogue EDI du monturier ou relevées sur la branche. Un fichier de
 * forme OMA, quand il existe, remplace la forme approchée.
 *
 * Ce qui manque est supposé, et l'écran le dit : un chiffre sans ses
 * hypothèses ferait croire à une fiche de fabrication.
 */

import { useMemo } from 'react'
import {
  DEFAULT_MONO_PD,
  availableDiameter,
  estimatePairThickness,
  thicknessAssumptions,
  type Centration,
  type EyeRx,
  type EyeThickness,
  type FrameGeometry,
  type PairThickness,
  type ThicknessAssumption,
} from '@/domain/frameThickness'
import { isEyeFilled, type EyeRx as PrescriptionEye } from '@/domain/prescription'
import type { LensProduct } from '@/domain/types'
import { useCommerceStore } from '@/state/commerceStore'
import { useSaleStore, type FrameSelection } from '@/state/saleStore'
import { Pill } from '../shared/primitives'

/** Calibre retenu quand aucune monture n'a encore de cotes. */
const FALLBACK = { hbox: 52, dbl: 18 }

const ASSUMPTION_LABELS: Record<ThicknessAssumption | 'monture-supposee', string> = {
  'monture-supposee': `Monture sans cotes : calibre ${FALLBACK.hbox}□${FALLBACK.dbl} supposé`,
  'demi-ecart-suppose': `Demi-écart non mesuré : ${String(DEFAULT_MONO_PD).replace('.', ',')} mm supposé`,
  'hauteur-supposee': 'Hauteur non mesurée : centre du calibre',
  'forme-approchee': 'Forme approchée d’après les cotes',
  'cote-b-supposee': 'Cote B absente : proportion usuelle',
  'montage-inconnu': 'Montage non choisi : cerclé retenu',
}

const MOUNT_LABELS: Record<FrameSelection['mount'], string> = {
  cercle: 'cerclé',
  nylor: 'nylor',
  perce: 'percé',
  aucun: 'montage non précisé',
}

const mm = (n: number) => n.toFixed(1).replace('.', ',')

function toRx(eye: PrescriptionEye): EyeRx | null {
  if (!isEyeFilled(eye)) return null
  return { sphere: eye.sphere ?? 0, cylinder: eye.cylinder, axis: eye.axis }
}

export interface ThicknessContext {
  rx: { od: EyeRx | null; og: EyeRx | null }
  frame: FrameGeometry
  centration: { od: Centration; og: Centration }
  assumptions: Array<ThicknessAssumption | 'monture-supposee'>
  /** Ligne de base lisible : « Modèle P8 · A 45 · B 40 · pont 19 · … ». */
  basis: string
}

/**
 * Rassemble ce que le calcul demande, pour l'équipement en cours.
 * Rien n'est calculé sans correction : une épaisseur de verre plan n'apprend
 * rien au client.
 */
export function useThicknessContext(frameSelection: FrameSelection | undefined): ThicknessContext | null {
  const prescription = useSaleStore((s) => s.prescription)
  const measurements = useSaleStore((s) => s.measurements)
  const shapes = useCommerceStore((s) => s.shapes)

  return useMemo(() => {
    const rx = { od: toRx(prescription.od), og: toRx(prescription.og) }
    if (!rx.od && !rx.og) return null

    const f = frameSelection
    const hasSizes = f?.a != null && f?.dbl != null
    const shape = f?.shapeId ? shapes.find((s) => s.id === f.shapeId) : undefined
    const contour =
      shape && shape.source === 'fichier_oma' && (shape.right.length || shape.left.length)
        ? { od: shape.right.length ? shape.right : undefined, og: shape.left.length ? shape.left : undefined }
        : undefined
    const hbox = hasSizes ? f!.a! : (shape?.a ?? FALLBACK.hbox)
    const dbl = hasSizes ? f!.dbl! : (shape?.dbl ?? FALLBACK.dbl)
    const frame: FrameGeometry = {
      hbox,
      vbox: f?.b ?? shape?.b ?? null,
      dbl,
      contour,
      genericShape: f?.genericShape,
      mount: f?.mount ?? 'aucun',
    }

    // Les demi-écarts sont la mesure de centrage ; à défaut, la moitié de
    // l'écart total.
    const half = measurements.pdTotal != null ? measurements.pdTotal / 2 : null
    const centration = {
      od: { monoPd: measurements.pdRight ?? half, height: measurements.heightRight },
      og: { monoPd: measurements.pdLeft ?? half, height: measurements.heightLeft },
    }

    const assumptions: ThicknessContext['assumptions'] = []
    if (!hasSizes && !shape?.a) assumptions.push('monture-supposee')
    assumptions.push(...thicknessAssumptions(frame, centration))

    const name = [f?.brand, f?.model].filter(Boolean).join(' ')
    const pd = (v: number | null) => (v == null ? '—' : mm(v))
    const basis = [
      name || 'Monture',
      `A ${hbox}`,
      frame.vbox != null ? `B ${frame.vbox}` : null,
      `pont ${dbl}`,
      `½ écarts ${pd(centration.od.monoPd)} / ${pd(centration.og.monoPd)}`,
      MOUNT_LABELS[frame.mount],
    ]
      .filter(Boolean)
      .join(' · ')

    return { rx, frame, centration, assumptions, basis }
  }, [prescription, measurements, shapes, frameSelection])
}

/** Densité du matériau déclarée par le verrier pour cet indice, si elle l'est. */
export function densityOf(products: LensProduct[]): number | undefined {
  return products.find((p) => p.density != null && p.density > 0)?.density
}

export function pairFor(ctx: ThicknessContext, index: number, density?: number): PairThickness {
  return estimatePairThickness({ rx: ctx.rx, index, frame: ctx.frame, centration: ctx.centration, density })
}

/** « OD 4,6 · OG 5,1 mm au bord · 12 g », pour une carte d'indice. */
export function shortThickness(pair: PairThickness): string {
  const eyes = [pair.od && `OD ${mm(pair.od.visible.thickness)}`, pair.og && `OG ${mm(pair.og.visible.thickness)}`]
    .filter(Boolean)
    .join(' · ')
  const where = pair.thicker?.visible.where === 'centre' ? 'au centre' : 'au bord'
  return `${eyes} mm ${where} · ${Math.round(pair.weightGrams)} g la paire`
}

/* ------------------------------------------------------------------------ */
/* Coupe à l'échelle                                                         */
/* ------------------------------------------------------------------------ */

const PX_PER_MM = 4

function Section({ eye, scale }: { eye: EyeThickness; scale: { width: number; depth: number; top: number } }) {
  // Vu de face, l'œil droit du client est à gauche : son côté temporal aussi.
  const flip = eye.eye === 'od' ? -1 : 1
  const pts = [...eye.section].map((p) => ({ ...p, x: p.x * flip })).sort((a, b) => a.x - b.x)
  const left = -scale.width / 2
  const x = (v: number) => (v - left) * PX_PER_MM
  const y = (v: number) => (v - scale.top) * PX_PER_MM + 6
  const front = pts.map((p) => `${x(p.x).toFixed(1)},${y(p.front).toFixed(1)}`)
  const back = [...pts].reverse().map((p) => `${x(p.x).toFixed(1)},${y(p.back).toFixed(1)}`)
  const w = scale.width * PX_PER_MM
  const h = scale.depth * PX_PER_MM + 12
  const edge = (p: { front: number; back: number }) => mm(p.back - p.front)
  const first = pts[0]
  const last = pts[pts.length - 1]
  const [leftLabel, rightLabel] = flip < 0 ? ['temporal', 'nasal'] : ['nasal', 'temporal']
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between text-2xs text-ink-500">
        <span>{eye.eye === 'od' ? 'Œil droit' : 'Œil gauche'}</span>
        <span className="num">
          centre {mm(eye.centerThickness)} · bord max {mm(eye.maxEdge.thickness)} mm
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${w} ${h.toFixed(1)}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Coupe horizontale à l’échelle, ${eye.eye === 'od' ? 'œil droit' : 'œil gauche'}`}
      >
        <polygon points={[...front, ...back].join(' ')} className="fill-brass-600/15 stroke-brass-700" strokeWidth={1} />
        <line x1={x(0)} x2={x(0)} y1={2} y2={h - 2} className="stroke-ink-300" strokeDasharray="2 3" strokeWidth={0.75} />
      </svg>
      <div className="num mt-0.5 flex justify-between text-2xs text-ink-500">
        <span>
          {leftLabel} {edge(first)}
        </span>
        <span>
          {rightLabel} {edge(last)}
        </span>
      </div>
    </figure>
  )
}

/** Échelle commune aux deux yeux : on compare ce qui est comparable. */
function commonScale(eyes: EyeThickness[]) {
  let half = 0
  let top = Infinity
  let bottom = -Infinity
  for (const e of eyes) {
    for (const p of e.section) {
      half = Math.max(half, Math.abs(p.x))
      top = Math.min(top, p.front, p.back)
      bottom = Math.max(bottom, p.front, p.back)
    }
  }
  return { width: Math.ceil(half * 2 + 2), depth: bottom - top, top }
}

/** Détail sous les cartes d'indice : les deux yeux, la coupe, les hypothèses. */
export function ThicknessPanel({
  ctx,
  pair,
  title,
  availableBlank,
}: {
  ctx: ThicknessContext
  pair: PairThickness
  title: string
  /** Diamètre que le catalogue propose pour cette correction, s'il est connu. */
  availableBlank?: { od: number | null; og: number | null }
}) {
  const eyes = [pair.od, pair.og].filter((e): e is EyeThickness => e != null)
  if (!eyes.length) return null
  const scale = commonScale(eyes)
  const tooSmall = eyes.filter((e) => {
    const d = availableBlank?.[e.eye]
    return d != null && d < e.minimumBlankSize
  })
  return (
    <div className="card-dark mt-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="eyebrow">{title}</span>
        <span className="num text-xs text-ink-400">{ctx.basis}</span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
        {eyes.map((e) => (
          <Section key={e.eye} eye={e} scale={scale} />
        ))}
      </div>
      <dl className="num mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
        {eyes.map((e) => (
          <div key={e.eye} className="contents">
            <dt className="text-ink-500">{e.eye.toUpperCase()} — poids</dt>
            <dd className="text-graphite">{mm(e.weightGrams)} g</dd>
            <dt className="text-ink-500">{e.eye.toUpperCase()} — Ø nécessaire</dt>
            <dd className="text-graphite">
              {e.minimumBlankSize} mm
              {availableBlank?.[e.eye] != null && (
                <span className="text-ink-500"> / {availableBlank[e.eye]} dispo</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {tooSmall.length > 0 && (
        <p className="mt-3 text-xs text-rust-500">
          Diamètre insuffisant pour {tooSmall.map((e) => e.eye.toUpperCase()).join(' et ')} dans ce calibre : à
          confirmer avec le laboratoire.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {ctx.assumptions.map((a) => (
          <Pill key={a}>{ASSUMPTION_LABELS[a]}</Pill>
        ))}
      </div>
      <p className="mt-3 text-2xs leading-relaxed text-ink-500">
        À titre indicatif : verre sphérique, base usuelle{pair.thicker ? ` (${String(pair.thicker.baseCurve).replace('.', ',')} D)` : ''},
        sans galbe. Un asphérique est plus mince ; le laboratoire donne le chiffre de fabrication.
      </p>
    </div>
  )
}

/** Diamètres catalogue disponibles pour la correction de chaque œil. */
export function blankFor(product: LensProduct | undefined, ctx: ThicknessContext) {
  if (!product?.priceZones?.length) return undefined
  return {
    od: ctx.rx.od ? availableDiameter(product.priceZones, ctx.rx.od) : null,
    og: ctx.rx.og ? availableDiameter(product.priceZones, ctx.rx.og) : null,
  }
}

/** Une ligne au récapitulatif : ce que le client a choisi, dans sa monture. */
export function RecapThickness({
  frame,
  product,
  clientView,
}: {
  frame: FrameSelection | undefined
  product: LensProduct | undefined
  clientView: boolean
}) {
  const ctx = useThicknessContext(frame)
  const pair = useMemo(
    () => (ctx && product?.index ? pairFor(ctx, product.index, product.density) : null),
    [ctx, product],
  )
  if (!ctx || !pair || !product) return null
  const blank = blankFor(product, ctx)
  const short = [pair.od, pair.og].filter(
    (e): e is EyeThickness => e != null && blank?.[e.eye] != null && blank[e.eye]! < e.minimumBlankSize,
  )
  return (
    <div className="border-b border-line-soft px-5 py-3 text-xs">
      <span className="text-ink-500">Épaisseur estimée · </span>
      <span className="num text-graphite">{shortThickness(pair)}</span>
      {!clientView && <span className="num block pt-0.5 text-2xs text-ink-500">{ctx.basis}</span>}
      {!clientView && short.length > 0 && (
        <span className="block pt-1 text-rust-500">
          Diamètre catalogue insuffisant pour {short.map((e) => e.eye.toUpperCase()).join(' et ')} (
          {short.map((e) => `${e.minimumBlankSize} mm nécessaires`).join(', ')}) : à confirmer avec le laboratoire.
        </span>
      )}
    </div>
  )
}
