import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { decodeEdi, detectEncoding } from '../edi/encoding'

const sample = (name: string) => readFileSync(resolve(__dirname, '../../../samples/', name))

describe('jeu de caracteres des fichiers EDI', () => {
  it('lit en UTF-8 un catalogue exporte en UTF-8', () => {
    const buffer = sample('ANDYBROOK_CM_EXTRAIT.CM.txt')
    expect(detectEncoding(buffer)).toBe('utf-8')
    const { text } = decodeEdi(buffer)
    expect(text).toContain('Écaille')
    expect(text).not.toContain('Ã')
  })

  it('lit en ISO-8859-1 un catalogue latin-1', () => {
    const latin1 = new Uint8Array([0x4e, 0x6f, 0x69, 0x72, 0x20, 0x66, 0x6f, 0x6e, 0x63, 0xe9])
    expect(detectEncoding(latin1)).toBe('iso-8859-1')
    expect(decodeEdi(latin1).text).toBe('Noir foncé')
  })

  it('reste sur la norme quand le fichier est purement ASCII', () => {
    const ascii = new TextEncoder().encode('30;01;123;ADAM;47;23;')
    expect(detectEncoding(ascii)).toBe('iso-8859-1')
  })

  it('reconnait une nomenclature UTF-8', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x41])
    expect(detectEncoding(bom)).toBe('utf-8')
  })
})
