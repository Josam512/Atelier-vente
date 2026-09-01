/**
 * Montures & formes.
 *
 * Import independant de celui des verres, avec correspondance de colonnes
 * ajustable. Les formes restent dissociees des fiches produit : une meme
 * reference peut recevoir un contour OMA, une forme generique, ou rien.
 */

import { useMemo, useRef, useState } from 'react'
import { decodeEdi } from '@/domain/edi/encoding'
import {
  FRAME_COLUMN_ALIASES,
  buildFrames,
  guessColumnMapping,
  searchFrames,
  splitDelimited,
  SHAPE_DATABASE_VENDORS,
  type FrameRecord,
} from '@/domain/frames'
import { isFrameCatalog, parseFrameCatalog } from '@/domain/edi/frames'
import { parseOma } from '@/domain/oma'
import { formatMoney } from '@/domain/pricing'
import { useCommerceStore } from '@/state/commerceStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { ShapePreview } from '../sales/ShapePreview'

const FIELD_LABELS: Record<string, string> = {
  brand: 'Marque',
  collection: 'Collection',
  model: 'Modèle',
  reference: 'Référence',
  color: 'Coloris',
  size: 'Taille',
  a: 'Côte A',
  b: 'Côte B',
  dbl: 'Pont (DBL)',
  ed: 'Diamètre effectif',
  templeLength: 'Longueur de branche',
  gtin: 'EAN / GTIN',
  material: 'Matière',
  priceHt: 'Prix HT',
}

export function AdminMontures() {
  const frames = useCommerceStore((s) => s.frames)
  const shapes = useCommerceStore((s) => s.shapes)
  const saveFrames = useCommerceStore((s) => s.saveFrames)
  const deleteFrame = useCommerceStore((s) => s.deleteFrame)
  const saveShape = useCommerceStore((s) => s.saveShape)
  const deleteShape = useCommerceStore((s) => s.deleteShape)

  const csvRef = useRef<HTMLInputElement>(null)
  const omaRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ headers: string[]; rows: string[][]; mapping: Record<string, number> } | null>(null)
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState<string | null>(null)

  const visible = useMemo(() => searchFrames(frames, query, 60), [frames, query])

  /**
   * Deux formats coexistent chez les monturiers : l'EDI .CM normalisé, et le
   * tableur maison. Le premier s'importe seul, le second demande de vérifier
   * la correspondance des colonnes.
   */
  const loadCatalog = async (file: File) => {
    const buffer = await file.arrayBuffer()
    const { text } = decodeEdi(buffer)
    setMessage(null)

    if (isFrameCatalog(text)) {
      const result = parseFrameCatalog(text, { fileName: file.name })
      await saveFrames(result.frames)
      setPending(null)
      setMessage(
        `${result.counts.frames.toLocaleString('fr-FR')} monture(s) importée(s) depuis ${result.header.supplierName || file.name} — ` +
          `${result.counts.withSizeA} avec côte A, ${result.counts.withBridge} avec pont, ` +
          `${result.counts.withGtin} avec code-barres. ${result.warnings.join(' ')}`,
      )
      return
    }

    const { headers, rows } = splitDelimited(text)
    setPending({ headers, rows, mapping: guessColumnMapping(headers) })
  }

  const confirmImport = async () => {
    if (!pending) return
    const { frames: built, skipped } = buildFrames(pending.rows, pending.mapping)
    await saveFrames(built)
    setPending(null)
    setMessage(`${built.length} monture(s) importée(s)${skipped ? `, ${skipped} ligne(s) ignorée(s)` : ''}.`)
  }

  const importOma = async (file: File) => {
    const parsed = parseOma(await file.text(), file.name)
    if (!parsed.right.length && !parsed.left.length) {
      setMessage('Fichier sans contour lisible : aucune clé R= ou L= trouvée.')
      return
    }
    await saveShape({
      id: `shape_${Date.now().toString(36)}`,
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
    setMessage(`Forme « ${parsed.frameModel ?? file.name} » enregistrée.`)
  }

  return (
    <>
      <PageHeader
        title="Montures & formes"
        subtitle="Catalogue monture et bibliothèque de formes, volontairement séparés."
        actions={
          <>
            <input
              ref={csvRef}
              type="file"
              accept=".cm,.csv,.txt,.tsv,.edi"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void loadCatalog(f)
                e.target.value = ''
              }}
            />
            <input
              ref={omaRef}
              type="file"
              accept=".oma,.vca,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importOma(f)
                e.target.value = ''
              }}
            />
            <button type="button" className="console-btn" onClick={() => omaRef.current?.click()}>
              Importer une forme OMA / VCA
            </button>
            <button type="button" className="console-btn-primary" onClick={() => csvRef.current?.click()}>
              Importer un catalogue montures
            </button>
          </>
        }
      />

      {message && (
        <div className="mb-4">
          <Banner tone="ok">{message}</Banner>
        </div>
      )}

      {pending && (
        <Card
          title="Correspondance des colonnes"
          description={`${pending.rows.length} ligne(s) détectée(s). Vérifiez la correspondance avant d’importer.`}
          className="mb-5"
          actions={
            <>
              <button type="button" className="console-btn-primary" onClick={() => void confirmImport()}>
                Importer
              </button>
              <button type="button" className="console-btn" onClick={() => setPending(null)}>
                Annuler
              </button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Object.keys(FRAME_COLUMN_ALIASES).map((field) => (
              <Field key={field} label={FIELD_LABELS[field] ?? field}>
                <select
                  className="console-field"
                  value={pending.mapping[field] ?? ''}
                  onChange={(e) =>
                    setPending({
                      ...pending,
                      mapping: {
                        ...pending.mapping,
                        [field]: e.target.value === '' ? (undefined as unknown as number) : Number(e.target.value),
                      },
                    })
                  }
                >
                  <option value="">Non importé</option>
                  {pending.headers.map((h, i) => (
                    <option key={`${h}-${i}`} value={i}>
                      {h || `Colonne ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card
          title={`Montures (${frames.length})`}
          actions={
            <input
              className="console-field w-56"
              placeholder="Marque, modèle, EAN…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          }
        >
          {frames.length === 0 ? (
            <p className="text-sm text-console-mute">
              Aucune monture. Importez le fichier EDI de votre monturier — format .CM, reconnu
              seul — ou un export tableur, dont les colonnes vous sont proposées à vérifier.
            </p>
          ) : (
            <div className="max-h-[520px] overflow-auto">
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr>
                    <th className="table-head">Monture</th>
                    <th className="table-head">Coloris</th>
                    <th className="table-head text-right">A / B / Pont</th>
                    <th className="table-head text-right">Prix HT</th>
                    <th className="table-head">Forme</th>
                    <th className="table-head" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-console-line">
                  {visible.map((f: FrameRecord) => (
                    <tr key={f.id}>
                      <td className="table-cell">
                        <div className="font-medium">
                          {f.brand} {f.model}
                        </div>
                        <div className="num text-2xs text-console-mute">
                          {f.reference}
                          {f.gtin ? ` · ${f.gtin}` : ''}
                        </div>
                      </td>
                      <td className="table-cell text-console-mute">{f.color ?? '—'}</td>
                      <td className="table-cell num text-right">
                        {[f.a, f.b, f.dbl].map((v) => v ?? '?').join(' / ')}
                      </td>
                      <td className="table-cell num text-right">{f.priceHt ? formatMoney(f.priceHt) : '—'}</td>
                      <td className="table-cell">
                        <select
                          className="console-field w-40"
                          value={f.shapeId ?? ''}
                          onChange={(e) =>
                            void saveFrames([
                              {
                                ...f,
                                shapeId: e.target.value || undefined,
                                shapeSource: e.target.value ? 'fichier_oma' : 'aucune',
                              },
                            ])
                          }
                        >
                          <option value="">Aucune</option>
                          {shapes.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="table-cell text-right">
                        <button type="button" className="text-xs text-rust-600" onClick={() => void deleteFrame(f.id)}>
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card title={`Bibliothèque de formes (${shapes.length})`}>
            {shapes.length === 0 ? (
              <p className="text-sm text-console-mute">
                Aucune forme. Importez un fichier OMA/VCA produit par votre traceur : la webapp lit le
                fichier, elle ne dialogue jamais avec la machine.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {shapes.map((s) => (
                  <div key={s.id} className="rounded-lg border border-console-line p-3 text-center">
                    <ShapePreview points={s.right} className="mx-auto h-20 w-full text-console-accent" />
                    <div className="mt-2 truncate text-xs font-medium">{s.label}</div>
                    <div className="num text-2xs text-console-mute">
                      {[s.a, s.b, s.dbl].map((v) => v ?? '?').join(' / ')}
                    </div>
                    <button
                      type="button"
                      className="mt-1.5 text-2xs text-rust-600"
                      onClick={() => void deleteShape(s.id)}
                    >
                      Supprimer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Bases de formes externes"
            description="Couverture des bases commerciales de tracés, à confirmer auprès de votre fournisseur d’accès."
          >
            <ul className="space-y-1.5 text-sm">
              {SHAPE_DATABASE_VENDORS.map((v) => (
                <li key={v.name} className="flex items-center justify-between gap-2">
                  <span>{v.name}</span>
                  {v.confirmed ? <Tag tone="ok">Couverture confirmée</Tag> : <Tag tone="warn">À vérifier</Tag>}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-console-mute">
              L’accès à ces bases relève d’une licence commerciale distincte. L’application est prête
              à recevoir leurs tracés, mais ne les embarque pas.
            </p>
          </Card>
        </div>
      </div>
    </>
  )
}
