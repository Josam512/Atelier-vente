/**
 * Confort et protection.
 *
 * Les traitements et teintes proposes ici sont exactement ceux que le
 * laboratoire autorise sur le verre retenu : ils viennent des associations
 * EDI, et les combinaisons interdites disparaissent au fur et a mesure des
 * choix. C'est la dependance « si tu choisis tel verre, tu peux choisir tel
 * traitement » demandee au depart.
 */

import { useMemo } from 'react'
import { computePrice, formatMoney } from '@/domain/pricing'
import { availableSupplements } from '@/domain/journey'
import { isClientFacing } from '@/domain/prestations'
import { buildTryOnUrl, tintPreviewOf } from '@/domain/tintPreview'
import type { Supplement } from '@/domain/types'
import { useCatalogStore } from '@/state/catalogStore'
import { useSaleStore } from '@/state/saleStore'
import { useSettingsStore } from '@/state/settingsStore'
import { EmptyState, Notice, Pill } from '../shared/primitives'

const GROUPS: Array<{ kind: Supplement['kind']; title: string; blurb: string }> = [
  {
    kind: 'traitement',
    title: 'Traitements',
    blurb: 'Antireflet, protection UV, filtre lumière bleue, antibuée, miroir.',
  },
  {
    kind: 'teinte',
    title: 'Teintes et solaire',
    blurb: 'Teintes du laboratoire, dégradés, photochromiques, polarisants.',
  },
]

export function StageOptions() {
  const slice = useCatalogStore((s) => s.slice)
  const productsById = useCatalogStore((s) => s.productsById)
  const supplementPrice = useCatalogStore((s) => s.supplementPrice)
  const pricing = useSettingsStore((s) => s.pricing)
  const scoped = useSettingsStore((s) => s.scoped)
  const overrides = useSettingsStore((s) => s.overrides)

  const equipment = useSaleStore((s) => s.equipments.find((e) => e.rank === s.activeEquipment))
  const toggleSupplement = useSaleStore((s) => s.toggleSupplement)
  const setSupplements = useSaleStore((s) => s.setSupplements)
  const next = useSaleStore((s) => s.next)

  const product = equipment?.productId ? productsById.get(equipment.productId) : undefined
  const catalog = useMemo(() => (product ? slice(product.labId) : null), [product, slice])

  const groups = useMemo(() => {
    if (!product || !catalog) return []
    return GROUPS.map((g) => ({
      ...g,
      items: availableSupplements(
        catalog,
        {
          labId: product.labId,
          supplementCodes: equipment?.supplementCodes ?? [],
          productId: product.id,
        },
        g.kind,
      )
        // Détourage, prisme, appairage : des lignes de commande au verrier.
        // Elles se déduisent du dossier, le client n'a rien à y décider.
        .filter(isClientFacing)
        .filter((s) => catalog.compatibility.get(product.id)?.has(s.code)),
    })).filter((g) => g.items.length > 0)
  }, [product, catalog, equipment?.supplementCodes])

  /**
   * Teintes à essayer en direct : toutes celles que ce verre accepte, y compris
   * celles qu'une teinte déjà retenue exclut. Deux teintes s'excluent l'une
   * l'autre ; sans cela, l'essayage ne proposerait plus que la teinte choisie,
   * alors qu'il sert justement à les comparer.
   */
  const tryOnTints = useMemo(() => {
    if (!product || !catalog) return []
    const teintes = new Set(catalog.supplements.filter((s) => s.kind === 'teinte').map((s) => s.code))
    return availableSupplements(
      catalog,
      {
        labId: product.labId,
        supplementCodes: (equipment?.supplementCodes ?? []).filter((c) => !teintes.has(c)),
        productId: product.id,
      },
      'teinte',
    )
      .filter(isClientFacing)
      .filter((s) => catalog.compatibility.get(product.id)?.has(s.code))
  }, [product, catalog, equipment?.supplementCodes])

  if (!product) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 sm:py-20">
        <EmptyState
          icon="◌"
          title="Choisissez d’abord un verre"
          message="Les traitements disponibles dépendent du verre retenu : le laboratoire n’autorise pas les mêmes options sur toutes ses références."
        />
      </div>
    )
  }

  /** Options que le client a réellement choisies, prestations exclues. */
  const retenus = useMemo(() => {
    const proposables = new Set(groups.flatMap((g) => g.items.map((i) => i.code)))
    return (equipment?.supplementCodes ?? []).filter((c) => proposables.has(c))
  }, [groups, equipment?.supplementCodes])

  /** Retire les options choisies, sans toucher aux prestations déduites. */
  const clearOptions = () => {
    const restants = (equipment?.supplementCodes ?? []).filter((c) => !retenus.includes(c))
    setSupplements(restants)
    next()
  }

  const priceOf = (s: Supplement) => {
    const listPriceHt = supplementPrice(product.id, s.code) ?? s.defaultPriceHt ?? null
    if (listPriceHt === 0) return 0
    const r = computePrice(
      {
        productId: s.id,
        labId: s.labId,
        category: s.kind === 'teinte' ? 'teinte' : s.kind === 'traitement' ? 'traitement' : 'prestation',
        listPriceHt,
      },
      pricing,
      scoped,
      overrides.get(s.id),
    )
    return r.sellingPriceTtc
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-14">
      <div className="stack-fade">
        <span className="eyebrow">Facultatif</span>
        <h1 className="display-1 mt-3 text-graphite">Confort et protection</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-300">
          Options réellement disponibles sur <span className="text-graphite">{product.commercialName || product.displayName}</span> chez
          ce laboratoire. Les combinaisons impossibles disparaissent automatiquement.
        </p>

        {product.coatingGloss && (
          <div className="mt-5 max-w-3xl">
            <Notice tone="ok" title="Déjà inclus dans ce verre">
              {product.coatingGloss}
              {product.uvNm ? ` · protection UV jusqu’à ${product.uvNm} nm` : ''}
              {product.photochromic ? ' · teinte variable' : ''}
              {product.polarized ? ' · polarisation' : ''}
            </Notice>
          </div>
        )}

        {groups.length === 0 && (
          <div className="mt-8">
            <Notice tone="info">
              Ce verre est livré complet : le laboratoire ne propose aucun supplément additionnel sur
              cette référence.
            </Notice>
          </div>
        )}

        {groups.map((group) => (
          <section key={group.kind} className="mt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="display-2 text-graphite">{group.title}</h2>
                <p className="mt-1 text-sm text-ink-400">{group.blurb}</p>
              </div>
              <span className="num text-2xs text-ink-500">{group.items.length} option(s)</span>
            </div>
            {group.kind === 'teinte' && (
              <TintTryOn
                items={tryOnTints}
                selectedCodes={equipment?.supplementCodes ?? []}
                label={product.commercialName || product.displayName}
              />
            )}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.items.map((s) => {
                const selected = equipment?.supplementCodes.includes(s.code) ?? false
                const price = priceOf(s)
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-selected={selected}
                    onClick={() => toggleSupplement(s.code)}
                    aria-pressed={selected}
                    title={selected ? `Retirer ${s.label}` : `Ajouter ${s.label}`}
                    className="choice-card flex-row items-center justify-between gap-3 p-4"
                  >
                    {/* Une option retenue doit pouvoir se retirer sans deviner
                        qu'un second clic l'enlève : la croix le dit. */}
                    {selected && (
                      <span
                        aria-hidden
                        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full
                                   border border-line-strong bg-ink-950 text-xs text-ink-300
                                   transition-colors hover:border-rust-500 hover:text-rust-500"
                      >
                        ✕
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-graphite">{s.label}</span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {s.photochromic && <Pill>Teinte variable</Pill>}
                        {s.polarized && <Pill>Polarisant</Pill>}
                        {s.blueFilter && <Pill>Lumière bleue</Pill>}
                        {s.mirror && <Pill>Miroir</Pill>}
                        {s.solarCategory ? <Pill>Catégorie {s.solarCategory}</Pill> : null}
                      </span>
                    </span>
                    <span className="num shrink-0 text-right text-sm">
                      {price === 0 ? (
                        <span className="text-jade-500">Inclus</span>
                      ) : (
                        <span className="text-brass-700">{formatMoney(price)}</span>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}

        <div className="mt-12 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" onClick={next}>
            Continuer
          </button>
          {/* « Aucune option » passait à l'étape suivante sans rien retirer :
              ce qui avait été coché restait au devis. */}
          {retenus.length > 0 ? (
            <button type="button" className="btn-quiet" onClick={clearOptions}>
              Tout retirer
            </button>
          ) : (
            <button type="button" className="btn-quiet" onClick={next}>
              Aucune option
            </button>
          )}
          {retenus.length > 0 && (
            <span className="num text-2xs text-ink-500">
              {retenus.length} option(s) retenue(s)
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Essayer les teintes en direct, sur le visage du client.
 *
 * Le client garde sa monture et ses verres de démonstration ; la caméra repère
 * les verres et leur donne la teinte. L'essayage s'ouvre dans un autre onglet :
 * c'est une page à part, qui a besoin de la caméra et d'une connexion. Le choix
 * se fait ensuite ici, sur la carte de la teinte.
 *
 * Seules les teintes dont le libellé dit la couleur sont simulées ; le nombre
 * de celles qui ne le sont pas est annoncé, jamais passé sous silence.
 */
function TintTryOn({
  items,
  selectedCodes,
  label,
}: {
  items: Supplement[]
  selectedCodes: string[]
  label: string
}) {
  const previews = useMemo(
    () => items.map(tintPreviewOf).filter((p): p is NonNullable<typeof p> => p !== null),
    [items],
  )
  if (previews.length === 0) return null
  const selected = previews.find((p) => selectedCodes.includes(p.code))
  const url = buildTryOnUrl(previews, { selectedCode: selected?.code, label })
  const missing = items.length - previews.length
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-ink-850 px-4 py-3">
      <a className="btn-primary" href={url} target="_blank" rel="noopener noreferrer" data-testid="essayer-teintes">
        Essayer les teintes en direct
      </a>
      <p className="min-w-0 flex-1 text-2xs leading-relaxed text-ink-400">
        Le client garde sa monture : la caméra teinte ses verres à l’écran. S’ouvre dans un autre onglet,
        avec une connexion ; l’image ne quitte pas l’appareil. {previews.length} teinte(s) à essayer, en
        couleurs indicatives
        {missing > 0 ? ` ; ${missing} autre(s), dont le nom ne dit pas la couleur, non simulée(s)` : ''}.
      </p>
    </div>
  )
}
