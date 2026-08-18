/**
 * Laboratoires et catalogues EDI.
 *
 * Import reel : le fichier est lu dans un Web Worker, ligne par ligne, et
 * verse dans IndexedDB. Un reimport remplace les donnees fournisseur et
 * conserve integralement les reglages commerciaux du magasin.
 */

import { useRef, useState } from 'react'
import { useCatalogStore } from '@/state/catalogStore'
import { useSettingsStore } from '@/state/settingsStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { ProgressBar } from '../shared/primitives'

export function AdminCatalogues() {
  const labs = useCatalogStore((s) => s.labs)
  const products = useCatalogStore((s) => s.products)
  const reports = useCatalogStore((s) => s.reports)
  const importCatalog = useCatalogStore((s) => s.importCatalog)
  const removeLab = useCatalogStore((s) => s.removeLab)
  const importState = useCatalogStore((s) => s.importState)
  const scoped = useSettingsStore((s) => s.scoped)
  const setScoped = useSettingsStore((s) => s.setScoped)

  const fileRef = useRef<HTMLInputElement>(null)
  const [labName, setLabName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const progress = importState.progress

  return (
    <>
      <PageHeader
        title="Laboratoires & catalogues EDI"
        subtitle="Un moteur d’import par fournisseur. Ajouter un laboratoire ne demande aucune modification du code."
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".cv,.txt,.edi,.dat"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void importCatalog(file, { labName: labName || undefined })
                e.target.value = ''
              }}
            />
            <button
              type="button"
              className="console-btn-primary"
              disabled={importState.running}
              onClick={() => fileRef.current?.click()}
            >
              {importState.running ? 'Import en cours…' : 'Importer un catalogue EDI'}
            </button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {importState.running && (
            <Card title="Import en cours" description={importState.fileName}>
              <ProgressBar value={progress ? progress.processed : 0} max={progress ? progress.total : 100} />
              <p className="mt-2 text-sm text-console-mute">
                {progress
                  ? `${progress.message} — ${progress.processed.toLocaleString('fr-FR')} / ${progress.total.toLocaleString('fr-FR')} lignes`
                  : 'Lecture du fichier…'}
              </p>
            </Card>
          )}

          {importState.error && (
            <Banner tone="warn" title="Import interrompu">
              {importState.error}
            </Banner>
          )}

          {importState.lastReport && !importState.running && (
            <Banner tone="ok" title={`${importState.lastReport.labName} importé`}>
              {importState.lastReport.counts.products.toLocaleString('fr-FR')} références,{' '}
              {importState.lastReport.counts.priceZones.toLocaleString('fr-FR')} zones tarifaires et{' '}
              {importState.lastReport.counts.associations.toLocaleString('fr-FR')} associations traitement /
              verre lues en {importState.lastReport.durationMs} ms.{' '}
              {importState.lastReport.preserved} réglage(s) commercial(aux) conservé(s).
            </Banner>
          )}

          <Card
            title="Laboratoires"
            description="Chaque laboratoire garde son catalogue, ses suppléments, ses compatibilités et ses remises."
          >
            {labs.length === 0 ? (
              <p className="text-sm text-console-mute">
                Aucun laboratoire. Importez un fichier ALF/CV — le nom du fournisseur est lu dans
                l’en-tête du fichier.
              </p>
            ) : (
              <ul className="divide-y divide-console-line">
                {labs.map((lab) => {
                  const count = products.filter((p) => p.labId === lab.id).length
                  const discount = scoped.labDiscountPct[lab.id]
                  return (
                    <li key={lab.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{lab.name}</span>
                          <Tag tone={lab.source === 'edi' ? 'accent' : 'neutre'}>
                            {lab.source === 'edi' ? 'EDI' : 'Manuel'}
                          </Tag>
                        </div>
                        <div className="num mt-0.5 text-xs text-console-mute">
                          {count.toLocaleString('fr-FR')} références · {lab.currency}
                          {lab.ediHeader?.tarif ? ` · ${lab.ediHeader.tarif}` : ''}
                          {lab.ediHeader?.valideAu ? ` · valide jusqu’au ${lab.ediHeader.valideAu}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Field label="Remise labo">
                          <div className="flex items-center gap-1">
                            <input
                              className="console-field num w-20 text-right"
                              inputMode="decimal"
                              placeholder="0"
                              value={discount ?? ''}
                              onChange={(e) =>
                                void setScoped({
                                  labDiscountPct: {
                                    ...scoped.labDiscountPct,
                                    [lab.id]: e.target.value === '' ? 0 : Number(e.target.value),
                                  },
                                })
                              }
                            />
                            <span className="text-sm text-console-mute">%</span>
                          </div>
                        </Field>
                        {confirmDelete === lab.id ? (
                          <div className="flex gap-1">
                            <button
                              type="button"
                              className="console-btn-danger"
                              onClick={() => {
                                void removeLab(lab.id)
                                setConfirmDelete(null)
                              }}
                            >
                              Confirmer
                            </button>
                            <button type="button" className="console-btn" onClick={() => setConfirmDelete(null)}>
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="console-btn-danger"
                            onClick={() => setConfirmDelete(lab.id)}
                          >
                            Supprimer
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          {reports.length > 0 && (
            <Card title="Historique des imports">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px]">
                  <thead>
                    <tr>
                      <th className="table-head">Date</th>
                      <th className="table-head">Laboratoire</th>
                      <th className="table-head">Fichier</th>
                      <th className="table-head text-right">Références</th>
                      <th className="table-head text-right">Durée</th>
                      <th className="table-head text-right">Réglages conservés</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-console-line">
                    {reports.slice(0, 12).map((r) => (
                      <tr key={r.id}>
                        <td className="table-cell num">
                          {new Date(r.importedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                        </td>
                        <td className="table-cell">{r.labName}</td>
                        <td className="table-cell text-console-mute">{r.fileName}</td>
                        <td className="table-cell num text-right">{r.counts.products.toLocaleString('fr-FR')}</td>
                        <td className="table-cell num text-right">{r.durationMs} ms</td>
                        <td className="table-cell num text-right">{r.preserved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Nouveau laboratoire">
            <Field
              label="Nom affiché"
              hint="Laissez vide pour reprendre le nom déclaré dans l’en-tête du fichier EDI."
            >
              <input
                className="console-field"
                placeholder="Shamir, Essilor, Zeiss, Hoya, BBGR…"
                value={labName}
                onChange={(e) => setLabName(e.target.value)}
              />
            </Field>
            <button
              type="button"
              className="console-btn-primary mt-3 w-full"
              disabled={importState.running}
              onClick={() => fileRef.current?.click()}
            >
              Choisir le fichier catalogue
            </button>
          </Card>

          <Card title="Format attendu">
            <p className="text-sm leading-relaxed text-console-mute">
              Fichier ALF / CV, l’échange standard des verriers français. Sont lus :
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {(
                [
                  ['00', 'en-tête fournisseur, devise, période de validité'],
                  ['10', 'fiche verre : design, indice, matière, Abbe, UV, teinte'],
                  ['11', 'plages de puissance disponibles'],
                  ['12', 'tarifs HT par diamètre et zone de puissance'],
                  ['15', 'traitements, teintes et prestations'],
                  ['16', 'incompatibilités entre suppléments'],
                  ['19', 'compatibilités verre / supplément et majorations'],
                ] as const
              ).map(([code, label]) => (
                <li key={code} className="flex gap-2">
                  <span className="num shrink-0 rounded bg-console-bg px-1.5 py-0.5 text-2xs">{code}</span>
                  <span className="text-console-mute">{label}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Réimporter un tarif">
            <p className="text-sm leading-relaxed text-console-mute">
              Un nouvel import remplace les données fournisseur et conserve intégralement vos
              remises individuelles, prix de revient forcés, coefficients, offres, parcours et
              photos.
            </p>
          </Card>
        </div>
      </div>
    </>
  )
}
