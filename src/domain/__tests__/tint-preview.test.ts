/**
 * Essayage des teintes en direct : ce qu'on déduit du libellé d'une teinte.
 *
 * Le catalogue ne donne aucune couleur. Tout repose donc sur le libellé, et
 * la règle la plus importante est négative : une teinte dont le nom ne dit pas
 * la couleur n'est pas simulée.
 */

import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseAlfCatalog, type AlfParseResult } from '../edi/alf'
import { buildTryOnUrl, tintPreviewOf, TRY_ON_URL } from '../tintPreview'
import type { Supplement } from '../types'

const SAMPLE = resolve(__dirname, '../../../samples/SHAMIR_ALF_EXTRAIT.CV.txt')
let cat: AlfParseResult

beforeAll(() => {
  cat = parseAlfCatalog(readFileSync(SAMPLE, 'latin1'), { fileName: 'shamir.CV' })
})

const teinte = (label: string, extra: Partial<Supplement> = {}) =>
  ({ code: 'X', label, kind: 'teinte', gradient: false, ...extra }) as Supplement

/** Relit la liste portée par l'adresse, comme le fait la page d'essayage. */
function decode(url: string) {
  const c = new URLSearchParams(url.slice(url.indexOf('#') + 1)).get('c') as string
  const bin = atob(c.replace(/-/g, '+').replace(/_/g, '/'))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))))
}

describe('couleur et intensité déduites du libellé', () => {
  it('lit la couleur et la catégorie de « Brun 3 (C) »', () => {
    const p = tintPreviewOf(teinte('Brun 3 (C)', { solarCategory: 3 }))
    expect(p).toMatchObject({ name: 'Brun 3 (C)', category: 3, gradient: false })
    expect(p?.hex).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it('distingue le gris fumé du gris', () => {
    const gris = tintPreviewOf(teinte('Gris 2 (B)'))
    const smoke = tintPreviewOf(teinte('Gris Smoke 2 (B)'))
    expect(gris?.hex).not.toBe(smoke?.hex)
  })

  it('reconnaît un dégradé à son libellé, avec ou sans accents', () => {
    expect(tintPreviewOf(teinte('DEGRADE Gris 3 (C)'))?.gradient).toBe(true)
    expect(tintPreviewOf(teinte('Dégradé court brun 2 (B)'))?.gradient).toBe(true)
    expect(tintPreviewOf(teinte('Gris 3 (C)'))?.gradient).toBe(false)
  })

  it('fait passer la lettre de catégorie avant le champ du fichier', () => {
    // Sur le catalogue Shamir, cette teinte porte 0 dans son champ : c'est une catégorie 4.
    expect(tintPreviewOf(teinte('DEGRADE Vert 4 (D)', { solarCategory: 0 }))?.category).toBe(4)
  })

  it('convertit un pourcentage d’absorption en catégorie', () => {
    expect(tintPreviewOf(teinte('Jaune 20%'))?.category).toBe(0)
    expect(tintPreviewOf(teinte('Jaune 30%'))?.category).toBe(1)
    expect(tintPreviewOf(teinte('Brun 85 %'))?.category).toBe(3)
  })

  it('retombe sur la catégorie du fichier quand le libellé ne dit rien', () => {
    expect(tintPreviewOf(teinte('Brun', { solarCategory: 2 }))?.category).toBe(2)
  })

  it('ne simule pas une teinte dont le nom ne dit pas la couleur', () => {
    expect(tintPreviewOf(teinte('India 1 - 25% (AB)'))).toBeNull()
    expect(tintPreviewOf(teinte('PHOTOCHROMIQUE'))).toBeNull()
    expect(tintPreviewOf(teinte('COLOR'))).toBeNull()
  })

  it('ignore ce qui n’est pas une teinte', () => {
    expect(tintPreviewOf({ ...teinte('Miroir Power Blue'), kind: 'traitement' })).toBeNull()
  })
})

describe('sur le catalogue Shamir livré', () => {
  it('simule toutes les teintes nommées par leur couleur, et aucune autre', () => {
    const teintes = cat.supplements.filter((s) => s.kind === 'teinte')
    const simulees = teintes.filter((s) => tintPreviewOf(s))
    const ecartees = teintes.filter((s) => !tintPreviewOf(s)).map((s) => s.label)
    expect(teintes.length).toBeGreaterThan(50)
    expect(simulees.length).toBeGreaterThan(40)
    // Les écartées sont les noms de fantaisie et les libellés génériques, rien d'autre.
    for (const label of ecartees) {
      expect(label).toMatch(/India|Orient|Caraibes|Madagascar|Sahara|COLOR|PHOTOCHROMIQUE/i)
    }
  })

  it('donne à chaque teinte la catégorie que dit sa lettre', () => {
    const lettres: Record<string, number> = { A: 0, AB: 1, B: 2, C: 3, D: 4 }
    for (const s of cat.supplements.filter((x) => x.kind === 'teinte')) {
      const p = tintPreviewOf(s)
      const m = s.label.match(/\((AB|A|B|C|D)\)/)
      if (p && m) expect(p.category, s.label).toBe(lettres[m[1]])
    }
  })
})

describe('adresse de l’essayage', () => {
  const tints = [
    tintPreviewOf(teinte('Brun 3 (C)', { code: '031' }))!,
    tintPreviewOf(teinte('DEGRADE Gris 2 (B)', { code: '064' }))!,
  ]

  it('porte la liste dans le fragment, relisible telle quelle', () => {
    const url = buildTryOnUrl(tints, { selectedCode: '064', label: 'Shamir · Autograph III 1.6' })
    expect(url.startsWith(TRY_ON_URL + '#c=')).toBe(true)
    expect(decode(url)).toEqual({
      l: 'Shamir · Autograph III 1.6',
      s: '064',
      t: [
        { i: '031', n: 'Brun 3 (C)', h: tints[0].hex, k: 3 },
        { i: '064', n: 'DEGRADE Gris 2 (B)', h: tints[1].hex, k: 2, g: 1 },
      ],
    })
  })

  it('garde les accents des libellés', () => {
    const url = buildTryOnUrl([tintPreviewOf(teinte('Dégradé brun 2 (B)'))!], { label: 'Été' })
    expect(decode(url).t[0].n).toBe('Dégradé brun 2 (B)')
    expect(decode(url).l).toBe('Été')
  })

  it('n’envoie rien au serveur : tout est après le #', () => {
    const url = buildTryOnUrl(tints)
    expect(new URL(url).search).toBe('')
  })
})
