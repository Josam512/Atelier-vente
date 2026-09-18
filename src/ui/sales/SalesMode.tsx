/**
 * Coquille du mode vente.
 *
 * Regle non negociable : quand l'ecran est tourne vers le client, aucun
 * element d'administration n'est visible. Pas de « Prix & marges », pas de
 * « Réglages IA », pas de menu lateral de back-office.
 */

import { setStageOrder, stagesFor, useSaleStore, type SaleStage } from '@/state/saleStore'
import { useSettingsStore } from '@/state/settingsStore'
import { formatMoney } from '@/domain/pricing'
import { StageAccueil } from './StageAccueil'
import { StageCorrection } from './StageCorrection'
import { StageMesures } from './StageMesures'
import { StageMonture } from './StageMonture'
import { StageVerres } from './StageVerres'
import { StageOptions } from './StageOptions'
import { StageDeuxiemePaire } from './StageDeuxiemePaire'
import { StageRecapitulatif } from './StageRecapitulatif'
import { useSaleQuote } from './useSaleQuote'
import { useEffect, useMemo } from 'react'
import { cx } from '../shared/primitives'

const VIEWS: Record<SaleStage, () => JSX.Element> = {
  accueil: StageAccueil,
  correction: StageCorrection,
  mesures: StageMesures,
  monture: StageMonture,
  verres: StageVerres,
  options: StageOptions,
  deuxieme_paire: StageDeuxiemePaire,
  recapitulatif: StageRecapitulatif,
}

export function SalesMode({ onOpenAdmin }: { onOpenAdmin: () => void }) {
  const stage = useSaleStore((s) => s.stage)
  const setStage = useSaleStore((s) => s.setStage)
  const clientView = useSaleStore((s) => s.clientView)
  const setClientView = useSaleStore((s) => s.setClientView)
  const reset = useSaleStore((s) => s.reset)
  const equipments = useSaleStore((s) => s.equipments)
  const activeEquipment = useSaleStore((s) => s.activeEquipment)
  const setActiveEquipment = useSaleStore((s) => s.setActiveEquipment)
  const client = useSaleStore((s) => s.client)
  const stores = useSettingsStore((s) => s.stores)
  const activeStoreId = useSettingsStore((s) => s.activeStoreId)
  const stageOrder = useSettingsStore((s) => s.preferences.stageOrder)

  // L'ordre choisi dans l'administration pilote la navigation.
  const stages = useMemo(() => stagesFor(stageOrder as SaleStage[]), [stageOrder])
  useEffect(() => {
    setStageOrder(stages.map((s) => s.id))
  }, [stages])

  // Changer d'etape remet la page en haut : le navigateur, lui, garde la
  // position de defilement de l'etape precedente.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [stage])

  const { priced } = useSaleQuote()
  const View = VIEWS[stage]
  const currentIndex = stages.findIndex((s) => s.id === stage)
  const store = stores.find((s) => s.id === activeStoreId)
  const clientName = [client.firstName, client.lastName].filter(Boolean).join(' ')

  return (
    <div className="flex min-h-screen flex-col bg-ink-950 grain">
      <header
        className={cx(
          'sticky top-0 z-30 border-b border-line-soft bg-ink-950 transition-all',
          clientView && 'border-transparent',
        )}
      >
        <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
          <button
            type="button"
            onClick={() => setStage('accueil')}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brass-500 font-display text-base text-ink-950">
              A
            </span>
            <span className="hidden sm:block">
              <span className="block font-display text-sm leading-tight text-graphite">Atelier Verre</span>
              <span className="block text-2xs text-ink-400">{store?.name ?? 'Magasin'}</span>
            </span>
          </button>

          {!clientView && (
            <nav className="ml-2 hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto xl:flex">
              {stages.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStage(s.id)}
                  className={cx(
                    'whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors',
                    stage === s.id
                      ? 'bg-ink-800 text-graphite'
                      : i < currentIndex
                        ? 'text-ink-300 hover:text-graphite'
                        : 'text-ink-500 hover:text-ink-200',
                  )}
                >
                  <span className="num mr-1.5 text-ink-500">{i + 1}</span>
                  {s.label}
                  {s.optional && <span className="ml-1 text-ink-600">·</span>}
                </button>
              ))}
            </nav>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {clientName && !clientView && (
              <span className="hidden max-w-[160px] truncate text-xs text-ink-300 xl:block">{clientName}</span>
            )}
            {priced.totals.netTtc > 0 && (
              <span className="num rounded-full border border-brass-500/30 bg-brass-500/10 px-3 py-1 text-sm text-brass-700">
                {formatMoney(priced.totals.netTtc)}
              </span>
            )}
            <button
              type="button"
              className="btn-quiet text-xs"
              onClick={() => setClientView(!clientView)}
              title="Masquer toute information interne"
            >
              {clientView ? 'Vue vendeur' : 'Vue client'}
            </button>
            {!clientView && (
              <>
                <button type="button" className="btn-quiet text-xs" onClick={reset}>
                  Nouveau
                </button>
                <button type="button" className="btn-ghost text-xs" onClick={onOpenAdmin}>
                  Administration
                </button>
              </>
            )}
          </div>
        </div>

        {!clientView && (
          <div className="flex items-center gap-2 px-4 pb-2 text-xs text-ink-400 xl:hidden">
            <span className="num shrink-0 text-ink-500">
              {currentIndex + 1}/{stages.length}
            </span>
            <span className="truncate text-graphite">{stages[currentIndex]?.label}</span>
            {clientName && <span className="ml-auto shrink-0 truncate text-ink-500">{clientName}</span>}
          </div>
        )}

        {!clientView && (
          <div className="h-px w-full bg-ink-700">
            <div
              className="h-px bg-brass-500 transition-[width] duration-500 ease-swift"
              style={{ width: `${((currentIndex + 1) / stages.length) * 100}%` }}
            />
          </div>
        )}
      </header>

      {!clientView && equipments.length > 1 && (
        <div className="border-b border-line-soft bg-ink-900">
          <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-6 py-2">
            <span className="eyebrow">Équipement en cours</span>
            {equipments.map((e) => (
              <button
                key={e.rank}
                type="button"
                onClick={() => setActiveEquipment(e.rank)}
                className={cx(
                  'rounded-full px-3 py-1 text-xs transition-colors',
                  activeEquipment === e.rank
                    ? 'bg-brass-500/15 text-brass-700'
                    : 'text-ink-400 hover:text-graphite',
                )}
              >
                {e.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Le pied de page est collant : sans cette réserve, il recouvre le
          dernier bouton de l'étape sur un écran de téléphone. */}
      <main key={stage} className={cx('flex-1 animate-fade-in', !clientView && 'pb-20 sm:pb-16')}>
        <View />
      </main>

      {!clientView && (
        <footer
          className="sticky bottom-0 z-20 border-t border-line-soft bg-ink-950 px-4 py-3 backdrop-blur sm:px-6"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3">
            <button
              type="button"
              className="btn-quiet text-xs"
              disabled={currentIndex === 0}
              onClick={() => useSaleStore.getState().previous()}
            >
              ← Précédent
            </button>
            <span className="hidden text-2xs text-ink-500 sm:block">
              Toutes les étapes marquées d’un point sont facultatives.
            </span>
            <button
              type="button"
              className="btn-quiet text-xs"
              disabled={currentIndex === stages.length - 1}
              onClick={() => useSaleStore.getState().next()}
            >
              Suivant →
            </button>
          </div>
        </footer>
      )}
    </div>
  )
}
