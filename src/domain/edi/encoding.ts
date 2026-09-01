/**
 * Choix du jeu de caracteres d'un fichier EDI.
 *
 * La norme ALF/CV suppose de l'ISO-8859-1, et la plupart des verriers s'y
 * tiennent. Plusieurs fournisseurs de montures exportent pourtant en UTF-8 :
 * lu en latin-1, « Écaille foncé » devient « Ã‰caille foncÃ© » et le coloris
 * affiche du charabia au client.
 *
 * On tranche par la seule regle fiable : de l'UTF-8 valide est presque
 * toujours de l'UTF-8, une suite d'octets latin-1 accentues formant par
 * hasard une sequence multi-octets valide etant improbable. On tente donc un
 * decodage UTF-8 strict, et on retombe sur l'ISO-8859-1 des qu'il echoue.
 */

export type EdiEncoding = 'iso-8859-1' | 'utf-8'

/** Jeu de caracteres du fichier, sans le decoder deux fois pour rien. */
export function detectEncoding(buffer: ArrayBuffer | Uint8Array): EdiEncoding {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  // Nomenclature BOM : sans ambiguite.
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'
  // Tout ASCII : les deux jeux donnent le meme texte, autant rester sur la norme.
  let hasHighByte = false
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] > 0x7f) {
      hasHighByte = true
      break
    }
  }
  if (!hasHighByte) return 'iso-8859-1'
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return 'utf-8'
  } catch {
    return 'iso-8859-1'
  }
}

/** Texte du fichier, dans le jeu de caracteres qu'il utilise reellement. */
export function decodeEdi(buffer: ArrayBuffer | Uint8Array): {
  text: string
  encoding: EdiEncoding
} {
  const encoding = detectEncoding(buffer)
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  return { text: new TextDecoder(encoding).decode(bytes), encoding }
}
