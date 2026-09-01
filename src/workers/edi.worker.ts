/**
 * Import EDI hors du fil principal.
 *
 * Un catalogue de 31 Mo se lit en moins d'une seconde ici sans jamais figer
 * l'interface : le mode vente doit rester instantane meme pendant un import.
 */

import { parseAlfCatalog, detectEdiFormat } from '@/domain/edi/alf'
import type { AlfParseResult, ParseProgress } from '@/domain/edi/alf'
import type { EdiEncoding } from '@/domain/edi/encoding'

export type EdiWorkerRequest = {
  id: string
  buffer: ArrayBuffer
  fileName: string
  encoding: EdiEncoding
  labId?: string
  labName?: string
}

export type EdiWorkerResponse =
  | { id: string; type: 'progress'; progress: ParseProgress }
  | { id: string; type: 'done'; result: AlfParseResult }
  | { id: string; type: 'error'; message: string }

self.onmessage = (event: MessageEvent<EdiWorkerRequest>) => {
  const { id, buffer, fileName, encoding, labId, labName } = event.data
  try {
    const text = new TextDecoder(encoding).decode(buffer)
    const format = detectEdiFormat(text)
    if (format !== 'alf') {
      throw new Error(
        "Ce fichier n'est pas un catalogue ALF/CV. Utilisez l'import CSV pour les autres formats.",
      )
    }
    const result = parseAlfCatalog(text, {
      fileName,
      fileSize: buffer.byteLength,
      labId,
      labName,
      onProgress: (progress) => {
        const message: EdiWorkerResponse = { id, type: 'progress', progress }
        self.postMessage(message)
      },
    })
    const message: EdiWorkerResponse = { id, type: 'done', result }
    self.postMessage(message)
  } catch (error) {
    const message: EdiWorkerResponse = {
      id,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    }
    self.postMessage(message)
  }
}
