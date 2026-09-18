/**
 * Correction.
 *
 * Vraies listes deroulantes OD/OG, transposition cylindrique reglable, import
 * ou photo d'ordonnance avec confirmation obligatoire des valeurs lues.
 * L'etape entiere peut etre sautee.
 */

import { useRef, useState } from 'react'
import {
  ADDITION_VALUES,
  AXIS_VALUES,
  CYLINDER_NEG_VALUES,
  CYLINDER_POS_VALUES,
  CYLINDER_ANY_VALUES,
  PRISM_VALUES,
  SPHERE_VALUES,
  displayPrescription,
  fmtDiopter,
  fmtEye,
  isRxFilled,
  type CylinderMode,
  type PrismBase,
} from '@/domain/prescription'
import { useSaleStore } from '@/state/saleStore'
import type { Prescription } from '@/domain/prescription'
import { useSettingsStore } from '@/state/settingsStore'
import { readPrescription, mergeReading, type PrescriptionReading } from '@/domain/ocr/prescription'
import { CameraCapture } from '../shared/CameraCapture'
import { useOcr } from '../shared/useOcr'
import { ocrVariants } from '../shared/ocrImage'
import { isPdf, pdfEmbeddedText, pdfPagesToImages } from '../shared/pdf'
import { NumberSelect, Notice, ProgressBar, cx } from '../shared/primitives'
import { fmtDiopter as fmt } from '@/domain/prescription'

const CYLINDER_MODES: Array<{ id: CylinderMode; label: string; hint: string }> = [
  { id: 'positif', label: 'Cylindre positif', hint: 'Transposition automatique' },
  { id: 'negatif', label: 'Cylindre négatif', hint: 'Transposition automatique' },
  { id: 'tel_que_prescrit', label: 'Tel que prescrit', hint: 'Aucune conversion' },
]

const PRISM_BASES: Array<{ id: PrismBase; label: string }> = [
  { id: '', label: '—' },
  { id: 'nasal', label: 'Nasale' },
  { id: 'temporal', label: 'Temporale' },
  { id: 'sup', label: 'Supérieure' },
  { id: 'inf', label: 'Inférieure' },
]

function EyeRow({ eye }: { eye: 'od' | 'og' }) {
  const value = useSaleStore((s) => s.prescription[eye])
  const setEye = useSaleStore((s) => s.setEye)
  const mode = useSettingsStore((s) => s.preferences.cylinderMode)
  const cylinderValues =
    mode === 'negatif'
      ? CYLINDER_NEG_VALUES
      : mode === 'positif'
        ? CYLINDER_POS_VALUES
        : CYLINDER_ANY_VALUES

  return (
    <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-6 sm:gap-3">
      <div className="col-span-2 sm:col-span-1">
        <span className="eyebrow">{eye === 'od' ? 'Œil droit' : 'Œil gauche'}</span>
        <div className="mt-1 font-display text-2xl text-graphite">{eye.toUpperCase()}</div>
      </div>
      <div>
        <label className="field-label">Sphère</label>
        <NumberSelect
          value={value.sphere}
          options={SPHERE_VALUES}
          format={fmtDiopter}
          onChange={(sphere) => setEye(eye, { sphere })}
        />
      </div>
      <div>
        <label className="field-label">Cylindre</label>
        <NumberSelect
          value={value.cylinder}
          options={cylinderValues}
          format={fmtDiopter}
          onChange={(cylinder) => setEye(eye, { cylinder })}
        />
      </div>
      <div>
        <label className="field-label">Axe</label>
        <NumberSelect
          value={value.axis}
          options={AXIS_VALUES}
          format={(v) => `${v}°`}
          onChange={(axis) => setEye(eye, { axis })}
        />
      </div>
      <div>
        <label className="field-label">Addition</label>
        <NumberSelect
          value={value.addition}
          options={ADDITION_VALUES}
          format={fmtDiopter}
          onChange={(addition) => setEye(eye, { addition })}
        />
      </div>
      <div className="col-span-2 sm:col-span-1">
        <label className="field-label">Prisme</label>
        <div className="flex gap-1.5">
          <NumberSelect
            value={value.prism}
            options={PRISM_VALUES}
            onChange={(prism) => setEye(eye, { prism })}
          />
          <select
            className="field w-24"
            value={value.prismBase}
            onChange={(e) => setEye(eye, { prismBase: e.target.value as PrismBase })}
          >
            {PRISM_BASES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  )
}

export function StageCorrection() {
  const prescription = useSaleStore((s) => s.prescription)
  const original = useSaleStore((s) => s.originalPrescription)
  const copyEye = useSaleStore((s) => s.copyEye)
  const applyCylinderMode = useSaleStore((s) => s.applyCylinderMode)
  const [undo, setUndo] = useState<Prescription | null>(null)
  const next = useSaleStore((s) => s.next)
  const image = useSaleStore((s) => s.prescriptionImage)
  const setImage = useSaleStore((s) => s.setPrescriptionImage)

  const mode = useSettingsStore((s) => s.preferences.cylinderMode)
  const discardImage = useSettingsStore((s) => s.preferences.discardPrescriptionImage)
  const setPreferences = useSettingsStore((s) => s.setPreferences)

  const fileRef = useRef<HTMLInputElement>(null)
  const [camera, setCamera] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState<PrescriptionReading | null>(null)
  const { state: ocr, recognize } = useOcr()
  const setPrescription = useSaleStore((s) => s.setPrescription)

  const changeMode = async (next: CylinderMode) => {
    await setPreferences({ cylinderMode: next })
    applyCylinderMode(next)
  }

  /**
   * Ordonnance reçue — photo, capture d'écran ou PDF.
   *
   * Trois sources de texte, de la plus fiable à la moins sûre : le texte que
   * le PDF porte déjà, puis les pages rendues en image, puis la photo. On
   * s'arrête dès qu'une correction est lue.
   */
  const onImage = async (file: Blob) => {
    setReading(null)
    setBusy(true)
    try {
      const asFile = file instanceof File ? file : null
      let lu: PrescriptionReading | undefined
      const retenir = (candidate: PrescriptionReading): boolean => {
        if (!lu || candidate.od || candidate.og) lu = candidate
        return Boolean(candidate.od || candidate.og)
      }

      if (asFile && isPdf(asFile)) {
        // Un PDF de cabinet porte son texte en clair : le lire vaut mieux que
        // le photographier pour le reconnaître ensuite.
        try {
          const texte = await pdfEmbeddedText(asFile)
          if (texte.trim()) {
            const direct = readPrescription(texte)
            if (retenir(direct)) {
              setImage(null)
              setReading(direct)
              reporter(direct)
              return
            }
          }
        } catch {
          // PDF chiffré ou abîmé : on tentera le rendu en image.
        }
        const pages = await pdfPagesToImages(asFile).catch(() => [] as string[])
        if (pages[0]) setImage(pages[0])
        for (const page of pages) {
          let trouve = false
          for (const variant of await ocrVariants(page)) {
            const result = await recognize(variant)
            if (!result) continue
            if (retenir(readPrescription(result.text))) {
              trouve = true
              break
            }
          }
          if (trouve) break
        }
        const parPage = lu ?? { missing: [], rawText: '' }
        setReading(parPage)
        reporter(parPage)
        return
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('Fichier illisible'))
        reader.readAsDataURL(file)
      })
      setImage(dataUrl)
      // Une photo de comptoir ne se lit pas telle quelle : on essaie d'abord
      // l'image préparée, puis les suivantes tant que rien n'est exploitable.
      for (const variant of await ocrVariants(dataUrl)) {
        const result = await recognize(variant)
        if (!result) continue
        if (retenir(readPrescription(result.text))) break
      }
      if (!lu) return
      const parPhoto: PrescriptionReading = lu
      setReading(parPhoto)
      reporter(parPhoto)
    } finally {
      setBusy(false)
    }
  }

  /** Report immédiat des valeurs lues, annulable. */
  const reporter = (lu: PrescriptionReading) => {
    // L'opticien photographie pour ne pas ressaisir : les valeurs déjà saisies
    // à la main sont préservées, et le report s'annule d'un clic.
    if (lu.od || lu.og) {
      setUndo(useSaleStore.getState().prescription)
      setPrescription(mergeReading(useSaleStore.getState().prescription, lu, { overwrite: false }))
      applyCylinderMode(mode)
    }
  }

  /** Report forcé : la lecture l'emporte sur ce qui est déjà saisi. */
  const applyReading = (overwrite: boolean) => {
    if (!reading) return
    setUndo(original)
    setPrescription(mergeReading(original, reading, { overwrite }))
    applyCylinderMode(mode)
  }

  /** Retour à la correction d'avant la lecture. */
  const undoReading = () => {
    if (!undo) return
    setPrescription(undo)
    setUndo(null)
    setReading(null)
  }

  const filled = isRxFilled(prescription)
  const transposed = displayPrescription(original, mode === 'positif' ? 'negatif' : 'positif')

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-graphite">Sa correction</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Saisissez l’ordonnance, importez-la, ou passez cette étape. Une correction connue permet de
          choisir le bon indice et d’expliquer au client ce qui change vraiment pour lui.
        </p>

        <div className="mt-8">
          <div className="card-dark p-4 sm:p-5">
            <span className="eyebrow">Ordonnance</span>
            <p className="mt-2 text-sm leading-relaxed text-ink-300">
              Importez une photo ou un PDF. Les valeurs lues sont reportées aussitôt dans les
              champs — vérifiez-les, corrigez-les, ou annulez le report d’un clic.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-primary" onClick={() => setCamera(true)}>
                Photographier l’ordonnance
              </button>
              <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>
                Importer un fichier
              </button>
              {busy && <span className="text-xs text-ink-400">Lecture en cours…</span>}
              {image && (
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => {
                    setImage(null)
                    setReading(null)
                  }}
                >
                  Retirer l’image
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onImage(file)
                  e.target.value = ''
                }}
              />
            </div>

            {(ocr.status === 'chargement' || ocr.status === 'analyse') && (
              <div className="mt-4">
                <p className="mb-2 text-sm text-ink-300">
                  {ocr.status === 'chargement'
                    ? 'Préparation de la reconnaissance…'
                    : 'Lecture de l’ordonnance…'}
                </p>
                <ProgressBar value={ocr.progress} />
              </div>
            )}

            {ocr.error && (
              <div className="mt-4">
                <Notice tone="warn">{ocr.error}</Notice>
              </div>
            )}

            {reading && (
              <div className="mt-4 rounded-xl border border-brass-500/30 bg-brass-500/[0.06] p-4">
                <span className="eyebrow">Valeurs reportées — à confirmer</span>
                {!reading.od && !reading.og ? (
                  <>
                    <p className="mt-2 text-sm text-ink-200">
                      {reading.rawText.trim()
                        ? 'Du texte a été lu, mais aucune correction n’y a été reconnue.'
                        : 'Rien n’a été lu sur cette image.'}
                    </p>
                    {/* Le texte reconnu est la seule façon de savoir si
                        l'échec vient de la photo ou de l'analyse : il
                        s'affiche donc directement, pas derrière un repli. */}
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-ink-850 p-2 text-2xs leading-relaxed text-ink-300">
                      {reading.rawText.trim() || '(aucun texte)'}
                    </pre>
                    <p className="mt-2 text-xs leading-relaxed text-ink-400">
                      Reprenez la photo au plus près des lignes OD / OG, à plat et sans reflet :
                      c’est la seule chose qui change vraiment le résultat. Sinon, saisissez les
                      valeurs à la main juste en dessous.
                    </p>
                  </>
                ) : (
                  <>
                    <ul className="mt-3 space-y-2">
                      {(['od', 'og'] as const).map((eye) => {
                        const entry = reading[eye]
                        if (!entry) {
                          return (
                            <li key={eye} className="text-sm text-ink-400">
                              {eye.toUpperCase()} — non reconnu
                            </li>
                          )
                        }
                        return (
                          <li key={eye} className="text-sm">
                            <span className="num text-graphite">
                              {eye.toUpperCase()} {fmt(entry.values.sphere)}
                              {entry.values.cylinder != null && ` (${fmt(entry.values.cylinder)})`}
                              {entry.values.axis != null && ` ${entry.values.axis}°`}
                              {entry.values.addition != null && ` Add ${fmt(entry.values.addition)}`}
                            </span>
                            <span
                              className={cx(
                                'ml-2 text-2xs uppercase tracking-[0.14em]',
                                entry.confidence === 'haute'
                                  ? 'text-jade-500'
                                  : entry.confidence === 'moyenne'
                                    ? 'text-brass-700'
                                    : 'text-rust-500',
                              )}
                            >
                              confiance {entry.confidence}
                            </span>
                            <span className="mt-0.5 block truncate text-2xs text-ink-500">
                              lu : {entry.sourceLine}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                    {reading.missing.length > 0 && (
                      <p className="mt-2 text-xs text-ink-400">
                        Non reconnu : {reading.missing.join(', ')}.
                      </p>
                    )}
                    <details className="mt-2">
                      <summary className="cursor-pointer text-2xs text-ink-500">
                        Voir le texte reconnu
                      </summary>
                      <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-ink-850 p-2 text-2xs text-ink-400">
                        {reading.rawText}
                      </pre>
                    </details>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" className="btn-ghost" onClick={() => applyReading(true)}>
                        Écraser ce que j’ai saisi
                      </button>
                      {undo && (
                        <button type="button" className="btn-quiet" onClick={undoReading}>
                          Annuler le report
                        </button>
                      )}
                      <button type="button" className="btn-quiet" onClick={() => setReading(null)}>
                        Masquer
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {image && (
              <div className="mt-4 overflow-hidden rounded-lg border border-line">
                <img
                  src={image}
                  alt="Ordonnance"
                  className="max-h-72 w-full bg-ink-900 object-contain"
                />
              </div>
            )}

            {image && discardImage && (
              <p className="mt-2 text-xs text-ink-500">
                L’image sera effacée du dossier à la fin de la vente, conformément à vos réglages.
              </p>
            )}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-2">
          {CYLINDER_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => changeMode(m.id)}
              className={cx(
                'rounded-full border px-4 py-2 text-sm transition-colors',
                mode === m.id
                  ? 'border-brass-500/70 bg-brass-500/12 text-brass-700'
                  : 'border-line bg-ink-900 text-ink-300 hover:border-brass-600/50 hover:text-graphite',
              )}
            >
              {m.label}
              <span className="ml-2 text-2xs text-ink-400">{m.hint}</span>
            </button>
          ))}
        </div>

        <div className="card-dark mt-6 space-y-6 p-5 sm:p-6">
          <EyeRow eye="od" />
          <div className="h-px bg-ink-700" />
          <EyeRow eye="og" />
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" className="btn-quiet" onClick={() => copyEye('od')}>
              Recopier OD sur OG
            </button>
            <button type="button" className="btn-quiet" onClick={() => copyEye('og')}>
              Recopier OG sur OD
            </button>
          </div>
        </div>

        {filled && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="card-dark p-4">
              <span className="eyebrow">Affichage magasin</span>
              <p className="num mt-2 text-sm text-graphite">OD {fmtEye(prescription.od)}</p>
              <p className="num text-sm text-graphite">OG {fmtEye(prescription.og)}</p>
            </div>
            <div className="card-dark p-4">
              <span className="eyebrow">Écriture équivalente</span>
              <p className="num mt-2 text-sm text-ink-300">OD {fmtEye(transposed.od)}</p>
              <p className="num text-sm text-ink-300">OG {fmtEye(transposed.og)}</p>
              <p className="mt-2 text-xs text-ink-400">
                La prescription d’origine est conservée telle qu’elle a été saisie.
              </p>
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Continuer
          </button>
          <button type="button" className="btn-quiet" onClick={next}>
            Passer cette étape
          </button>
        </div>
      </div>

      <CameraCapture
        open={camera}
        title="Ordonnance"
        hint="Cadrez le tableau OD / OG, bien à plat et bien éclairé"
        guide="ordonnance"
        onCapture={(blob) => void onImage(blob)}
        onClose={() => setCamera(false)}
      />
    </div>
  )
}
