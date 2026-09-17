/**
 * Monture : recherche au catalogue, saisie manuelle, ou rien du tout.
 * Les cotes A / B / pont alimentent ensuite l'estimation d'epaisseur.
 */

import { useMemo, useRef, useState } from 'react'
import { searchFrames } from '@/domain/frames'
import { matchFrames, readFrameText, type FrameMatch, type FrameReading } from '@/domain/ocr/frame'
import { CameraCapture } from '../shared/CameraCapture'
import { useOcr } from '../shared/useOcr'
import { ocrVariants } from '../shared/ocrImage'
import { parseOma } from '@/domain/oma'
import { effectiveDiameterFromBoxing } from '@/domain/thickness'
import { MOUNT_LABELS, type MountType } from '@/domain/prestations'
import { useCommerceStore } from '@/state/commerceStore'
import { useSaleStore } from '@/state/saleStore'
import { GENERIC_SHAPES, ShapePreview } from './ShapePreview'
import { Notice, NumberField, ProgressBar, cx } from '../shared/primitives'

export function StageMonture() {
  const frames = useCommerceStore((s) => s.frames)
  const shapes = useCommerceStore((s) => s.shapes)
  const saveShape = useCommerceStore((s) => s.saveShape)
  const activeEquipment = useSaleStore((s) => s.activeEquipment)
  const equipment = useSaleStore((s) => s.equipments.find((e) => e.rank === s.activeEquipment))
  const setFrame = useSaleStore((s) => s.setFrame)
  const next = useSaleStore((s) => s.next)

  const [query, setQuery] = useState('')
  const omaRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const [omaError, setOmaError] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const [matches, setMatches] = useState<FrameMatch[] | null>(null)
  const [scanText, setScanText] = useState<string | null>(null)
  const [reading, setReading] = useState<FrameReading | null>(null)
  const { state: ocr, recognize } = useOcr()

  const brands = useMemo(() => [...new Set(frames.map((f) => f.brand))], [frames])

  /** Reprend une monture du catalogue : coloris, côtes, tarif et forme liée. */
  const applyFrame = (found: (typeof frames)[number]) => {
    setFrame({
      frameId: found.id,
      brand: found.brand,
      model: found.model,
      reference: found.reference,
      color: found.color ?? '',
      a: found.a ?? null,
      b: found.b ?? null,
      dbl: found.dbl ?? null,
      ed: found.ed ?? null,
      priceHt: found.priceHt ?? null,
      shapeId: found.shapeId,
    })
    setMatches(null)
    setQuery('')
  }

  /** Photo de branche : reconnaissance puis rapprochement avec le catalogue. */
  const onTempleImage = async (blob: Blob) => {
    setMatches(null)
    setScanText(null)
    setReading(null)
    const reader = new FileReader()
    reader.onload = async () => {
      // Une gravure de branche est minuscule et souvent en contre-jour :
      // on tente l'image préparée avant l'originale.
      let text: string | null = null
      let lu: FrameReading | null = null
      const exploitable = (r: FrameReading) =>
        r.modelTokens.length > 0 || r.sizeA != null || Boolean(r.gtin)
      // Une gravure est une ligne unique au milieu d'un fond : cherchée comme
      // une page entière, elle ne rend rien. On lit donc en mode ligne, puis
      // en bloc, avant de retomber sur le découpage de page.
      const variants = await ocrVariants(String(reader.result))
      recherche: for (const mise of ['ligne', 'bloc', 'page'] as const) {
        for (const variant of variants) {
          const result = await recognize(variant, mise)
          if (!result) continue
          const candidate = readFrameText(result.text, brands)
          if (!lu || exploitable(candidate)) {
            text = result.text
            lu = candidate
          }
          if (exploitable(candidate)) break recherche
        }
      }
      if (!lu) return
      setScanText((text ?? '').replace(/\s+/g, ' ').trim())
      setReading(lu)
      // Les cotes gravées sont exploitables même si aucune référence ne sort.
      if (lu.sizeA != null || lu.bridge != null) {
        setFrame({
          a: lu.sizeA ?? frame?.a ?? null,
          dbl: lu.bridge ?? frame?.dbl ?? null,
        })
      }
      setMatches(matchFrames(lu, frames))
    }
    reader.readAsDataURL(blob)
  }

  const frame = equipment?.frame
  const results = useMemo(() => (query.length >= 2 ? searchFrames(frames, query, 8) : []), [frames, query])
  const shape = frame?.shapeId ? shapes.find((s) => s.id === frame.shapeId) : undefined
  const ed = effectiveDiameterFromBoxing({ a: frame?.a ?? undefined, b: frame?.b ?? undefined, ed: frame?.ed ?? undefined })


  /**
   * Toutes les propositions désignent-elles le même modèle dans la même
   * taille ? C'est le cas courant : la gravure donne le modèle et les cotes,
   * jamais le coloris, et le catalogue en décline jusqu'à trente-six.
   */
  const memeModele = useMemo(() => {
    if (!matches || matches.length < 2) return false
    const [first] = matches
    return matches.every(
      (m) =>
        m.frame.model === first.frame.model &&
        m.frame.a === first.frame.a &&
        m.frame.dbl === first.frame.dbl,
    )
  }, [matches])

  /**
   * Ce que la caméra a lu, quand aucune référence du catalogue ne sort.
   * Rien n'est affirmé : on rend la lecture brute, l'opticien décide.
   */
  const readParts = useMemo(() => {
    if (!reading) return []
    const parts: Array<{ label: string; value: string; apply?: () => void }> = []
    if (reading.gtin) {
      parts.push({ label: 'Code-barres', value: reading.gtin })
    }
    if (reading.brand) {
      parts.push({
        label: 'Marque',
        value: reading.brand,
        apply: () => setFrame({ brand: reading.brand! }),
      })
    }
    if (reading.modelTokens.length) {
      const model = reading.modelTokens.join(' ')
      parts.push({ label: 'Modèle', value: model, apply: () => setFrame({ model }) })
    }
    if (reading.colorCode) {
      parts.push({
        label: 'Coloris',
        value: reading.colorCode,
        apply: () => setFrame({ color: reading.colorCode! }),
      })
    }
    const cotes = [reading.sizeA, reading.bridge, reading.temple]
      .map((v) => (v == null ? '?' : String(v)))
      .join(' / ')
    if (reading.sizeA != null || reading.bridge != null || reading.temple != null) {
      parts.push({
        label: 'Cotes A / pont / branche',
        value: cotes,
        apply: () => setFrame({ a: reading.sizeA ?? null, dbl: reading.bridge ?? null }),
      })
    }
    return parts
  }, [reading, setFrame])

  const importOma = async (file: File) => {
    setOmaError(null)
    try {
      const text = await file.text()
      const parsed = parseOma(text, file.name)
      if (!parsed.right.length && !parsed.left.length) {
        setOmaError("Ce fichier ne contient aucun contour lisible (clés R= ou L= absentes).")
        return
      }
      const id = `shape_${Date.now().toString(36)}`
      await saveShape({
        id,
        label: [parsed.frameBrand, parsed.frameModel].filter(Boolean).join(' ') || file.name,
        right: parsed.right,
        left: parsed.left,
        a: parsed.a,
        b: parsed.b,
        dbl: parsed.dbl,
        ed: parsed.ed,
        source: 'fichier_oma',
        createdAt: Date.now(),
      })
      setFrame({
        shapeId: id,
        a: parsed.a ?? frame?.a ?? null,
        b: parsed.b ?? frame?.b ?? null,
        dbl: parsed.dbl ?? frame?.dbl ?? null,
        ed: parsed.ed ?? frame?.ed ?? null,
        brand: frame?.brand || parsed.frameBrand || '',
        model: frame?.model || parsed.frameModel || '',
      })
    } catch (error) {
      setOmaError(error instanceof Error ? error.message : 'Fichier illisible')
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif · Équipement {activeEquipment}</span>
        <h1 className="display-1 mt-3 text-ivory">Sa monture</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Cherchez-la au catalogue, saisissez ses cotes, ou passez. Les cotes A, B et pont servent
          uniquement à estimer l’épaisseur.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-5">
            <div className="card-dark p-5">
              <div className="mb-3 flex flex-wrap gap-2">
                <button type="button" className="btn-primary" onClick={() => setCamera(true)}>
                  Photographier la branche
                </button>
                <button type="button" className="btn-ghost" onClick={() => photoRef.current?.click()}>
                  Importer une photo
                </button>
                <input
                  ref={photoRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) void onTempleImage(file)
                    e.target.value = ''
                  }}
                />
                {(matches || scanText) && (
                  <button
                    type="button"
                    className="btn-quiet"
                    onClick={() => {
                      setMatches(null)
                      setScanText(null)
                      setReading(null)
                    }}
                  >
                    Effacer la lecture
                  </button>
                )}
              </div>

              {(ocr.status === 'chargement' || ocr.status === 'analyse') && (
                <div className="mb-3">
                  <p className="mb-2 text-sm text-ink-300">
                    {ocr.status === 'chargement' ? 'Préparation de la lecture…' : 'Lecture de la gravure…'}
                  </p>
                  <ProgressBar value={ocr.progress} />
                </div>
              )}
              {ocr.error && (
                <div className="mb-3">
                  <Notice tone="warn">{ocr.error}</Notice>
                </div>
              )}

              {matches && (
                <div className="mb-4">
                  <span className="eyebrow">Montures reconnues</span>
                  {memeModele && (
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-300">
                      Même modèle, même taille : il ne reste que le coloris à reconnaître. Les{' '}
                      {matches.length} déclinaisons du catalogue sont listées — choisissez celle que
                      vous avez en main.
                    </p>
                  )}
                  {scanText && (
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-2xs text-ink-500">
                        Voir le texte reconnu
                      </summary>
                      <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-ink-900/60 p-2 text-2xs text-ink-400">
                        {scanText}
                      </pre>
                    </details>
                  )}
                  {matches.length === 0 ? (
                    <div className="mt-2 space-y-2">
                      <p className="text-sm text-ink-300">
                        Aucune référence du catalogue ne correspond. Voici ce qui a été lu sur la
                        branche — reprenez-le d’un geste, ou complétez à la main.
                      </p>
                      {readParts.length > 0 ? (
                        <div className="space-y-1.5">
                          {readParts.map((part) => (
                            <div
                              key={part.label}
                              className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2"
                            >
                              <span className="eyebrow shrink-0">{part.label}</span>
                              <span className="num truncate text-sm text-ivory">{part.value}</span>
                              {part.apply && (
                                <button
                                  type="button"
                                  className="btn-quiet shrink-0 text-2xs"
                                  onClick={part.apply}
                                >
                                  Reprendre
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-ink-400">
                          Rien d’exploitable dans l’image. Ouvrez « Voir le texte reconnu » pour
                          savoir ce que la caméra a vu.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {matches.map((m) => (
                        <button
                          key={m.frame.id}
                          type="button"
                          onClick={() => applyFrame(m.frame)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-brass-500/40"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-ivory">
                              {m.frame.brand} {m.frame.model}
                            </span>
                            <span className="block truncate text-2xs text-ink-400">
                              {[m.frame.color, m.frame.colorCode].filter(Boolean).join(' · ')} —{' '}
                              {m.reasons.join(', ')}
                            </span>
                          </span>
                          <span className="num shrink-0 text-right text-xs">
                            <span className={m.score >= 70 ? 'text-jade-500' : 'text-brass-400'}>
                              {m.score} %
                            </span>
                            <span className="block text-ink-400">
                              {[m.frame.a, m.frame.dbl].map((v) => v ?? '?').join(' / ')}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <label className="field-label">Rechercher au catalogue</label>
              <input
                className="field"
                placeholder="Marque, modèle, référence ou code-barres"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query.length >= 2 && (
                <div className="mt-3 space-y-1.5">
                  {results.length === 0 && (
                    <p className="text-sm text-ink-400">
                      Aucune monture trouvée. Importez un catalogue montures dans l’administration,
                      ou saisissez les cotes ci-dessous.
                    </p>
                  )}
                  {results.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2 text-left text-sm transition-colors hover:border-brass-500/40"
                      onClick={() => applyFrame(f)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-ivory">
                          {f.brand} {f.model}
                        </span>
                        <span className="block truncate text-xs text-ink-400">
                          {[f.color, f.size, f.reference].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="num shrink-0 text-xs text-ink-300">
                        {[f.a, f.b, f.dbl].every((v) => v == null)
                          ? '—'
                          : `${f.a ?? '?'} / ${f.b ?? '?'} / ${f.dbl ?? '?'}`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card-dark space-y-4 p-5">
              <span className="eyebrow">Saisie manuelle</span>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="field-label">Marque</label>
                  <input
                    className="field"
                    value={frame?.brand ?? ''}
                    onChange={(e) => setFrame({ brand: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">Modèle</label>
                  <input
                    className="field"
                    value={frame?.model ?? ''}
                    onChange={(e) => setFrame({ model: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(
                  [
                    ['a', 'Côte A'],
                    ['b', 'Côte B'],
                    ['dbl', 'Pont'],
                    ['ed', 'ED'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key}>
                    <label className="field-label">{label}</label>
                    <NumberField
                      placeholder="—"
                      suffix="mm"
                      value={frame?.[key] ?? null}
                      onChange={(v) => setFrame({ [key]: v })}
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="field-label">Montage</label>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(MOUNT_LABELS) as MountType[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFrame({ mount: m })}
                      className={cx(
                        'rounded-full border px-3 py-1.5 text-xs transition-colors',
                        (frame?.mount ?? 'aucun') === m
                          ? 'border-brass-500/70 bg-brass-500/12 text-brass-400'
                          : 'border-white/10 text-ink-300 hover:border-white/25 hover:text-ivory',
                      )}
                    >
                      {MOUNT_LABELS[m]}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-ink-400">
                  Détermine la prestation de détourage, ajoutée automatiquement au devis.
                </p>
              </div>

              <div>
                <label className="field-label">Prix de vente de la monture (HT)</label>
                <NumberField
                  placeholder="Laisser vide pour ne pas la chiffrer"
                  value={frame?.priceHt ?? null}
                  onChange={(priceHt) => setFrame({ priceHt })}
                />
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <div className="card-dark p-5">
              <span className="eyebrow">Forme du calibre</span>
              <div className="mt-4 flex justify-center text-brass-400">
                <ShapePreview
                  points={shape?.right}
                  shape={frame?.genericShape}
                  a={frame?.a}
                  b={frame?.b}
                  className="h-32 w-full"
                />
              </div>
              <p className="mt-3 text-center text-xs text-ink-400">
                {shape
                  ? `Contour réel importé : ${shape.label}`
                  : 'Forme générique — approximation, pas une simulation exacte'}
              </p>
              {ed != null && (
                <p className="num mt-2 text-center text-xs text-ink-300">Diamètre utile estimé {ed} mm</p>
              )}

              <div className="mt-4 flex flex-wrap gap-1.5">
                {GENERIC_SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setFrame({ genericShape: s.id, shapeId: undefined })}
                    className={cx(
                      'rounded-full border px-3 py-1 text-xs transition-colors',
                      frame?.genericShape === s.id && !shape
                        ? 'border-brass-500/70 bg-brass-500/12 text-brass-400'
                        : 'border-white/10 text-ink-300 hover:border-white/25 hover:text-ivory',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="card-dark p-5">
              <span className="eyebrow">Fichier de forme</span>
              <p className="mt-2 text-sm leading-relaxed text-ink-300">
                Importez un fichier OMA/VCA déjà produit par votre traceur. Aucune connexion machine
                n’est nécessaire ici : la webapp lit simplement le fichier.
              </p>
              <button type="button" className="btn-ghost mt-3" onClick={() => omaRef.current?.click()}>
                Importer un fichier OMA / VCA
              </button>
              <input
                ref={omaRef}
                type="file"
                accept=".oma,.vca,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void importOma(file)
                  e.target.value = ''
                }}
              />
              {omaError && (
                <div className="mt-3">
                  <Notice tone="warn">{omaError}</Notice>
                </div>
              )}
              {shapes.length > 0 && (
                <div className="mt-4">
                  <label className="field-label">Formes enregistrées</label>
                  <select
                    className="field"
                    value={frame?.shapeId ?? ''}
                    onChange={(e) => setFrame({ shapeId: e.target.value || undefined })}
                  >
                    <option value="">Aucune</option>
                    {shapes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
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

      <CameraCapture
        open={camera}
        title="Intérieur de branche"
        hint="Cadrez la gravure : marque, modèle et cotes"
        guide="branche"
        onCapture={(blob) => void onTempleImage(blob)}
        onClose={() => setCamera(false)}
      />
    </div>
  )
}
