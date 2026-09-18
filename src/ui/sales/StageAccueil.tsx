/**
 * Accueil : on commence par la personne, jamais par le produit.
 * Aucun nom n'est prerempli, rien n'est obligatoire.
 */

import { NEED_OPTIONS } from '@/domain/recommendation'
import { useSaleStore } from '@/state/saleStore'
import { NumberField, cx } from '../shared/primitives'

export function StageAccueil() {
  const client = useSaleStore((s) => s.client)
  const setClient = useSaleStore((s) => s.setClient)
  const next = useSaleStore((s) => s.next)

  const toggleNeed = (id: string) =>
    setClient({
      needs: client.needs.includes(id) ? client.needs.filter((n) => n !== id) : [...client.needs, id],
    })

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-16">
      <div className="stack-fade">
        <span className="eyebrow">Nouveau dossier</span>
        <h1 className="display-1 mt-3 max-w-2xl text-graphite">
          Faisons connaissance avant de parler verres.
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-300">
          Ces informations restent facultatives. Elles servent uniquement à personnaliser le conseil :
          sans elles, l’outil ne prétendra rien recommander.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="field-label" htmlFor="firstName">
              Prénom
            </label>
            <input
              id="firstName"
              className="field"
              value={client.firstName}
              autoComplete="off"
              placeholder="Prénom"
              onChange={(e) => setClient({ firstName: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="lastName">
              Nom
            </label>
            <input
              id="lastName"
              className="field"
              value={client.lastName}
              autoComplete="off"
              placeholder="Nom"
              onChange={(e) => setClient({ lastName: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="age">
              Âge
            </label>
            <NumberField
              id="age"
              placeholder="—"
              suffix="ans"
              value={client.age}
              onChange={(age) => setClient({ age })}
            />
            <p className="mt-1.5 text-xs text-ink-400">
              Détermine si une recommandation a du sens : un enfant n’est pas un presbyte.
            </p>
          </div>
        </div>

        <div className="mt-10">
          <span className="eyebrow">Comment se passe sa journée&nbsp;?</span>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {NEED_OPTIONS.map((need) => {
              const selected = client.needs.includes(need.id)
              return (
                <button
                  key={need.id}
                  type="button"
                  data-selected={selected}
                  onClick={() => toggleNeed(need.id)}
                  className="choice-card items-start gap-2 p-4"
                >
                  <span
                    className={cx(
                      'text-xl transition-colors',
                      selected ? 'text-brass-700' : 'text-ink-400',
                    )}
                  >
                    {need.icon}
                  </span>
                  <span className="text-sm leading-snug text-graphite">{need.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Continuer
          </button>
          <button type="button" className="btn-quiet" onClick={() => useSaleStore.getState().setStage('verres')}>
            Aller directement au choix des verres
          </button>
        </div>
      </div>
    </div>
  )
}
