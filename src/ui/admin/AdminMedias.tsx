/** Mediatheque : remplacer une image ne demande jamais de toucher au code. */

import { useRef } from 'react'
import { useCommerceStore } from '@/state/commerceStore'
import { Card, PageHeader } from './AdminPrimitives'

export function AdminMedias() {
  const media = useCommerceStore((s) => s.media)
  const addMedia = useCommerceStore((s) => s.addMedia)
  const deleteMedia = useCommerceStore((s) => s.deleteMedia)
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <PageHeader
        title="Médiathèque"
        subtitle="Photos utilisées dans les cartes du parcours de vente et sur les offres."
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                for (const file of Array.from(e.target.files ?? [])) await addMedia(file)
                e.target.value = ''
              }}
            />
            <button type="button" className="console-btn-primary" onClick={() => fileRef.current?.click()}>
              Ajouter des images
            </button>
          </>
        }
      />

      <Card title={`${media.length} image(s)`}>
        {media.length === 0 ? (
          <p className="text-sm text-console-mute">
            Aucune image. Les cartes du parcours fonctionnent sans photo, mais une bonne image change
            la perception du produit.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
            {media.map((m) => (
              <figure key={m.id} className="overflow-hidden rounded-lg border border-console-line">
                <img src={m.dataUrl} alt={m.name} className="aspect-[4/3] w-full object-cover" />
                <figcaption className="flex items-center justify-between gap-2 px-2 py-1.5">
                  <span className="truncate text-2xs text-console-mute">{m.name}</span>
                  <button type="button" className="text-2xs text-rust-600" onClick={() => void deleteMedia(m.id)}>
                    ×
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </Card>
    </>
  )
}
