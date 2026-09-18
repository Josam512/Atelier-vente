/**
 * Administration.
 *
 * Espace strictement separe du mode vente, verrouillable par code. C'est ici
 * que vivent catalogues, prix, remises, offres et parcours — jamais sur
 * l'ecran montre au client.
 */

import { useState } from 'react'
import { useSettingsStore } from '@/state/settingsStore'
import { AdminDashboard } from './AdminDashboard'
import { AdminCatalogues } from './AdminCatalogues'
import { AdminProduits } from './AdminProduits'
import { AdminRemises } from './AdminRemises'
import { AdminDecomposition } from './AdminDecomposition'
import { AdminSupplements } from './AdminSupplements'
import { AdminOffres } from './AdminOffres'
import { AdminParcours } from './AdminParcours'
import { AdminMontures } from './AdminMontures'
import { AdminMedias } from './AdminMedias'
import { AdminReglages } from './AdminReglages'
import { AdminHistorique } from './AdminHistorique'
import { cx } from '../shared/primitives'

type Section =
  | 'tableau'
  | 'catalogues'
  | 'produits'
  | 'remises'
  | 'decomposition'
  | 'supplements'
  | 'offres'
  | 'parcours'
  | 'montures'
  | 'medias'
  | 'historique'
  | 'reglages'

const SECTIONS: Array<{ id: Section; label: string; icon: string; group: string }> = [
  { id: 'tableau', label: 'Tableau de bord', icon: '◈', group: 'Pilotage' },
  { id: 'historique', label: 'Dossiers & ventes', icon: '❐', group: 'Pilotage' },
  { id: 'catalogues', label: 'Laboratoires & EDI', icon: '⊞', group: 'Catalogues' },
  { id: 'produits', label: 'Produits & prix', icon: '≡', group: 'Catalogues' },
  { id: 'supplements', label: 'Traitements & teintes', icon: '◐', group: 'Catalogues' },
  { id: 'montures', label: 'Montures & formes', icon: '⌾', group: 'Catalogues' },
  { id: 'remises', label: 'Remises & coefficients', icon: '%', group: 'Commerce' },
  { id: 'decomposition', label: 'Décomposition des prix', icon: '⧉', group: 'Commerce' },
  { id: 'offres', label: 'Offres & deuxième paire', icon: '✦', group: 'Commerce' },
  { id: 'parcours', label: 'Parcours de vente', icon: '⇉', group: 'Commerce' },
  { id: 'medias', label: 'Médiathèque', icon: '▣', group: 'Commerce' },
  { id: 'reglages', label: 'Réglages', icon: '⚙', group: 'Système' },
]

const VIEWS: Record<Section, () => JSX.Element> = {
  tableau: AdminDashboard,
  catalogues: AdminCatalogues,
  produits: AdminProduits,
  remises: AdminRemises,
  decomposition: AdminDecomposition,
  supplements: AdminSupplements,
  offres: AdminOffres,
  parcours: AdminParcours,
  montures: AdminMontures,
  medias: AdminMedias,
  historique: AdminHistorique,
  reglages: AdminReglages,
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const pin = useSettingsStore((s) => s.preferences.adminPin)
  const [value, setValue] = useState('')
  const [error, setError] = useState(false)

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 px-6">
      <form
        className="card-dark w-full max-w-sm p-8"
        onSubmit={(e) => {
          e.preventDefault()
          if (value === pin) onUnlock()
          else setError(true)
        }}
      >
        <span className="eyebrow">Espace protégé</span>
        <h1 className="display-2 mt-2 text-graphite">Administration</h1>
        <p className="mt-2 text-sm text-ink-300">
          Prix d’achat, remises et marges ne sont jamais visibles depuis le mode vente.
        </p>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          className="field num mt-5 text-center text-lg tracking-[0.4em]"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError(false)
          }}
          placeholder="••••"
        />
        {error && <p className="mt-2 text-xs text-rust-500">Code incorrect.</p>}
        <button type="submit" className="btn-primary mt-4 w-full">
          Déverrouiller
        </button>
      </form>
    </div>
  )
}

export function AdminShell({ onClose }: { onClose: () => void }) {
  const pin = useSettingsStore((s) => s.preferences.adminPin)
  const [unlocked, setUnlocked] = useState(!pin)
  const [section, setSection] = useState<Section>('tableau')

  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />

  const View = VIEWS[section]
  const groups = [...new Set(SECTIONS.map((s) => s.group))]

  return (
    <div className="console flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-console-line bg-white lg:flex">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-900 font-display text-base text-brass-700">
            A
          </span>
          <div>
            <div className="font-display text-sm leading-tight">Atelier Verre</div>
            <div className="text-2xs uppercase tracking-[0.14em] text-console-mute">Administration</div>
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 pb-4">
          {groups.map((group) => (
            <div key={group}>
              <div className="px-3 pb-1.5 pt-2 text-2xs font-semibold uppercase tracking-[0.14em] text-console-mute">
                {group}
              </div>
              <div className="space-y-0.5">
                {SECTIONS.filter((s) => s.group === group).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    data-active={section === s.id}
                    className="console-tab"
                    onClick={() => setSection(s.id)}
                  >
                    <span className="w-4 text-center opacity-70">{s.icon}</span>
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-console-line p-3">
          <button type="button" className="console-btn w-full" onClick={onClose}>
            ← Retour au mode vente
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-console-line bg-console-bg/95 px-5 py-3 backdrop-blur lg:hidden">
          <select
            className="console-field flex-1"
            value={section}
            onChange={(e) => setSection(e.target.value as Section)}
          >
            {SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <button type="button" className="console-btn" onClick={onClose}>
            Vente
          </button>
        </div>

        <main className={cx('mx-auto w-full max-w-[1500px] px-5 py-6 sm:px-7')}>
          <View />
        </main>
      </div>
    </div>
  )
}
