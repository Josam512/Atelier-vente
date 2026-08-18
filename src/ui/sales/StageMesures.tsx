/** Mesures : saisie manuelle, aucune obligation, tout peut rester vide. */

import { useSaleStore } from '@/state/saleStore'
import { Notice } from '../shared/primitives'

const FIELDS: Array<{ key: keyof ReturnType<typeof useSaleStore.getState>['measurements']; label: string; unit: string; hint?: string }> = [
  { key: 'pdTotal', label: 'Écart pupillaire total', unit: 'mm' },
  { key: 'pdRight', label: 'Demi-écart droit', unit: 'mm' },
  { key: 'pdLeft', label: 'Demi-écart gauche', unit: 'mm' },
  { key: 'heightRight', label: 'Hauteur droite', unit: 'mm' },
  { key: 'heightLeft', label: 'Hauteur gauche', unit: 'mm' },
  { key: 'vertex', label: 'Distance verre-œil', unit: 'mm', hint: 'Utile aux fortes corrections' },
  { key: 'pantoscopic', label: 'Angle pantoscopique', unit: '°' },
  { key: 'wrap', label: 'Galbe', unit: '°' },
]

export function StageMesures() {
  const measurements = useSaleStore((s) => s.measurements)
  const setMeasurements = useSaleStore((s) => s.setMeasurements)
  const next = useSaleStore((s) => s.next)

  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-10 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-ivory">Ses mesures</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Renseignées, elles affinent l’estimation d’épaisseur. Laissées vides, la vente se poursuit
          normalement.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map((f) => (
            <div key={String(f.key)}>
              <label className="field-label">{f.label}</label>
              <div className="relative">
                <input
                  className="field num pr-10"
                  inputMode="decimal"
                  placeholder="—"
                  value={measurements[f.key] ?? ''}
                  onChange={(e) =>
                    setMeasurements({
                      [f.key]: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')),
                    })
                  }
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400">
                  {f.unit}
                </span>
              </div>
              {f.hint && <p className="mt-1 text-xs text-ink-400">{f.hint}</p>}
            </div>
          ))}
        </div>

        <div className="mt-6">
          <Notice tone="info">
            L’écart pupillaire sert au calcul du décentrement, donc au diamètre réellement taillé :
            c’est lui qui décide de l’épaisseur au bord.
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
