/** Dossiers enregistres : reprise d'un devis, suivi des ventes. */

import { useEffect, useState } from 'react'
import { db, type SavedSale } from '@/db/database'
import { formatMoney } from '@/domain/pricing'
import { useSaleStore } from '@/state/saleStore'
import { Card, PageHeader, Tag } from './AdminPrimitives'

const STATUS_LABELS: Record<SavedSale['status'], string> = {
  brouillon: 'Brouillon',
  presente: 'Devis présenté',
  vendu: 'Vendu',
  abandonne: 'Abandonné',
}

export function AdminHistorique() {
  const [sales, setSales] = useState<SavedSale[]>([])
  const restore = useSaleStore((s) => s.restore)

  const reload = async () => {
    setSales(await db.sales.orderBy('createdAt').reverse().toArray())
  }

  useEffect(() => {
    void reload()
  }, [])

  const total = sales.filter((s) => s.status === 'vendu').reduce((sum, s) => sum + (s.totalTtc ?? 0), 0)

  return (
    <>
      <PageHeader
        title="Dossiers & ventes"
        subtitle="Historique local des devis et des ventes enregistrés depuis ce poste."
      />

      <Card
        title={`${sales.length} dossier(s)`}
        description={total > 0 ? `Total vendu : ${formatMoney(total)}` : undefined}
      >
        {sales.length === 0 ? (
          <p className="text-sm text-console-mute">Aucun dossier enregistré pour l’instant.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className="table-head">Date</th>
                  <th className="table-head">Client</th>
                  <th className="table-head">Statut</th>
                  <th className="table-head text-right">Total TTC</th>
                  <th className="table-head text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-console-line">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="table-cell num">
                      {new Date(s.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="table-cell font-medium">{s.clientName}</td>
                    <td className="table-cell">
                      <Tag tone={s.status === 'vendu' ? 'ok' : s.status === 'abandonne' ? 'warn' : 'neutre'}>
                        {STATUS_LABELS[s.status]}
                      </Tag>
                    </td>
                    <td className="table-cell num text-right">{formatMoney(s.totalTtc)}</td>
                    <td className="table-cell text-right">
                      <button type="button" className="console-btn" onClick={() => restore(s)}>
                        Reprendre
                      </button>
                      <button
                        type="button"
                        className="ml-2 text-xs text-rust-600"
                        onClick={async () => {
                          await db.sales.delete(s.id)
                          await reload()
                        }}
                      >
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
    </>
  )
}
