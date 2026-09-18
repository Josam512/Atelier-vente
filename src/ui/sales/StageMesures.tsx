/** Mesures : saisie manuelle, aucune obligation, tout peut rester vide. */

import { useSaleStore, type Measurements } from '@/state/saleStore'
import { Notice, NumberField } from '../shared/primitives'

/**
 * Les mesures vont par paire.
 *
 * Un opticien lit un demi-écart droit en regard du gauche, jamais l'un sous
 * l'autre. L'écart total ne se saisit pas : il se déduit des deux demi-écarts,
 * qui sont les seules valeurs réellement utilisées au centrage.
 */
const PAIRS: Array<{
  label: string
  unit: string
  right: keyof Measurements
  left: keyof Measurements
  hint?: string
}> = [
  { label: 'Demi-écart pupillaire', unit: 'mm', right: 'pdRight', left: 'pdLeft' },
  { label: 'Hauteur de montage', unit: 'mm', right: 'heightRight', left: 'heightLeft' },
]

const SINGLES: Array<{ key: keyof Measurements; label: string; unit: string; hint?: string }> = [
  { key: 'vertex', label: 'Distance verre-œil', unit: 'mm', hint: 'Utile aux fortes corrections' },
  { key: 'pantoscopic', label: 'Angle pantoscopique', unit: '°' },
  { key: 'wrap', label: 'Galbe', unit: '°' },
]

export function StageMesures() {
  const measurements = useSaleStore((s) => s.measurements)
  const setMeasurements = useSaleStore((s) => s.setMeasurements)
  const next = useSaleStore((s) => s.next)

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-graphite">Ses mesures</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Renseignées, elles affinent l’estimation d’épaisseur. Laissées vides, la vente se poursuit
          normalement.
        </p>

        <div className="mt-8 space-y-5">
          {PAIRS.map((pair) => {
            const right = measurements[pair.right]
            const left = measurements[pair.left]
            const total = right != null && left != null ? Math.round((right + left) * 10) / 10 : null
            return (
              <div key={pair.label}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="eyebrow">{pair.label}</span>
                  {pair.right === 'pdRight' && total != null && (
                    <span className="num text-2xs text-ink-400">écart total {total} mm</span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['Droit', pair.right],
                      ['Gauche', pair.left],
                    ] as const
                  ).map(([side, key]) => (
                    <div key={key}>
                      <label className="mb-1 block text-2xs text-ink-400">{side}</label>
                      <NumberField
                        placeholder="—"
                        suffix={pair.unit}
                        value={measurements[key] ?? null}
                        onChange={(v) => setMeasurements({ [key]: v })}
                      />
                    </div>
                  ))}
                </div>
                {pair.hint && <p className="mt-1 text-xs text-ink-400">{pair.hint}</p>}
              </div>
            )
          })}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {SINGLES.map((f) => (
              <div key={String(f.key)}>
                <label className="field-label">{f.label}</label>
                <NumberField
                  placeholder="—"
                  suffix={f.unit}
                  value={measurements[f.key] ?? null}
                  onChange={(v) => setMeasurements({ [f.key]: v })}
                />
                {f.hint && <p className="mt-1 text-xs text-ink-400">{f.hint}</p>}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <Notice tone="info">
            Les demi-écarts servent au calcul du décentrement, donc au diamètre réellement taillé :
            c’est lui qui décide de l’épaisseur au bord. L’écart total s’en déduit.
          </Notice>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Continuer
          </button>
          <button type="button" className="btn-quiet" onClick={next}>
            Passer cette étape
          </button>
        </div>
      </div>
    </div>
  )
}
