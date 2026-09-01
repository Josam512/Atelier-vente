/**
 * Editeur de parcours.
 *
 * Une etape peut tirer ses options du catalogue EDI, n'apparaitre que sous
 * condition, et restreindre les valeurs autorisees des etapes suivantes.
 * C'est le mecanisme « si le client choisit un progressif premium, alors il
 * ne peut plus choisir que ces indices et ces traitements ».
 */

import { useState } from 'react'
import {
  STEP_SOURCE_LABELS,
  newJourney,
  newStep,
  type Journey,
  type JourneyStep,
  type StepCondition,
  type StepOption,
  type StepSource,
} from '@/domain/journey'
import { SALES_FAMILY_LABELS, type SalesFamily } from '@/domain/classify'
import { useCatalogStore } from '@/state/catalogStore'
import { useCommerceStore } from '@/state/commerceStore'
import {
  DEFAULT_LENS_STEP_ORDER,
  DEFAULT_STAGE_ORDER,
  LENS_STEP_LABELS,
  useSettingsStore,
  type LensStepId,
  type MovableStageId,
} from '@/state/settingsStore'
import { STAGE_LABELS } from '@/state/saleStore'
import { Banner, Card, Field, PageHeader, Tag } from './AdminPrimitives'
import { cx } from '../shared/primitives'

const CONDITION_LABELS: Record<StepCondition['operator'], string> = {
  est: 'est exactement',
  nest_pas: 'n’est pas',
  parmi: 'est parmi',
  renseigne: 'est renseignée',
  vide: 'est vide',
}

export function AdminParcours() {
  const journeys = useCommerceStore((s) => s.journeys)
  const saveJourney = useCommerceStore((s) => s.saveJourney)
  const deleteJourney = useCommerceStore((s) => s.deleteJourney)
  const labs = useCatalogStore((s) => s.labs)

  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = journeys.find((j) => j.id === editingId) ?? null

  const create = async () => {
    const labId = labs[0]?.id ?? 'manuel'
    const journey = newJourney(labId, 'progressif', 'Parcours progressif')
    journey.steps = [
      newStep({ id: 'gamme', title: 'Niveau de gamme', question: 'Quel niveau de confort ?', source: 'gamme', order: 1, layout: 'comparateur' }),
      newStep({ id: 'indice', title: 'Amincissement', question: 'Quelle finesse de verre ?', source: 'indice', order: 2 }),
      newStep({ id: 'traitement', title: 'Traitements', question: 'Quelle protection ?', source: 'traitement', order: 3, multiple: true }),
      newStep({
        id: 'teinte',
        title: 'Teinte solaire',
        question: 'Une teinte solaire ?',
        source: 'teinte',
        order: 4,
        conditions: [{ stepId: 'solaire', operator: 'est', values: ['oui'] }],
      }),
    ]
    await saveJourney(journey)
    setEditingId(journey.id)
  }

  return (
    <>
      <PageHeader
        title="Parcours de vente"
        subtitle="Les étapes montrées au client, leurs sources de données et leurs dépendances."
        actions={
          <button type="button" className="console-btn-primary" onClick={() => void create()}>
            Nouveau parcours
          </button>
        }
      />

      <OrderEditor />

      {journeys.length === 0 && (
        <Banner tone="info" title="Aucun parcours personnalisé">
          Le mode vente fonctionne déjà sans parcours : il déduit les options du catalogue EDI. Créez
          un parcours pour imposer votre propre enchaînement et vos propres dépendances.
        </Banner>
      )}

      <div className="grid gap-5 xl:grid-cols-[300px_1fr]">
        <div className="space-y-3">
          {journeys.map((j) => (
            <button
              key={j.id}
              type="button"
              onClick={() => setEditingId(j.id)}
              className={cx(
                'console-card w-full p-4 text-left transition-colors hover:border-console-accent/40',
                editingId === j.id && 'border-console-accent',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{j.name}</span>
                {j.enabled ? <Tag tone="ok">Actif</Tag> : <Tag>Inactif</Tag>}
              </div>
              <p className="mt-1 text-xs text-console-mute">
                {labs.find((l) => l.id === j.labId)?.name ?? j.labId} · {SALES_FAMILY_LABELS[j.family]} ·{' '}
                {j.steps.length} étape(s)
              </p>
            </button>
          ))}
        </div>

        {editing && (
          <JourneyEditor
            key={editing.id}
            journey={editing}
            labs={labs}
            onSave={saveJourney}
            onDelete={async (id) => {
              await deleteJourney(id)
              setEditingId(null)
            }}
          />
        )}
      </div>
    </>
  )
}

function JourneyEditor({
  journey,
  labs,
  onSave,
  onDelete,
}: {
  journey: Journey
  labs: Array<{ id: string; name: string }>
  onSave: (j: Journey) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<Journey>(journey)
  const media = useCommerceStore((s) => s.media)
  const addMedia = useCommerceStore((s) => s.addMedia)

  const patchStep = (id: string, p: Partial<JourneyStep>) =>
    setDraft({ ...draft, steps: draft.steps.map((s) => (s.id === id ? { ...s, ...p } : s)) })

  const move = (id: string, delta: number) => {
    const sorted = draft.steps.slice().sort((a, b) => a.order - b.order)
    const i = sorted.findIndex((s) => s.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= sorted.length) return
    const reordered = sorted.slice()
    ;[reordered[i], reordered[j]] = [reordered[j], reordered[i]]
    setDraft({ ...draft, steps: reordered.map((s, k) => ({ ...s, order: k + 1 })) })
  }

  return (
    <div className="space-y-4">
      <Card
        title="Parcours"
        actions={
          <>
            <button type="button" className="console-btn-primary" onClick={() => void onSave(draft)}>
              Enregistrer
            </button>
            <button type="button" className="console-btn-danger" onClick={() => void onDelete(draft.id)}>
              Supprimer
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Nom" className="sm:col-span-2">
            <input
              className="console-field"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
          <Field label="Laboratoire">
            <select
              className="console-field"
              value={draft.labId}
              onChange={(e) => setDraft({ ...draft, labId: e.target.value })}
            >
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Famille de vente">
            <select
              className="console-field"
              value={draft.family}
              onChange={(e) => setDraft({ ...draft, family: e.target.value as SalesFamily })}
            >
              {Object.entries(SALES_FAMILY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          Parcours actif en mode vente
        </label>
      </Card>

      <Card
        title="Étapes"
        actions={
          <button
            type="button"
            className="console-btn"
            onClick={() =>
              setDraft({ ...draft, steps: [...draft.steps, newStep({ order: draft.steps.length + 1 })] })
            }
          >
            Ajouter une étape
          </button>
        }
      >
        <div className="space-y-3">
          {draft.steps
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((step) => (
              <div key={step.id} className="rounded-lg border border-console-line p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="num rounded bg-console-bg px-1.5 py-0.5 text-2xs">{step.order}</span>
                    <span className="font-medium">{step.title}</span>
                    {step.conditions.length > 0 && <Tag tone="accent">Conditionnelle</Tag>}
                    {step.multiple && <Tag>Choix multiple</Tag>}
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="console-btn px-2" onClick={() => move(step.id, -1)}>
                      ↑
                    </button>
                    <button type="button" className="console-btn px-2" onClick={() => move(step.id, 1)}>
                      ↓
                    </button>
                    <button
                      type="button"
                      className="console-btn-danger px-2"
                      onClick={() => setDraft({ ...draft, steps: draft.steps.filter((s) => s.id !== step.id) })}
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Titre">
                    <input
                      className="console-field"
                      value={step.title}
                      onChange={(e) => patchStep(step.id, { title: e.target.value })}
                    />
                  </Field>
                  <Field label="Question posée au client" className="sm:col-span-2">
                    <input
                      className="console-field"
                      value={step.question}
                      onChange={(e) => patchStep(step.id, { question: e.target.value })}
                    />
                  </Field>
                  <Field label="Source des options">
                    <select
                      className="console-field"
                      value={step.source}
                      onChange={(e) => patchStep(step.id, { source: e.target.value as StepSource })}
                    >
                      {Object.entries(STEP_SOURCE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Présentation">
                    <select
                      className="console-field"
                      value={step.layout}
                      onChange={(e) => patchStep(step.id, { layout: e.target.value as JourneyStep['layout'] })}
                    >
                      <option value="cartes">Grandes cartes</option>
                      <option value="liste">Liste compacte</option>
                      <option value="comparateur">Comparateur de gammes</option>
                    </select>
                  </Field>
                  <div className="flex items-end gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={step.multiple}
                        onChange={(e) => patchStep(step.id, { multiple: e.target.checked })}
                      />
                      Multiple
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={step.optional}
                        onChange={(e) => patchStep(step.id, { optional: e.target.checked })}
                      />
                      Facultative
                    </label>
                  </div>
                </div>

                <ConditionsEditor
                  step={step}
                  steps={draft.steps}
                  onChange={(conditions) => patchStep(step.id, { conditions })}
                />

                {step.source === 'manuel' && (
                  <ManualOptionsEditor
                    step={step}
                    steps={draft.steps}
                    media={media}
                    onAddMedia={addMedia}
                    onChange={(manualOptions) => patchStep(step.id, { manualOptions })}
                  />
                )}
              </div>
            ))}
        </div>
      </Card>
    </div>
  )
}

function ConditionsEditor({
  step,
  steps,
  onChange,
}: {
  step: JourneyStep
  steps: JourneyStep[]
  onChange: (conditions: StepCondition[]) => void
}) {
  const others = steps.filter((s) => s.id !== step.id)
  return (
    <div className="mt-3 rounded-lg bg-console-bg p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-2xs font-semibold uppercase tracking-[0.1em] text-console-mute">
          SI — n’afficher cette étape que si
        </span>
        <button
          type="button"
          className="console-btn px-2 py-1 text-xs"
          disabled={!others.length}
          onClick={() =>
            onChange([...step.conditions, { stepId: others[0].id, operator: 'renseigne', values: [] }])
          }
        >
          Ajouter une condition
        </button>
      </div>
      {step.conditions.length === 0 && (
        <p className="text-xs text-console-mute">Aucune condition : l’étape est toujours affichée.</p>
      )}
      <div className="space-y-2">
        {step.conditions.map((c, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-console-mute">L’étape</span>
            <select
              className="console-field w-44"
              value={c.stepId}
              onChange={(e) => onChange(step.conditions.map((x, j) => (j === i ? { ...x, stepId: e.target.value } : x)))}
            >
              {others.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <select
              className="console-field w-40"
              value={c.operator}
              onChange={(e) =>
                onChange(
                  step.conditions.map((x, j) =>
                    j === i ? { ...x, operator: e.target.value as StepCondition['operator'] } : x,
                  ),
                )
              }
            >
              {Object.entries(CONDITION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            {c.operator !== 'renseigne' && c.operator !== 'vide' && (
              <input
                className="console-field w-56"
                placeholder="valeurs séparées par une virgule"
                value={c.values.join(', ')}
                onChange={(e) =>
                  onChange(
                    step.conditions.map((x, j) =>
                      j === i
                        ? { ...x, values: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) }
                        : x,
                    ),
                  )
                }
              />
            )}
            <button
              type="button"
              className="text-xs text-rust-600"
              onClick={() => onChange(step.conditions.filter((_, j) => j !== i))}
            >
              Retirer
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function ManualOptionsEditor({
  step,
  steps,
  media,
  onAddMedia,
  onChange,
}: {
  step: JourneyStep
  steps: JourneyStep[]
  media: ReturnType<typeof useCommerceStore.getState>['media']
  onAddMedia: (file: File) => Promise<{ id: string }>
  onChange: (options: StepOption[]) => void
}) {
  const others = steps.filter((s) => s.id !== step.id)

  const patch = (i: number, p: Partial<StepOption>) =>
    onChange(step.manualOptions.map((o, j) => (j === i ? { ...o, ...p } : o)))

  return (
    <div className="mt-3 rounded-lg bg-console-bg p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-2xs font-semibold uppercase tracking-[0.1em] text-console-mute">
          Options — chaque carte est éditable, photo comprise
        </span>
        <button
          type="button"
          className="console-btn px-2 py-1 text-xs"
          onClick={() =>
            onChange([
              ...step.manualOptions,
              {
                id: `opt_${Date.now().toString(36)}`,
                label: 'Nouvelle option',
                value: `valeur_${step.manualOptions.length + 1}`,
                restricts: [],
              },
            ])
          }
        >
          Ajouter une option
        </button>
      </div>

      <div className="space-y-3">
        {step.manualOptions.map((option, i) => (
          <div key={option.id} className="rounded border border-console-line bg-white p-3">
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="Titre client">
                <input className="console-field" value={option.label} onChange={(e) => patch(i, { label: e.target.value })} />
              </Field>
              <Field label="Sous-titre">
                <input
                  className="console-field"
                  value={option.sublabel ?? ''}
                  onChange={(e) => patch(i, { sublabel: e.target.value })}
                />
              </Field>
              <Field label="Argument vendeur" className="sm:col-span-2">
                <input
                  className="console-field"
                  value={option.pitch ?? ''}
                  onChange={(e) => patch(i, { pitch: e.target.value })}
                />
              </Field>
              <Field label="Valeur technique">
                <input className="console-field num" value={option.value} onChange={(e) => patch(i, { value: e.target.value })} />
              </Field>
              <Field label="Prix indicatif TTC">
                <input
                  className="console-field num"
                  inputMode="decimal"
                  placeholder="—"
                  value={option.priceHintTtc ?? ''}
                  onChange={(e) =>
                    patch(i, { priceHintTtc: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                />
              </Field>
              <Field label="Photo">
                <div className="flex gap-1.5">
                  <select
                    className="console-field"
                    value={option.mediaId ?? ''}
                    onChange={(e) => patch(i, { mediaId: e.target.value || undefined })}
                  >
                    <option value="">Aucune</option>
                    {media.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <label className="console-btn cursor-pointer px-2">
                    +
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        if (file) {
                          const asset = await onAddMedia(file)
                          patch(i, { mediaId: asset.id })
                        }
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
              </Field>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={option.recommended ?? false}
                    onChange={(e) => patch(i, { recommended: e.target.checked })}
                  />
                  Mise en avant
                </label>
              </div>
            </div>

            <div className="mt-3 rounded bg-console-bg p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-2xs font-semibold uppercase tracking-[0.1em] text-console-mute">
                  ALORS — restreindre les étapes suivantes
                </span>
                <button
                  type="button"
                  className="console-btn px-2 py-0.5 text-xs"
                  disabled={!others.length}
                  onClick={() =>
                    patch(i, {
                      restricts: [...(option.restricts ?? []), { stepId: others[0].id, allowedValues: [] }],
                    })
                  }
                >
                  Ajouter
                </button>
              </div>
              {(option.restricts ?? []).length === 0 && (
                <p className="text-xs text-console-mute">Aucune restriction : les étapes suivantes restent libres.</p>
              )}
              {(option.restricts ?? []).map((r, k) => (
                <div key={k} className="mt-1.5 flex flex-wrap items-center gap-2">
                  <select
                    className="console-field w-44"
                    value={r.stepId}
                    onChange={(e) =>
                      patch(i, {
                        restricts: (option.restricts ?? []).map((x, j) =>
                          j === k ? { ...x, stepId: e.target.value } : x,
                        ),
                      })
                    }
                  >
                    {others.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-console-mute">limitée à</span>
                  <input
                    className="console-field flex-1"
                    placeholder="1.6, 1.67, 1.74"
                    value={r.allowedValues.join(', ')}
                    onChange={(e) =>
                      patch(i, {
                        restricts: (option.restricts ?? []).map((x, j) =>
                          j === k
                            ? { ...x, allowedValues: e.target.value.split(',').map((v) => v.trim()).filter(Boolean) }
                            : x,
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="text-xs text-rust-600"
                    onClick={() =>
                      patch(i, { restricts: (option.restricts ?? []).filter((_, j) => j !== k) })
                    }
                  >
                    Retirer
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="mt-2 text-xs text-rust-600"
              onClick={() => onChange(step.manualOptions.filter((_, j) => j !== i))}
            >
              Supprimer cette option
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}


/**
 * Ordre du parcours.
 *
 * Tous les opticiens ne vendent pas dans le même ordre : certains partent de
 * l'amincissement, d'autres de la gamme. Rien n'oblige à suivre un déroulé
 * imposé, et le mode vente s'aligne immédiatement.
 */
function OrderEditor() {
  const preferences = useSettingsStore((s) => s.preferences)
  const setPreferences = useSettingsStore((s) => s.setPreferences)

  const move = <T,>(list: T[], index: number, delta: number): T[] => {
    const target = index + delta
    if (target < 0 || target >= list.length) return list
    const copy = list.slice()
    ;[copy[index], copy[target]] = [copy[target], copy[index]]
    return copy
  }

  const row = (
    label: string,
    hint: string,
    index: number,
    length: number,
    onMove: (delta: number) => void,
  ) => (
    <li
      key={label}
      className="flex items-center justify-between gap-3 rounded-lg border border-console-line bg-white px-3 py-2"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className="num shrink-0 rounded bg-console-bg px-1.5 py-0.5 text-2xs">{index + 1}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{label}</span>
          <span className="block truncate text-2xs text-console-mute">{hint}</span>
        </span>
      </span>
      <span className="flex shrink-0 gap-1">
        <button
          type="button"
          className="console-btn px-2"
          disabled={index === 0}
          aria-label={`Monter ${label}`}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="console-btn px-2"
          disabled={index === length - 1}
          aria-label={`Descendre ${label}`}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
      </span>
    </li>
  )

  return (
    <div className="mb-5 grid gap-5 lg:grid-cols-2">
      <Card
        title="Ordre des étapes du dossier"
        description="L’accueil ouvre et le récapitulatif ferme. Tout ce qui est entre les deux se réordonne."
        actions={
          <button
            type="button"
            className="console-btn"
            onClick={() => void setPreferences({ stageOrder: [...DEFAULT_STAGE_ORDER] })}
          >
            Ordre d’origine
          </button>
        }
      >
        <ul className="space-y-1.5">
          {preferences.stageOrder.map((id, i) =>
            row(
              STAGE_LABELS[id].label,
              STAGE_LABELS[id].optional ? 'Facultative' : 'Nécessaire',
              i,
              preferences.stageOrder.length,
              (delta) =>
                void setPreferences({
                  stageOrder: move(preferences.stageOrder, i, delta) as MovableStageId[],
                }),
            ),
          )}
        </ul>
      </Card>

      <Card
        title="Ordre du choix des verres"
        description="Une question par écran. Commencer par l’amincissement puis la gamme fonctionne comme l’inverse : chaque question calcule ses réponses à partir de celles déjà données."
        actions={
          <button
            type="button"
            className="console-btn"
            onClick={() => void setPreferences({ lensStepOrder: [...DEFAULT_LENS_STEP_ORDER] })}
          >
            Ordre d’origine
          </button>
        }
      >
        <ul className="space-y-1.5">
          {preferences.lensStepOrder.map((id, i) =>
            row(
              LENS_STEP_LABELS[id],
              id === 'gamme' ? 'Gammes du laboratoire' : 'Une question par écran',
              i,
              preferences.lensStepOrder.length,
              (delta) =>
                void setPreferences({
                  lensStepOrder: move(preferences.lensStepOrder, i, delta) as LensStepId[],
                }),
            ),
          )}
        </ul>
      </Card>
    </div>
  )
}
