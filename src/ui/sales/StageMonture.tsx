/**
 * Monture : recherche au catalogue, saisie manuelle, ou rien du tout.
 * Les cotes A / B / pont alimentent ensuite l'estimation d'epaisseur.
 */

import { useMemo, useRef, useState } from 'react'
import { searchFrames } from '@/domain/frames'
import { parseOma } from '@/domain/oma'
import { effectiveDiameterFromBoxing } from '@/domain/thickness'
import { useCommerceStore } from '@/state/commerceStore'
import { useSaleStore } from '@/state/saleStore'
import { GENERIC_SHAPES, ShapePreview } from './ShapePreview'
import { Notice, cx } from '../shared/primitives'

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
  const [omaError, setOmaError] = useState<string | null>(null)

  const frame = equipment?.frame
  const results = useMemo(() => (query.length >= 2 ? searchFrames(frames, query, 8) : []), [frames, query])
  const shape = frame?.shapeId ? shapes.find((s) => s.id === frame.shapeId) : undefined
  const ed = effectiveDiameterFromBoxing({ a: frame?.a ?? undefined, b: frame?.b ?? undefined, ed: frame?.ed ?? undefined })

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
    <div className="mx-auto w-full max-w-5xl px-6 py-10 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif · Équipement {activeEquipment}</span>
        <h1 className="display-1 mt-3 text-ivory">Sa monture</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Cherchez-la au catalogue, saisissez ses cotes, ou passez. Les cotes A, B et pont servent
          uniquement à estimer l’épaisseur.
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-5">
            <div className="card-dark p-5">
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
                      onClick={() => {
                        setFrame({
                          frameId: f.id,
                          brand: f.brand,
                          model: f.model,
                          reference: f.reference,
                          color: f.color ?? '',
                          a: f.a ?? null,
                          b: f.b ?? null,
                          dbl: f.dbl ?? null,
                          ed: f.ed ?? null,
                          priceHt: f.priceHt ?? null,
                        })
                        setQuery('')
                      }}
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
                    <input
                      className="field num"
                      inputMode="decimal"
                      placeholder="—"
                      value={frame?.[key] ?? ''}
                      onChange={(e) =>
                        setFrame({ [key]: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) })
                      }
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="field-label">Prix de vente de la monture (HT)</label>
                <input
                  className="field num"
                  inputMode="decimal"
                  placeholder="Laisser vide pour ne pas la chiffrer"
                  value={frame?.priceHt ?? ''}
                  onChange={(e) =>
                    setFrame({ priceHt: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) })
                  }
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
    </div>
  )
}
