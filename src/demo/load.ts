/**
 * Chargement du catalogue de démonstration embarqué.
 *
 * Le texte est stocké gzippé puis encodé en base64 : 11 Mo de catalogue réel
 * tiennent ainsi dans 700 Ko de page. La décompression se fait par le
 * navigateur, sans aucune bibliothèque.
 */

import { DEMO_CATALOG_GZIP_BASE64, DEMO_CATALOG_REFERENCES } from './catalog.generated'

export { DEMO_CATALOG_REFERENCES }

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
