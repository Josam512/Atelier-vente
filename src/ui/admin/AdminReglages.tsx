/**
 * Reglages : magasins, securite, presentation, lecture d'ordonnance,
 * sauvegarde et restauration du parametrage.
 */

import { useRef, useState } from 'react'
import { exportStoreConfiguration, importStoreConfiguration } from '@/db/database'
import type { CylinderMode } from '@/domain/prescription'
import { useSettingsStore, type StoreProfile } from '@/state/settingsStore'
import { canSaveFiles } from '@/ui/shared/environment'
import { useCatalogStore } from '@/state/catalogStore'
import { useCommerceStore } from '@/state/commerceStore'
import { Banner, Card, Field, PageHeader } from './AdminPrimitives'

export function AdminReglages() {
  const preferences = useSettingsStore((s) => s.preferences)
  const setPreferences = useSettingsStore((s) => s.setPreferences)
  const stores = useSettingsStore((s) => s.stores)
  const setStores = useSettingsStore((s) => s.setStores)
  const activeStoreId = useSettingsStore((s) => s.activeStoreId)
  const setActiveStore = useSettingsStore((s) => s.setActiveStore)
  const loadSettings = useSettingsStore((s) => s.load)
  const loadCatalog = useCatalogStore((s) => s.load)
  const loadCommerce = useCommerceStore((s) => s.load)

  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)

  const patchStore = (id: string, patch: Partial<StoreProfile>) =>
    void setStores(stores.map((s) => (s.id === id ? { ...s, ...patch } : s)))

  const exportConfig = async () => {
    const payload = await exportStoreConfiguration()
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `atelier-verre-configuration-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setMessage('Configuration exportée.')
  }

  const importConfig = async (file: File) => {
    try {
      const payload = JSON.parse(await file.text())
      await importStoreConfiguration(payload)
      await Promise.all([loadSettings(), loadCatalog(), loadCommerce()])
      setMessage('Configuration restaurée.')
    } catch {
      setMessage('Fichier de configuration illisible.')
    }
  }

  return (
    <>
      <PageHeader title="Réglages" subtitle="Magasins, sécurité, présentation et sauvegarde du paramétrage." />

      {message && (
        <div className="mb-4">
          <Banner tone="ok">{message}</Banner>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Présentation de la correction">
          <Field
            label="Écriture des cylindres"
            hint="La prescription d’origine est toujours conservée telle qu’elle a été saisie."
          >
            <select
              className="console-field"
              value={preferences.cylinderMode}
              onChange={(e) => void setPreferences({ cylinderMode: e.target.value as CylinderMode })}
            >
              <option value="positif">Cylindre positif (transposition automatique)</option>
              <option value="negatif">Cylindre négatif (transposition automatique)</option>
              <option value="tel_que_prescrit">Tel que prescrit, sans conversion</option>
            </select>
          </Field>
          <p className="mt-3 text-xs leading-relaxed text-console-mute">
            Exemple : −2,00 (−1,50) 20° devient −3,50 (+1,50) 110°. Formule appliquée : nouvelle
            sphère = sphère + cylindre, nouveau cylindre = −cylindre, nouvel axe = axe ± 90° ramené
            entre 1° et 180°.
          </p>
        </Card>

        <Card title="Sécurité">
          <Field
            label="Code d’accès à l’administration"
            hint="Laissez vide pour ne pas verrouiller. Ce code protège prix d’achat, remises et marges."
          >
            <input
              className="console-field num"
              type="password"
              inputMode="numeric"
              value={preferences.adminPin}
              onChange={(e) => void setPreferences({ adminPin: e.target.value })}
            />
          </Field>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={preferences.hideMarginsEverywhere}
              onChange={(e) => void setPreferences({ hideMarginsEverywhere: e.target.checked })}
            />
            <span>
              Masquer les marges partout, y compris en administration
              <span className="block text-xs text-console-mute">
                Utile lorsqu’un collaborateur accède au paramétrage sans devoir voir les marges.
              </span>
            </span>
          </label>
        </Card>

        <Card title="Lecture d’ordonnance">
          <Field
            label="Mode de lecture"
            hint="Aucune valeur n’est jamais reportée sans confirmation de l’opticien."
          >
            <select
              className="console-field"
              value={preferences.ocrProvider}
              onChange={(e) =>
                void setPreferences({ ocrProvider: e.target.value as typeof preferences.ocrProvider })
              }
            >
              <option value="manuel">Import de l’image + saisie manuelle</option>
              <option value="externe">Service de lecture externe</option>
              <option value="aucun">Désactivée</option>
            </select>
          </Field>
          {preferences.ocrProvider === 'externe' && (
            <Field
              label="Adresse du service"
              hint="Un service de lecture est un traitement de données de santé : vérifiez son hébergement."
              className="mt-3"
            >
              <input
                className="console-field"
                placeholder="https://…"
                value={preferences.ocrEndpoint}
                onChange={(e) => void setPreferences({ ocrEndpoint: e.target.value })}
              />
            </Field>
          )}
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={preferences.discardPrescriptionImage}
              onChange={(e) => void setPreferences({ discardPrescriptionImage: e.target.checked })}
            />
            <span>
              Effacer l’image d’ordonnance après validation des valeurs
              <span className="block text-xs text-console-mute">
                Recommandé : l’ordonnance est une donnée de santé.
              </span>
            </span>
          </label>
        </Card>

        <Card
          title="Magasins"
          actions={
            <button
              type="button"
              className="console-btn"
              onClick={() =>
                void setStores([
                  ...stores,
                  {
                    id: `store_${Date.now().toString(36)}`,
                    name: 'Nouveau magasin',
                    accentColor: '#D4AC6A',
                  },
                ])
              }
            >
              Ajouter
            </button>
          }
        >
          <div className="space-y-3">
            {stores.map((s) => (
              <div key={s.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                <input
                  className="console-field"
                  value={s.name}
                  onChange={(e) => patchStore(s.id, { name: e.target.value })}
                />
                <input
                  className="console-field"
                  placeholder="Ville"
                  value={s.city ?? ''}
                  onChange={(e) => patchStore(s.id, { city: e.target.value })}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    checked={activeStoreId === s.id}
                    onChange={() => void setActiveStore(s.id)}
                  />
                  Actif
                </label>
                {stores.length > 1 && (
                  <button
                    type="button"
                    className="console-btn-danger"
                    onClick={() => void setStores(stores.filter((x) => x.id !== s.id))}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card
          title="Sauvegarde du paramétrage"
          description="Exporte remises individuelles, offres, parcours, photos, montures et formes — sans les catalogues fournisseur."
          className="lg:col-span-2"
        >
          {!canSaveFiles() && (
            <div className="mb-3">
              <Banner tone="warn" title="Export indisponible dans cette preview">
                Une page affichée dans un cadre isolé ne peut pas enregistrer de fichier. L’export
                fonctionne dans l’application installée et dans le fichier HTML ouvert localement.
              </Banner>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="console-btn-primary"
              disabled={!canSaveFiles()}
              onClick={() => void exportConfig()}
            >
              Exporter la configuration
            </button>
            <button type="button" className="console-btn" onClick={() => fileRef.current?.click()}>
              Restaurer une configuration
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importConfig(f)
                e.target.value = ''
              }}
            />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-console-mute">
            Les catalogues EDI ne sont pas inclus : ils se réimportent depuis les fichiers
            fournisseur, et votre paramétrage commercial leur est réappliqué automatiquement.
          </p>
        </Card>
      </div>
    </>
  )
}
