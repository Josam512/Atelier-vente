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
import { useSettingsStore } from '@/state/settingsStore'
import { NumberSelect, Notice, cx } from '../shared/primitives'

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
  const cylinderValues = mode === 'negatif' ? CYLINDER_NEG_VALUES : CYLINDER_POS_VALUES

  return (
    <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-6">
      <div className="col-span-2 sm:col-span-1">
        <span className="eyebrow">{eye === 'od' ? 'Œil droit' : 'Œil gauche'}</span>
        <div className="mt-1 font-display text-2xl text-ivory">{eye.toUpperCase()}</div>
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
      <div>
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
  const next = useSaleStore((s) => s.next)
  const image = useSaleStore((s) => s.prescriptionImage)
  const setImage = useSaleStore((s) => s.setPrescriptionImage)

  const mode = useSettingsStore((s) => s.preferences.cylinderMode)
  const discardImage = useSettingsStore((s) => s.preferences.discardPrescriptionImage)
  const setPreferences = useSettingsStore((s) => s.setPreferences)

  const fileRef = useRef<HTMLInputElement>(null)
  const [readingNotice, setReadingNotice] = useState(false)

  const changeMode = async (next: CylinderMode) => {
    await setPreferences({ cylinderMode: next })
    applyCylinderMode(next)
  }

  const onFile = async (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      setImage(String(reader.result))
      setReadingNotice(true)
    }
    reader.readAsDataURL(file)
  }

  const filled = isRxFilled(prescription)
  const transposed = displayPrescription(original, mode === 'positif' ? 'negatif' : 'positif')

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-ivory">Sa correction</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Saisissez l’ordonnance, importez-la, ou passez cette étape. Une correction connue permet de
          choisir le bon indice et d’expliquer au client ce qui change vraiment pour lui.
        </p>

        <div className="mt-8 flex flex-wrap gap-2">
          {CYLINDER_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => changeMode(m.id)}
              className={cx(
                'rounded-full border px-4 py-2 text-sm transition-colors',
                mode === m.id
                  ? 'border-brass-500/70 bg-brass-500/12 text-brass-400'
                  : 'border-white/10 bg-white/[0.02] text-ink-300 hover:border-white/25 hover:text-ivory',
              )}
            >
              {m.label}
              <span className="ml-2 text-2xs text-ink-400">{m.hint}</span>
            </button>
          ))}
        </div>

        <div className="card-dark mt-6 space-y-6 p-5 sm:p-6">
          <EyeRow eye="od" />
          <div className="h-px bg-white/6" />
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
              <p className="num mt-2 text-sm text-ivory">OD {fmtEye(prescription.od)}</p>
              <p className="num text-sm text-ivory">OG {fmtEye(prescription.og)}</p>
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

        <div className="mt-8 grid gap-4 lg:grid-cols-[1fr_auto]">
          <div className="card-dark p-5">
            <span className="eyebrow">Ordonnance</span>
            <p className="mt-2 text-sm leading-relaxed text-ink-300">
              Importez une photo ou un PDF pour l’avoir sous les yeux pendant la saisie. Les valeurs
              ne sont jamais reportées sans votre validation.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-ghost" onClick={() => fileRef.current?.click()}>
                Importer une ordonnance
              </button>
              {image && (
                <button type="button" className="btn-quiet" onClick={() => setImage(null)}>
                  Retirer l’image
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onFile(file)
                  e.target.value = ''
                }}
              />
            </div>
            {image && (
              <div className="mt-4 overflow-hidden rounded-lg border border-white/10">
                <img src={image} alt="Ordonnance importée" className="max-h-72 w-full object-contain bg-ink-900" />
              </div>
            )}
            {readingNotice && (
              <div className="mt-4">
                <Notice tone="info" title="Lecture assistée">
                  Les valeurs restent à saisir ou à confirmer manuellement. Aucun report automatique
                  n’est fait à votre place.
                  {discardImage && ' L’image sera effacée du dossier à la fin de la vente.'}
                </Notice>
              </div>
            )}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Continuer
          </button>
          <button type="button" className="btn-quiet" onClick={next}>
            Passer cette étape
          </button>
        </div>
      </div>
    </div>
  )
}
