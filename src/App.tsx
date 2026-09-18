/**
 * Deux modes, une seule application.
 *
 * Le mode vente est ce que le client voit. L'administration est un espace
 * separe, atteint volontairement, jamais visible pendant une presentation.
 */

import { useEffect, useState } from 'react'
import { initDatabase } from '@/db/database'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { useCommerceStore } from '@/state/commerceStore'
import { SalesMode } from '@/ui/sales/SalesMode'
import { AdminShell } from '@/ui/admin/AdminShell'

export default function App() {
  const loadCatalog = useCatalogStore((s) => s.load)
  const loadSettings = useSettingsStore((s) => s.load)
  const loadCommerce = useCommerceStore((s) => s.load)
  const catalogReady = useCatalogStore((s) => s.ready)
  const settingsReady = useSettingsStore((s) => s.ready)
  const commerceReady = useCommerceStore((s) => s.ready)

  const [mode, setMode] = useState<'vente' | 'admin'>('vente')
  const [error, setError] = useState<string | null>(null)
  const [ephemeral, setEphemeral] = useState(false)

  useEffect(() => {
    initDatabase()
      .then(async ({ persistent }) => {
        setEphemeral(!persistent)
        await Promise.all([loadSettings(), loadCatalog(), loadCommerce()])
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [loadCatalog, loadCommerce, loadSettings])

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 px-6 text-center">
        <div className="max-w-md">
          <h1 className="display-2 text-graphite">Base locale inaccessible</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-300">{error}</p>
          <p className="mt-3 text-xs text-ink-400">
            L’application stocke les catalogues dans la base du navigateur. Vérifiez que le mode de
            navigation privée n’est pas actif.
          </p>
        </div>
      </div>
    )
  }

  if (!catalogReady || !settingsReady || !commerceReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 animate-pulse items-center justify-center rounded-xl bg-brass-500 font-display text-xl text-ink-950">
            A
          </span>
          <p className="mt-4 text-sm text-ink-400">Chargement du catalogue…</p>
        </div>
      </div>
    )
  }

  return (
    <>
      {ephemeral && (
        <div className="bg-brass-500/12 px-4 py-1.5 text-center text-2xs text-brass-700">
          Stockage local indisponible dans ce contexte : tout fonctionne, mais rien ne sera conservé
          après la fermeture de l’onglet.
        </div>
      )}
      {mode === 'admin' ? (
        <AdminShell onClose={() => setMode('vente')} />
      ) : (
        <SalesMode onOpenAdmin={() => setMode('admin')} />
      )}
    </>
  )
}
