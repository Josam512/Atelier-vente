/**
 * Variante sans moteur embarqué.
 *
 * La page reste légère ; la reconnaissance se charge alors depuis le serveur
 * de l'application, et l'écran l'explique quand il n'y en a pas.
 */

export interface EmbeddedOcrAsset {
  name: string
  gzipped: boolean
  data: string
}

export const EMBEDDED_OCR_ASSETS: EmbeddedOcrAsset[] = []
