/**
 * Prise de vue.
 *
 * Pensée pour le téléphone tenu d'une main : la caméra arrière par défaut, le
 * déclencheur en bas de l'écran, sous le pouce, et l'import de fichier
 * toujours accessible pour les postes sans caméra.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { cx } from './primitives'

export interface CameraCaptureProps {
  open: boolean
  title: string
  hint?: string
  /** Cadre d'aide superposé à l'image, adapté à ce qu'on photographie. */
  guide?: 'ordonnance' | 'branche'
  onCapture: (image: Blob) => void
  onClose: () => void
}

export function CameraCapture({ open, title, hint, guide, onCapture, onClose }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setReady(false)
  }, [])

  useEffect(() => {
    if (!open) {
      stop()
      return
    }
    let cancelled = false
    setError(null)
    ;(async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Cet appareil n'expose pas de caméra au navigateur.")
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: guide === 'branche' ? 3840 : 1920 } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (guide === 'branche') {
          const track = stream.getVideoTracks()[0]
          const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[] }) | undefined
          if (caps?.focusMode?.includes('continuous')) {
            await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined)
          }
        }
        if (cancelled) return
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => undefined)
        }
        setReady(true)
      } catch {
        setError(
          "Caméra inaccessible : autorisation refusée, ou page non servie en HTTPS. Vous pouvez importer une photo.",
        )
      }
    })()
    return () => {
      cancelled = true
      stop()
    }
  }, [open, stop, guide])

  const shoot = async () => {
    if (guide === 'branche') {
      const track = streamRef.current?.getVideoTracks()[0]
      const Capture = (window as unknown as { ImageCapture?: new (track: MediaStreamTrack) => { takePhoto(): Promise<Blob> } }).ImageCapture
      if (Capture && track) {
        try { const blob = await new Capture(track).takePhoto(); onCapture(blob); onClose(); return } catch { /* fallback vidéo */ }
      }
    }
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    canvas.toBlob(
      (blob) => {
        if (blob) {
          onCapture(blob)
          onClose()
        }
      },
      'image/jpeg',
      guide === 'branche' ? 0.98 : 0.92,
    )
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-950">
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-lg text-graphite">{title}</h2>
          {hint && <p className="truncate text-xs text-ink-300">{hint}</p>}
        </div>
        <button type="button" className="btn-quiet shrink-0 text-sm" onClick={onClose}>
          Fermer
        </button>
      </header>

      <div className="relative flex-1 overflow-hidden bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className={cx('h-full w-full object-cover', !ready && 'opacity-0')}
        />
        {ready && guide && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div
              className={cx(
                'rounded-lg border-2 border-brass-400/70',
                guide === 'branche' ? 'h-24 w-full max-w-md' : 'h-2/3 w-full max-w-lg',
              )}
            />
          </div>
        )}
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center px-8 text-center">
            <p className="max-w-sm text-sm leading-relaxed text-ink-300">
              {error ?? 'Ouverture de la caméra…'}
            </p>
          </div>
        )}
      </div>

      {/* Commandes en bas : c'est là que tombe le pouce sur un téléphone. */}
      <div
        className="flex items-center justify-between gap-4 px-6 py-5"
        style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
      >
        <button type="button" className="btn-ghost text-sm" onClick={() => fileRef.current?.click()}>
          Importer
        </button>
        <button
          type="button"
          aria-label="Prendre la photo"
          disabled={!ready}
          onClick={shoot}
          className="h-16 w-16 shrink-0 rounded-full border-4 border-graphite bg-brass-500 transition-transform active:scale-95 disabled:opacity-30"
        />
        <span className="w-[76px]" />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              onCapture(file)
              onClose()
            }
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
