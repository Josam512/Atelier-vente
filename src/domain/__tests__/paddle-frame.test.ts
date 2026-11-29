import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseFrameCatalog } from '../edi/frames'
import { buildFrameIndex, rankFrameReadings } from '../../ui/shared/paddleFrame.js'
const catalog = parseFrameCatalog(readFileSync(resolve(__dirname, '../../../samples/AFM_STD_FR.CM.txt'), 'latin1')).frames
const index = buildFrameIndex(catalog)
describe('PaddleOCR V2, catalogue AFM complet', () => {
 it.each([
 ['MARYLL P.53 M.100 46□22 145', 'P.53', 'M.100', 46],
 ['P8 4323 M100', 'P.8', 'M.100', 43],
 ['MARYLL P 53 M 100 46-22 145', 'P.53', 'M.100', 46],
 ['P53 M1OO 46022 145', 'P.53', 'M.100', 46],
 ['PB 4323 M100', 'P.8', 'M.100', 43],
 ['DLG 42-24 C290', 'DL.9', 'C.290', 42],
 ['P5 M100 46-22', 'P.5', 'M.100', 46],
 ['3701437821981', 'P.53', 'M.100', 46],
 ] as const)('retrouve %s', (raw, model, color, a) => {
   const r = rankFrameReadings([raw], index)
   expect(r.unique).toBe(true)
   expect(r.matches[0].frame).toMatchObject({model,colorCode:color,a})
 })
 it.each(['MARYLL','46-22 145','???','M100'])('refuse une lecture insuffisante %s',raw=>expect(rankFrameReadings([raw],index).matches).toHaveLength(0))
 it.each(['P8 4323','P8 M100 55-18'])('ne valide pas une ambiguïté %s',raw=>expect(rankFrameReadings([raw],index).unique).toBe(false))
 it('compare les lectures successives',()=>expect(rankFrameReadings(['PX0','MARYLL P53 M100 46-22'],index).matches[0].frame.model).toBe('P.53'))
})
