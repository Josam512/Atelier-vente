/**
 * Moteur de reconnaissance de texte, chargé à la demande.
 *
 * Le cœur de vente doit rester instantané : le moteur — près de six
 * mégaoctets — n'est téléchargé qu'au premier usage réel de l'appareil photo,
 * et jamais au démarrage.
 *
 * Tout se passe sur le poste : l'image ne quitte pas le navigateur, aucune
 * requête n'est faite vers un service tiers.
 */

import { useCallback, useRef, useState } from 'react'
import { hasEmbeddedOcr, installEmbeddedOcrAssets } from './ocrAssets'

export type OcrStatus = 'inactif' | 'chargement' | 'analyse' | 'pret' | 'indisponible'

export interface OcrState {
  status: OcrStatus
  progress: number
  error: string | null
}

/** Emplacement des ressources auto-hébergées, servies par l'application. */
const assetBase = () => {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.endsWith('/') ? base : `${base}/`}ocr`
}

type Worker = {
  recognize: (image: unknown) => Promise<{ data: { text: string; confidence: number } }>
  setParameters: (params: Record<string, unknown>) => Promise<unknown>
  terminate: () => Promise<unknown>
}

/**
 * Message compréhensible pour un opticien.
 *
 * Le moteur ne rejette pas toujours avec une Error : selon l'échec il renvoie
 * un ErrorEvent, une chaîne, ou un objet quelconque. Tester `instanceof Error`
 * laissait donc passer tel quel un « Uncaught NetworkError: Failed to execute
 * importScripts… » à l'écran, ce qui ne dit rien à personne.
 */
/**
 * Ce que l'image est censée contenir.
 *
 * Les valeurs sont celles de Tesseract : 3 découpe une page, 6 traite l'image
 * comme un bloc de texte unique, 7 comme une seule ligne.
 */
export type OcrLayout = 'page' | 'bloc' | 'ligne'

const PAGE_SEGMENTATION: Record<OcrLayout, number> = { page: 3, bloc: 6, ligne: 7 }

function humanMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : ((error as { message?: unknown })?.message ?? String(error))
  const text = String(raw)
  if (/fetch|network|load|import|404|worker/i.test(text)) {
    return "Le moteur de reconnaissance n'a pas pu démarrer sur cet appareil. Rien n'est perdu : l'ordonnance reste affichée et les valeurs se saisissent juste en dessous. Si le problème persiste, rouvrez le fichier livré tel quel, sans le déplacer ni le renommer."
  }
  return `La lecture a échoué (${text.slice(0, 120)}). Saisissez les valeurs à la main juste en dessous.`
}

export function useOcr() {
  const [state, setState] = useState<OcrState>({ status: 'inactif', progress: 0, error: null })
  const workerRef = useRef<Worker | null>(null)

  const ensureWorker = useCallback(async (): Promise<Worker> => {
    if (workerRef.current) return workerRef.current
    setState({ status: 'chargement', progress: 0, error: null })

    const { createWorker } = await import('tesseract.js')
    // Page autonome : le moteur voyage avec elle. Application servie : il est
    // chargé depuis son propre serveur.
    const paths = hasEmbeddedOcr()
      ? installEmbeddedOcrAssets()
      : (() => {
          const base = assetBase()
          return { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base }
        })()

    const worker = (await createWorker('eng', 1, {
      workerPath: paths.workerPath,
      corePath: paths.corePath,
      langPath: paths.langPath,
      // Par défaut Tesseract enveloppe le worker dans un second blob qui
      // charge le premier. Une page ouverte sans serveur a une origine opaque,
      // où un blob n'a pas le droit d'en charger un autre : on lui demande
      // donc de créer le worker directement.
      workerBlobURL: !hasEmbeddedOcr(),
      // Les données sont livrées compressées avec l'application.
      gzip: true,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') {
          setState((s) => ({ ...s, status: 'analyse', progress: Math.round(m.progress * 100) }))
        } else {
          setState((s) => ({ ...s, status: 'chargement', progress: Math.round(m.progress * 100) }))
        }
      },
    })) as unknown as Worker

    workerRef.current = worker
    return worker
  }, [])

  /**
   * Reconnaît le texte d'une image. Renvoie null si le moteur est inaccessible.
   *
   * `mise` décrit ce qu'on lui donne à lire. C'est le réglage décisif : par
   * défaut le moteur cherche une page entière, et sur une photo de branche —
   * une seule ligne gravée au milieu d'un fond — il ne rend alors rien du
   * tout, sans erreur ni message. Mesuré sur une gravure AFM : « page » rend
   * une chaîne vide, « ligne » rend « MARYLL p.53 M.100 46022 145 ».
   */
  const recognize = useCallback(
    async (
      image: Blob | string,
      mise: OcrLayout = 'page',
    ): Promise<{ text: string; confidence: number } | null> => {
      try {
        const worker = await ensureWorker()
        setState((s) => ({ ...s, status: 'analyse', progress: 0, error: null }))
        await worker.setParameters({ tessedit_pageseg_mode: PAGE_SEGMENTATION[mise] })
        const result = await worker.recognize(image)
        setState({ status: 'pret', progress: 100, error: null })
        return { text: result.data.text, confidence: result.data.confidence }
      } catch (error) {
        setState({ status: 'indisponible', progress: 0, error: humanMessage(error) })
        return null
      }
    },
    [ensureWorker],
  )

  const release = useCallback(async () => {
    await workerRef.current?.terminate()
    workerRef.current = null
    setState({ status: 'inactif', progress: 0, error: null })
  }, [])

  return { state, recognize, release }
}
