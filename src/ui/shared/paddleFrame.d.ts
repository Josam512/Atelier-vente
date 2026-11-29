import type { FrameRecord } from '../../domain/frames'
import type { FrameMatch } from '../../domain/ocr/frame'
interface IndexedFrame { frame: FrameRecord }
export interface PaddleFrameMatch extends FrameMatch { unique: boolean }
export interface PaddleRanking { unique: boolean; matches: PaddleFrameMatch[] }
export interface PaddleScan extends PaddleRanking { readings: string[] }
export function buildFrameIndex(frames: FrameRecord[]): IndexedFrame[]
export function rankFrameReadings(readings: string[], index: IndexedFrame[]): PaddleRanking
export function warmFrameOcr(): Promise<void>
export function scanFrame(blob: Blob, index: IndexedFrame[], onProgress: (progress: number, message: string) => void, signal?: AbortSignal): Promise<PaddleScan>
