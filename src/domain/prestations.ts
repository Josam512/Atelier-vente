/**
 * Prestations techniques.
 *
 * Détourage, cylindre supérieur à 4, prisme, appairage : ce sont des lignes de
 * commande au verrier, pas des options de vente. Un client n'a rien à décider
 * là-dessus, et lui faire cocher « Diamètre réduit » n'a aucun sens.
 *
 * Elles se déduisent de la correction, du montage et du verre retenu, puis
 * s'ajoutent au devis sans passer par l'écran client. L'opticien les voit dans
 * le récapitulatif vendeur et peut les corriger.
 */

import type { Supplement } from './types'
import { maxAbsCylinder, type Prescription } from './prescription'

export type MountType = 'cercle' | 'nylor' | 'perce' | 'aucun'

export const MOUNT_LABELS: Record<MountType, string> = {
  cercle: 'Monture cerclée',
  nylor: 'Nylor',
  perce: 'Percée',
  aucun: 'Pas de détourage',
}

export interface PrestationContext {
  prescription: Prescription
  mount: MountType
  /** Vrai quand un contour de calibre est disponible pour le détourage. */
  hasShape: boolean
}

export interface DeducedPrestation {
  /** Code du supplément dans le catalogue du laboratoire. */
  code: string
  label: string
  /** Pourquoi elle est facturée, en clair pour l'opticien. */
  reason: string
}

/** Codes ALF des prestations que l'on sait déduire. */
const CODES = {
  cyl4: '041',
  cyl6: '054',
  prisme: '102',
  prismeFort: '100',
  detourageCercle: '71',
  detourageNylon: '72',
  detouragePerce: '73',
} as const

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Prestations impliquées par un dossier.
 *
 * On ne déduit que ce qui est certain : un cylindre lu sur l'ordonnance, un
 * prisme saisi, un montage choisi. Rien n'est ajouté « au cas où ».
 */
export function deducePrestations(ctx: PrestationContext): DeducedPrestation[] {
  const out: DeducedPrestation[] = []

  const cylinder = maxAbsCylinder(ctx.prescription)
  if (cylinder != null) {
    const value = Math.abs(cylinder)
    if (value > 6) {
      out.push({
        code: CODES.cyl6,
        label: 'Cylindre supérieur à 6',
        reason: `Astigmatisme de ${round2(value)} dioptries`,
      })
    } else if (value > 4) {
      out.push({
        code: CODES.cyl4,
        label: 'Cylindre supérieur à 4',
        reason: `Astigmatisme de ${round2(value)} dioptries`,
      })
    }
  }

  const prisms = [ctx.prescription.od.prism, ctx.prescription.og.prism].filter(
    (v): v is number => v != null && v > 0,
  )
  if (prisms.length) {
    const strongest = Math.max(...prisms)
    out.push(
      strongest > 4
        ? { code: CODES.prismeFort, label: 'Prisme supérieur à 4', reason: `Prisme de ${strongest} dioptries` }
        : { code: CODES.prisme, label: 'Prisme', reason: `Prisme de ${strongest} dioptries` },
    )
  }

  if (ctx.mount !== 'aucun') {
    const byMount: Record<Exclude<MountType, 'aucun'>, { code: string; label: string }> = {
      cercle: { code: CODES.detourageCercle, label: 'Détourage cerclé' },
      nylor: { code: CODES.detourageNylon, label: 'Détourage nylor' },
      perce: { code: CODES.detouragePerce, label: 'Détourage percé' },
    }
    const entry = byMount[ctx.mount]
    out.push({
      ...entry,
      reason: ctx.hasShape
        ? `${MOUNT_LABELS[ctx.mount]}, forme du calibre disponible`
        : `${MOUNT_LABELS[ctx.mount]}, forme à fournir au laboratoire`,
    })
  }

  return out
}

/**
 * Ce qui reste proposable au client : jamais une prestation technique.
 * Les traitements et les teintes, oui — ce sont des choix de confort.
 */
export function isClientFacing(supplement: Supplement): boolean {
  return supplement.kind === 'traitement' || supplement.kind === 'teinte'
}
