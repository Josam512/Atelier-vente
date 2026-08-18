/**
 * Transforme la preview autonome en fragment publiable.
 *
 * L'hébergeur d'artefacts enveloppe lui-même le fichier dans un document HTML
 * complet : on ne lui donne donc que le contenu de corps — titre, fontes,
 * styles, point de montage et application inlinés — sans <html>, <head> ni
 * <body> propres.
 *
 *   npm run build:preview && node scripts/build-artifact.mjs
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../dist-preview/index.preview.html', import.meta.url))
const target = fileURLToPath(new URL('../dist-preview/artifact.html', import.meta.url))

const html = readFileSync(source, 'utf8')

const between = (open, close) => {
  const start = html.indexOf(open)
  const end = html.indexOf(close, start)
  if (start < 0 || end < 0) throw new Error(`Balise ${open} introuvable`)
  return html.slice(start + open.length, end)
}

const head = between('<head>', '</head>')
const body = between('<body>', '</body>')

/** On garde le titre, les fontes, les styles et le script ; le reste relève de l'enveloppe. */
const keep = []
for (const tag of ['<title>', '<link rel="preconnect"', '<link\n      rel="stylesheet"', '<style', '<script']) {
  let from = 0
  for (;;) {
    const start = head.indexOf(tag, from)
    if (start < 0) break
    const closeTag = tag.startsWith('<link') ? '/>' : tag === '<title>' ? '</title>' : tag === '<style' ? '</style>' : '</script>'
    const end = head.indexOf(closeTag, start)
    keep.push({ start, html: head.slice(start, end + closeTag.length) })
    from = end + closeTag.length
  }
}
keep.sort((a, b) => a.start - b.start)

const fragment = [
  ...keep.filter((k) => !k.html.startsWith('<script')).map((k) => k.html),
  body.trim(),
  ...keep.filter((k) => k.html.startsWith('<script')).map((k) => k.html),
].join('\n')

writeFileSync(target, fragment + '\n')
console.log(`${target} — ${(fragment.length / 1e6).toFixed(2)} Mo`)
