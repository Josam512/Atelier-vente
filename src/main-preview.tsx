/**
 * Point d'entrée de la preview autonome.
 *
 * Identique à l'application réelle, à deux détails près : un catalogue de
 * démonstration est chargé au premier démarrage pour qu'il y ait tout de suite
 * quelque chose à voir, et l'ensemble est empaqueté dans un fichier HTML
 * unique, ouvrable sans serveur.
 */

import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initDatabase } from './db/database'
import { useCatalogStore } from './state/catalogStore'
import { parseAlfCatalog } from './domain/edi/alf'
import {
  DEMO_CATALOG_REFERENCES,
  DEMO_FRAMES_COUNT,
  DEMO_FRAMES_NAME,
  loadDemoCatalog,
  loadDemoFrames,
} from './demo/load'
import { decodeEdi } from './domain/edi/encoding'
import { parseFrameCatalog } from './domain/edi/frames'
import { useCommerceStore } from './state/commerceStore'
import './styles/index.css'

function Preview() {
  const [status, setStatus] = useState<'chargement' | 'pret' | 'erreur'>('chargement')
  const [message, setMessage] = useState('Préparation du catalogue de démonstration…')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        // La preview ne persiste rien : le catalogue de démonstration est
        // rechargé à chaque ouverture, et écrire 4 400 références dans
        // IndexedDB à chaque fois ne ferait que ralentir le démarrage.
        await initDatabase({ forceMemory: true })
        const store = useCatalogStore.getState()
        await store.load()
        if (cancelled) return

        if (useCatalogStore.getState().products.length === 0) {
          setMessage(`Chargement de ${DEMO_CATALOG_REFERENCES.toLocaleString('fr-FR')} références…`)
          const text = await loadDemoCatalog()
          if (cancelled) return
          const parsed = parseAlfCatalog(text, {
            fileName: 'Catalogue de démonstration',
            fileSize: text.length,
          })
          if (cancelled) return
          await useCatalogStore.getState().applyParseResult(parsed)
        }

        // Le catalogue montures voyage lui aussi avec la page : sans lui, la
        // recherche par modèle et la lecture de gravure n'ont rien à trouver.
        const commerce = useCommerceStore.getState()
        await commerce.load()
        if (cancelled) return
        if (useCommerceStore.getState().frames.length === 0) {
          setMessage(`Chargement de ${DEMO_FRAMES_COUNT.toLocaleString('fr-FR')} montures…`)
          const buffer = await loadDemoFrames()
          if (cancelled) return
          const { text: framesText } = decodeEdi(buffer)
          const catalogue = parseFrameCatalog(framesText, { fileName: DEMO_FRAMES_NAME })
          if (cancelled) return
          await useCommerceStore.getState().saveFrames(catalogue.frames)
        }
        if (!cancelled) setStatus('pret')
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : String(error))
          setStatus('erreur')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (status === 'chargement') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 px-6">
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 animate-pulse items-center justify-center rounded-xl bg-brass-600 font-display text-xl text-ink-950">
            A
          </span>
          <p className="mt-4 text-sm text-ink-300">{message}</p>
          <p className="mt-1 text-xs text-ink-500">Extrait réel du catalogue Shamir France</p>
        </div>
      </div>
    )
  }

  if (status === 'erreur') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 px-6 text-center">
        <div className="max-w-md">
          <h1 className="display-2 text-graphite">Catalogue non chargé</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-300">{message}</p>
          <p className="mt-3 text-xs text-ink-400">
            L’application reste utilisable : importez un catalogue depuis l’administration.
          </p>
          <button type="button" className="btn-ghost mt-5" onClick={() => setStatus('pret')}>
            Continuer sans catalogue
          </button>
        </div>
      </div>
    )
  }

  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Preview />
  </StrictMode>,
)
