/**
 * Chargement du catalogue de démonstration embarqué.
 *
 * Le texte est stocké gzippé puis encodé en base64 : 11 Mo de catalogue réel
 * tiennent ainsi dans 700 Ko de page. La décompression se fait par le
 * navigateur, sans aucune bibliothèque.
 */

import { DEMO_CATALOG_GZIP_BASE64, DEMO_CATALOG_REFERENCES } from './catalog.generated'
import {
  DEMO_FRAMES_COUNT,
  DEMO_FRAMES_GZIP_BASE64,
  DEMO_FRAMES_NAME,
} from './frames.generated'

export { DEMO_CATALOG_REFERENCES, DEMO_FRAMES_COUNT, DEMO_FRAMES_NAME }

function gunzip(base64: string): Promise<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  if (typeof DecompressionStream === 'undefined') {
    return Promise.reject(
      new Error(
        'Ce navigateur ne sait pas décompresser le catalogue embarqué. Utilisez une version récente de Chrome, Edge, Firefox ou Safari.',
      ),
    )
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

/**
 * Catalogue montures embarqué, rendu tel quel.
 *
 * On ne décode pas ici : les monturiers n'écrivent pas tous dans le même jeu
 * de caractères, et c'est l'import qui sait le reconnaître.
 */
export function loadDemoFrames(): Promise<ArrayBuffer> {
  return gunzip(DEMO_FRAMES_GZIP_BASE64)
}

export async function loadDemoCatalog(): Promise<string> {
  const binary = atob(DEMO_CATALOG_GZIP_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)

  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'Ce navigateur ne sait pas décompresser le catalogue embarqué. Utilisez une version récente de Chrome, Edge, Firefox ou Safari.',
    )
  }

  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}
