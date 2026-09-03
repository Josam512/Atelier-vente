/**
 * Lecture d'un PDF d'ordonnance.
 *
 * L'écran annonçait « une photo ou un PDF » alors que le champ n'acceptait que
 * des images : un PDF envoyé par l'ophtalmologiste était refusé sans un mot.
 *
 * Les pages sont rendues en image, puis traitées comme une photo. Le moteur de
 * rendu tourne dans un worker embarqué dans la page — pas un fichier voisin —
 * pour que tout fonctionne depuis un simple `file://`, sans serveur.
 */

import * as pdfjs from 'pdfjs-dist'
import PdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?worker&inline'

/** Échelle de rendu : en dessous, les caractères ne sont plus reconnaissables. */
const SCALE = 2.5
/** Une ordonnance tient sur une page ; on en regarde deux, jamais plus. */
const MAX_PAGES = 2

let ready = false
function prepare(): void {
  if (ready) return
  pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()
  ready = true
}

export const isPdf = (file: File): boolean =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/**
 * Les pages du PDF, rendues en images.
 * Le tableau est vide si le fichier n'est pas exploitable — à l'appelant de
 * le dire à l'opticien plutôt que de laisser une erreur technique remonter.
 */
export async function pdfPagesToImages(file: File): Promise<string[]> {
  prepare()
  const data = new Uint8Array(await file.arrayBuffer())
  const doc = await pdfjs.getDocument({ data }).promise
  const out: string[] = []
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: SCALE })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      // Fond blanc : un PDF sans fond donne du texte noir sur du transparent,
      // que le seuillage lit comme une page entièrement sombre.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: ctx, viewport }).promise
      out.push(canvas.toDataURL('image/png'))
    }
  } finally {
    await doc.destroy()
  }
  return out
}

/**
 * Texte déjà présent dans le PDF.
 *
 * Un PDF produit par un logiciel de cabinet porte son texte en clair : le lire
 * directement est plus sûr que de le photographier puis de le reconnaître.
 * Un PDF scanné n'en a pas, et retombe alors sur la reconnaissance d'image.
 */
export async function pdfEmbeddedText(file: File): Promise<string> {
  prepare()
  const data = new Uint8Array(await file.arrayBuffer())
  const doc = await pdfjs.getDocument({ data }).promise
  const parts: string[] = []
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      // Les éléments arrivent dans l'ordre du document ; on rétablit les
      // retours à la ligne, sans quoi les deux yeux se retrouvent collés.
      let line = ''
      let lastY: number | null = null
      for (const item of content.items) {
        if (!('str' in item)) continue
        const y = Math.round((item.transform?.[5] ?? 0) as number)
        if (lastY != null && Math.abs(y - lastY) > 2) {
          parts.push(line.trim())
          line = ''
        }
        line += item.str + (item.hasEOL ? '\n' : ' ')
        lastY = y
      }
      if (line.trim()) parts.push(line.trim())
    }
  } finally {
    await doc.destroy()
  }
  return parts.filter(Boolean).join('\n')
}
