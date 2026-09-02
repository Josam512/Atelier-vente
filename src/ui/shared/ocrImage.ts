/**
 * Préparation d'une photo avant reconnaissance de texte.
 *
 * Le moteur attend une page scannée : fond blanc, encre noire, texte droit et
 * grand. Une photo de comptoir n'est rien de tout cela — elle est prise de
 * biais, sous un néon qui laisse un reflet en haut de la feuille, et le texte
 * n'y occupe qu'un tiers de l'image. Envoyée telle quelle, elle ne rend
 * souvent rien du tout.
 *
 * Trois corrections, dans cet ordre :
 *  1. agrandir, parce qu'un caractère de moins de vingt pixels de haut n'est
 *     pas reconnaissable ;
 *  2. passer en niveaux de gris pondérés, la couleur n'apportant rien ;
 *  3. seuiller localement — la moyenne d'un voisinage plutôt qu'un seuil
 *     global — pour que le reflet du néon n'emporte pas la moitié de la page.
 */

/** Hauteur visée : en dessous, les caractères deviennent illisibles. */
const MIN_SIDE = 1400
/** Plafond : au-delà, la reconnaissance coûte plus qu'elle ne rapporte. */
const MAX_SIDE = 2800
/** Fenêtre du seuillage, en fraction de la largeur. */
const WINDOW_RATIO = 1 / 14
/** Marge sous la moyenne locale, en niveaux de gris. */
const BIAS = 12

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image illisible'))
    img.src = source
  })
}

/** Facteur d'échelle : on agrandit les petites photos, on borne les grandes. */
function scaleFor(width: number, height: number): number {
  const min = Math.min(width, height)
  const max = Math.max(width, height)
  let scale = 1
  if (min < MIN_SIDE) scale = MIN_SIDE / min
  if (max * scale > MAX_SIDE) scale = MAX_SIDE / max
  return scale
}

/**
 * Seuillage adaptatif par image intégrale.
 *
 * Un seuil global échoue dès que l'éclairage est inégal : le côté éclairé
 * devient tout blanc, le côté à l'ombre tout noir. Comparer chaque pixel à la
 * moyenne de son voisinage garde le texte des deux côtés.
 */
function adaptiveThreshold(gray: Uint8ClampedArray, width: number, height: number): void {
  const integral = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y += 1) {
    let row = 0
    for (let x = 0; x < width; x += 1) {
      row += gray[y * width + x]
      integral[(y + 1) * (width + 1) + (x + 1)] = integral[y * (width + 1) + (x + 1)] + row
    }
  }

  const radius = Math.max(8, Math.round((width * WINDOW_RATIO) / 2))
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius)
    const y1 = Math.min(height - 1, y + radius)
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius)
      const x1 = Math.min(width - 1, x + radius)
      const count = (y1 - y0 + 1) * (x1 - x0 + 1)
      const sum =
        integral[(y1 + 1) * (width + 1) + (x1 + 1)] -
        integral[y0 * (width + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0]
      const mean = sum / count
      const i = y * width + x
      gray[i] = gray[i] < mean - BIAS ? 0 : 255
    }
  }
}

/**
 * Les images à soumettre au moteur, de la plus prometteuse à la plus brute.
 *
 * On ne parie pas sur une seule préparation : le seuillage sauve les photos
 * mal éclairées mais abîme les scans déjà nets. L'appelant essaie donc la
 * première, puis la suivante si la lecture ne donne rien d'exploitable.
 */
export async function ocrVariants(source: string): Promise<string[]> {
  try {
    const img = await loadImage(source)
    const scale = scaleFor(img.naturalWidth, img.naturalHeight)
    const width = Math.round(img.naturalWidth * scale)
    const height = Math.round(img.naturalHeight * scale)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return [source]
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, width, height)

    const image = ctx.getImageData(0, 0, width, height)
    const pixels = image.data
    const gray = new Uint8ClampedArray(width * height)
    for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
      // Pondération perceptuelle : l'encre bleue d'un tampon ne doit pas
      // peser autant qu'un caractère noir.
      gray[p] = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]
    }

    // Variante 1 : agrandie et en niveaux de gris, sans seuillage.
    for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = gray[p]
      pixels[i + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    const grayscale = canvas.toDataURL('image/png')

    // Variante 2 : seuillée, pour les photos à éclairage inégal.
    adaptiveThreshold(gray, width, height)
    for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
      pixels[i] = pixels[i + 1] = pixels[i + 2] = gray[p]
    }
    ctx.putImageData(image, 0, 0)
    const binarized = canvas.toDataURL('image/png')

    return [binarized, grayscale, source]
  } catch {
    // Une préparation qui échoue ne doit pas empêcher d'essayer l'original.
    return [source]
  }
}
