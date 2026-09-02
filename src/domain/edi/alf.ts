/**
 * Parseur ALF / CV — le format d'echange des verriers francais.
 *
 * Structure de fichier observee sur le catalogue Shamir joint au projet
 * (`ALF_STD_FR.CV`, 343 416 lignes, 12 142 references) :
 *
 *   00;0;...            entete fournisseur (raison sociale, devise, validite)
 *   01;NN;...           declaration des sections presentes dans le fichier
 *   10;01;CODE;...      fiche verre  : design, indice, matiere, Abbe, UV, teinte
 *   11;01;CODE;...      plage de puissance disponible par gamme et diametre
 *   12;01;CODE;...      TARIF HT par gamme, diametre et zone de puissance
 *   15;03;CODE;...      fiche supplement : traitement, teinte, prestation
 *   16;03;A;B;...       incompatibilite symetrique entre deux supplements
 *   19;02;SUP;CODE;...  association supplement <-> verre, avec sa majoration HT
 *   90;04;...           totaux de controle
 *
 * Le tarif verre vit donc dans l'enregistrement 12, pas dans la fiche produit :
 * c'est pour cela qu'une lecture naive de la fiche 10 conclut a tort que le
 * catalogue ne contient aucun prix.
 */

import type {
  ImportReport,
  Lab,
  LensDesign,
  LensMaterial,
  LensProduct,
  PowerRange,
  PriceZone,
  Supplement,
  SupplementExclusion,
  SupplementKind,
} from '../types'

export interface AlfParseResult {
  lab: Lab
  products: LensProduct[]
  supplements: Supplement[]
  exclusions: SupplementExclusion[]
  report: Omit<ImportReport, 'id' | 'importedAt' | 'preserved'>
}

export interface ParseProgress {
  phase: 'lecture' | 'analyse' | 'normalisation' | 'termine'
  processed: number
  total: number
  message: string
}

/** Code design de la fiche verre (champ 11). */
const DESIGN_BY_CODE: Record<string, LensDesign> = {
  '0': 'afocal',
  '1': 'unifocal',
  '2': 'bifocal',
  '4': 'progressif',
  '5': 'degressif',
}

/** Code matiere de la fiche verre (champ 14), croise avec le champ 13 A/B. */
const MATERIAL_BY_CODE: Record<string, LensMaterial> = {
  '1': 'organique',
  '2': 'polycarbonate',
  '3': 'trivex',
  '0': 'mineral',
}

/** Famille de supplement (champ 11 de la fiche 15). */
const SUPPLEMENT_KIND: Record<string, SupplementKind> = {
  '01': 'prestation',
  '04': 'teinte',
  '05': 'traitement',
}

/**
 * Traitements identifiables dans les libelles fournisseur.
 *
 * `label` n'est qu'une glose destinee a expliquer le sigle au porteur : le nom
 * affiche reste celui du catalogue, lu dans la table des supplements du
 * laboratoire (« HMC », « Glacier+ UV »). On n'invente jamais le nom d'un
 * produit qu'on vend.
 */
const COATINGS: Array<{ re: RegExp; code: string; label: string; tier: number }> = [
  { re: /\bglacier\s*blue\s*shield|\bbls\b/i, code: 'BLS', label: 'Antireflet premium + filtre lumière bleue', tier: 3 },
  { re: /\bblue\s*zero\b|\bblz\b/i, code: 'BLZ', label: 'Filtre lumière bleue', tier: 3 },
  { re: /\bglacier\s*achromatic|\bach\b/i, code: 'ACH', label: 'Antireflet achromatique', tier: 3 },
  { re: /\bgla\+\s*uv\b|\bglacier\+\s*uv\b|\bguv\b/i, code: 'GUV', label: 'Antireflet premium + protection UV', tier: 3 },
  { re: /\bgla\+|\bglacier\+/i, code: 'GL+', label: 'Antireflet premium', tier: 3 },
  { re: /\bglacier\s*sun|\bsun\b/i, code: 'SUN', label: 'Antireflet solaire', tier: 2 },
  { re: /\bglacier\s*expression|\bglx\b/i, code: 'GLX', label: 'Antireflet expression', tier: 3 },
  { re: /\bglacier\s*m\b|\bglm\b/i, code: 'GLM', label: 'Antireflet Glacier M', tier: 2 },
  { re: /\bafog|antifog/i, code: 'AFG', label: 'Antireflet antibuée', tier: 3 },
  { re: /\bhmc\b/i, code: 'HMC', label: 'Antireflet standard', tier: 2 },
  { re: /\bmulti\s*coat|\bmc\b/i, code: 'MC', label: 'Antireflet multicouche', tier: 2 },
  { re: /\bhc\b/i, code: 'HC', label: 'Durci', tier: 1 },
]

const PHOTOCHROMIC_RE =
  /transition|trans\s*xt|tgen\d|photochrom|xtractive|varcol|\bpho\b|teinte variable/i
const POLARIZED_RE = /\bpola\b|polaris|\bxtp\b/i
const MIRROR_RE = /miroir|mirror|flash\s+(silver|gold|blue|green|red)/i
const BLUE_RE = /blue\s*zero|blue\s*shield|lumi[èe]re bleue|\bblz\b|\bbls\b/i

const OFFICE_RE =
  /\boffice\b|workspace|computer|mi-distance|proximit|d[ée]gressif|bureau|\bduo\b/i

const TINT_RE =
  /\b(brun|gris smoke|gris|vert|jaune|india|orient|caraibes|caraïbes|madagascar|sahara|degrade|dégradé|smoke|melanine|orange|rose)\b/i

const num = (v: string | undefined): number | undefined => {
  if (v == null || v === '') return undefined
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

/** "70.75" designe la plage 70 a 75 mm, "75" un diametre unique. */
function parseDiameter(raw: string): { min?: number; max?: number } {
  if (!raw) return {}
  const m = raw.match(/^(\d+)\.(\d+)$/)
  if (m && m[1].length >= 2 && m[2].length >= 2) {
    return { min: Number(m[1]), max: Number(m[2]) }
  }
  const single = num(raw)
  return single == null ? {} : { min: single, max: single }
}

function detectCoating(name: string): { code?: string; label?: string; tier: number } {
  for (const c of COATINGS) {
    if (c.re.test(name)) return { code: c.code, label: c.label, tier: c.tier }
  }
  return { tier: 0 }
}

/**
 * Nom commercial complet.
 *
 * Le libelle court du fournisseur est abrege pour tenir dans les logiciels de
 * commande ("Att3 Sport18 1.5 Trans XT Gris HMC"). Le premier segment de la
 * description porte en revanche le nom complet ("Attitude III Sport18 1.5
 * Trans XT Gris HMC") — sauf quand ce segment est une phrase marketing
 * generique, qui commence alors par "Verre ...".
 */
function detectCommercialName(rawName: string, description?: string): string {
  const head = description?.split(',')[0]?.trim()
  if (head && head.length > 3 && !/^verre\s/i.test(head)) return head
  return rawName
}

/**
 * Jetons qui designent une declinaison, jamais une gamme.
 *
 * Un verrier nomme ses references en accolant a la gamme sa matiere, son
 * traitement, sa photochromie, sa polarisation et sa teinte : « Attitude III
 * Fashion18 Poly Transitions Gen8 Brun HC ». Couper au premier de ces jetons
 * rend la gamme — « Attitude III Fashion18 » — et evite de presenter au client
 * trois mille pseudo-gammes d'une seule reference.
 */
const VARIANT_TOKENS = [
  // Matiere
  'poly', 'polycarbonate', 'trivex', 'pc', 'mineral', 'organique', 'nxt',
  // Traitement
  'hc', 'hmc', 'mc', 'gla+', 'glacier+', 'glacier', 'glaciersun', 'gla', 'guv',
  'afoghc', 'afoggl+', 'afogsun', 'afog', 'antifog', 'blue', 'bluezero', 'bls',
  'blz', 'ach', 'achromatic', 'glx', 'glm', 'expression', 'internal', 'd+ar',
  'sun', 'uv', 'ir', 'infrarouge', 'shield',
  // Photochromie
  'transitions', 'trans', 'tgen8', 'tgen', 'xt', 'photov', 'photo', 'xtractive',
  'varcol', 'gen8',
  // Polarisation
  'pola', 'polarisant', 'polarise', 'xtp',
  // Teintes et finitions
  'color', 'brun', 'gris', 'vert', 'jaune', 'yellow', 'orange', 'rose', 'bleu',
  'blue', 'smoke', 'melanine', 'degrade', 'miroir', 'mirror', 'flash', 'power',
  'india', 'orient', 'caraibes', 'madagascar', 'sahara', 'silver', 'gold',
  'green', 'red', 'argent', 'or',
]

const VARIANT_SET = new Set(VARIANT_TOKENS)

const normalizeToken = (token: string): string =>
  token
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[(),]/g, '')

/**
 * Gamme commerciale : le nom complet, coupe des l'indice ou le premier jeton
 * de declinaison. On garde toujours au moins le premier mot, pour ne jamais
 * produire de gamme vide.
 */
function detectFamily(commercialName: string): string {
  const words = commercialName.split(/\s+/).filter(Boolean)
  const kept: string[] = []
  for (const word of words) {
    // L'indice ouvre systematiquement la partie declinaison.
    if (/^\d\.\d+$/.test(word)) break
    const token = normalizeToken(word)
    // Certains traitements sont ecrits colles : « GlacierBlue », « AFogGl+ ».
    const isVariant =
      VARIANT_SET.has(token) ||
      /^(glacier|afog|photo|trans|pola|blue|xtractive)/.test(token) ||
      // Une categorie solaire isolee — « 3 » dans « Brun 3 (C) » — n'est pas une gamme.
      /^[0-4]$/.test(token)
    if (kept.length > 0 && isVariant) break
    kept.push(word)
  }
  return (kept.length ? kept.join(' ') : words[0] ?? commercialName).trim()
}

function detectTint(name: string): string | undefined {
  const m = name.match(TINT_RE)
  return m ? m[0] : undefined
}

/**
 * Libelle client : on ne montre jamais SAT822 ni "Att3 Fashion18 1.6 AFogGl+".
 * On reconstruit une phrase que le porteur comprend.
 */
export const DESIGN_LABELS: Record<LensDesign, string> = {
  afocal: 'Verre sans correction',
  unifocal: 'Unifocal',
  bifocal: 'Double foyer',
  progressif: 'Progressif',
  degressif: 'Dégressif bureau',
}

export function buildDisplayName(p: {
  design: LensDesign
  family?: string
  index?: number
  coatingGloss?: string
  photochromic: boolean
  polarized: boolean
  tintLabel?: string
}): string {
  const technical: string[] = [DESIGN_LABELS[p.design]]
  if (p.index) technical.push(p.index.toFixed(2).replace(/0$/, '').replace(/\.$/, ''))
  if (p.photochromic) technical.push('photochromique')
  if (p.polarized) technical.push('polarisé')
  else if (p.tintLabel) technical.push(`teinte ${p.tintLabel.toLowerCase()}`)
  if (p.coatingGloss) technical.push(`· ${p.coatingGloss.toLowerCase()}`)
  const label = technical.join(' ')
  // La gamme d'abord : c'est elle qui distingue deux verres par ailleurs
  // identiques sur le papier.
  return p.family ? `${p.family} — ${label}` : label
}

interface Draft {
  fields: string[]
  zones: PriceZone[]
  ranges: PowerRange[]
  /** code supplement -> majoration HT pour ce verre. */
  supplements: Map<string, number>
  gammes: Set<string>
  fabrication?: 'stock' | 'rx'
}

export interface AlfParseOptions {
  labId?: string
  labName?: string
  fileName?: string
  fileSize?: number
  onProgress?: (p: ParseProgress) => void
}

/**
 * Analyse un catalogue ALF complet. Concu pour tourner dans un Web Worker :
 * une seule passe sur les lignes, pas de regex globale sur le fichier entier.
 */
export function parseAlfCatalog(text: string, options: AlfParseOptions = {}): AlfParseResult {
  const started = Date.now()
  const onProgress = options.onProgress
  const lines = text.split(/\r?\n/)
  const total = lines.length

  let labName = options.labName ?? ''
  let currency = 'EUR'
  const ediHeader: Record<string, string> = {}

  const drafts = new Map<string, Draft>()
  const supplementRows = new Map<string, string[]>()
  const exclusionPairs = new Set<string>()
  const supplementPrices = new Map<string, number[]>()
  let associations = 0
  let skippedLines = 0

  onProgress?.({ phase: 'lecture', processed: 0, total, message: 'Lecture du catalogue' })

  for (let i = 0; i < total; i++) {
    const line = lines[i]
    if (!line) continue
    if (onProgress && i % 20000 === 0) {
      onProgress({ phase: 'analyse', processed: i, total, message: 'Analyse des enregistrements' })
    }
    const f = line.split(';')
    const rec = f[0]

    if (rec === '00') {
      labName = options.labName || f[4] || labName
      currency = f[32] || f[f.length - 1] || 'EUR'
      ediHeader.version = f[2] ?? ''
      ediHeader.emetteur = f[4] ?? ''
      ediHeader.tarif = f[12] ?? ''
      ediHeader.genere = f[6] ?? ''
      ediHeader.valideDu = f[9] ?? ''
      ediHeader.valideAu = f[10] ?? ''
      continue
    }
    if (rec === '01' || rec === '90') continue

    const code = f[2]
    if (!code) {
      skippedLines++
      continue
    }

    if (rec === '10' && f[1] === '01') {
      const d = drafts.get(code)
      if (d) d.fields = f
      else drafts.set(code, { fields: f, zones: [], ranges: [], supplements: new Map(), gammes: new Set() })
      continue
    }

    if (rec === '11' && f[1] === '01') {
      const d = ensureDraft(drafts, code)
      const diam = parseDiameter(f[5] ?? '')
      d.ranges.push({
        gamme: f[4] ?? '',
        diameter: f[5] ?? '',
        sphereMin: num(f[17]),
        sphereMax: num(f[19]),
        cylinderMax: num(f[21]),
        additionMin: num(f[25]),
        additionMax: num(f[26]),
        step: num(f[23]),
      })
      d.gammes.add(f[4] ?? '')
      if (f[3] === '1') d.fabrication = 'stock'
      else if (f[3] === '2' && d.fabrication !== 'stock') d.fabrication = 'rx'
      void diam
      continue
    }

    if (rec === '12' && f[1] === '01') {
      const priceHt = num(f[12])
      if (priceHt == null) {
        skippedLines++
        continue
      }
      const d = ensureDraft(drafts, code)
      const diam = parseDiameter(f[5] ?? '')
      d.zones.push({
        diameter: f[5] ?? '',
        diameterMin: diam.min,
        diameterMax: diam.max,
        sphereMin: num(f[6]),
        sphereMax: num(f[10]),
        cylinderMin: num(f[7]),
        cylinderMax: num(f[11]),
        priceHt,
      })
      d.gammes.add(f[4] ?? '')
      if (f[3] === '1') d.fabrication = 'stock'
      else if (f[3] === '2' && d.fabrication !== 'stock') d.fabrication = 'rx'
      continue
    }

    if (rec === '15' && f[1] === '03') {
      supplementRows.set(code, f)
      continue
    }

    if (rec === '16' && f[1] === '03') {
      const a = f[2]
      const b = f[3]
      if (a && b) exclusionPairs.add(a < b ? `${a}|${b}` : `${b}|${a}`)
      continue
    }

    if (rec === '19' && f[1] === '02') {
      const supCode = f[2]
      const productCode = f[3]
      if (!supCode || !productCode) {
        skippedLines++
        continue
      }
      const d = ensureDraft(drafts, productCode)
      const price = num(f[20]) ?? 0
      d.supplements.set(supCode, price)
      associations++
      const bucket = supplementPrices.get(supCode)
      if (bucket) bucket.push(price)
      else supplementPrices.set(supCode, [price])
      continue
    }

    skippedLines++
  }

  const labId = options.labId ?? slug(labName || options.fileName || 'laboratoire')
  onProgress?.({ phase: 'normalisation', processed: total, total, message: 'Normalisation des références' })

  const products: LensProduct[] = []
  let zoneCount = 0
  let rangeCount = 0

  for (const [code, d] of drafts) {
    const f = d.fields
    if (!f.length) continue
    const rawName = f[9] || code
    const description = f[46] || undefined
    const commercialName = detectCommercialName(rawName, description)
    const family = detectFamily(commercialName)
    const haystack = `${rawName} ${description ?? ''}`

    const design = DESIGN_BY_CODE[f[11]] ?? (f[11] === '5' ? 'degressif' : 'unifocal')
    const material: LensMaterial =
      f[13] === 'A' ? 'mineral' : (MATERIAL_BY_CODE[f[14]] ?? 'inconnu')
    const coating = detectCoating(rawName)
    const photochromic = PHOTOCHROMIC_RE.test(haystack)
    const polarized = POLARIZED_RE.test(haystack)
    const solarCategory = num(f[45])
    const tintLabel = solarCategory ? detectTint(rawName) : undefined
    const index = num(f[18])

    const prices = d.zones.map((z) => z.priceHt).filter((p) => p > 0)
    prices.sort((a, b) => a - b)
    const listPriceHt = prices.length ? median(prices) : undefined

    const product: LensProduct = {
      id: `${labId}:${code}`,
      labId,
      supplierCode: code,
      rawName,
      commercialName,
      displayName: buildDisplayName({
        design,
        family,
        index,
        coatingGloss: coating.label,
        photochromic,
        polarized,
        tintLabel,
      }),
      description,
      design,
      fabrication: d.fabrication ?? (design === 'afocal' ? 'stock' : 'rx'),
      gamme: [...d.gammes].filter(Boolean)[0],
      family,
      index,
      realIndex: num(f[19]),
      material,
      abbe: num(f[24]),
      density: num(f[20]),
      uvNm: num(f[21]),
      photochromic,
      polarized,
      blueFilter: BLUE_RE.test(haystack),
      solarCategory,
      tintLabel,
      mirror: MIRROR_RE.test(rawName),
      coatingCode: coating.code,
      coatingGloss: coating.label,
      minFittingHeight: design === 'unifocal' || design === 'afocal' ? undefined : num(f[43]),
      corridor: design === 'progressif' || design === 'degressif' ? num(f[34]) : undefined,
      officeUse: design === 'degressif' || OFFICE_RE.test(haystack),
      sunUse: (solarCategory ?? 0) >= 1 || polarized || photochromic,
      priceZones: d.zones,
      powerRanges: d.ranges,
      listPriceHt,
      listPriceMinHt: prices.length ? prices[0] : undefined,
      listPriceMaxHt: prices.length ? prices[prices.length - 1] : undefined,
      supplementCodes: [...d.supplements.keys()],
      supplementPrices: Object.fromEntries(d.supplements),
      validFrom: f[5] || undefined,
      validTo: f[6] || undefined,
      active: f[3] !== '0',
      source: 'edi',
    }
    zoneCount += d.zones.length
    rangeCount += d.ranges.length
    products.push(product)
  }

  const supplements: Supplement[] = []
  for (const [code, f] of supplementRows) {
    const label = f[8] || code
    const family = f[11] ?? ''
    // Un prix a zero est une information : le traitement est deja inclus dans la
    // reference verre, il ne se facture pas en supplement. On le conserve.
    const bucket = (supplementPrices.get(code) ?? []).slice().sort((a, b) => a - b)
    supplements.push({
      id: `${labId}:${code}`,
      labId,
      code,
      label,
      kind: SUPPLEMENT_KIND[family] ?? 'autre',
      ediFamily: family,
      photochromic: f[30] === '1' || PHOTOCHROMIC_RE.test(label),
      blueFilter: f[27] === '1' || BLUE_RE.test(label),
      polarized: POLARIZED_RE.test(label),
      mirror: MIRROR_RE.test(label),
      gradient: /degrade|dégradé/i.test(label),
      solarCategory: num(f[44]),
      defaultPriceHt: bucket.length ? mode(bucket) : undefined,
      priceMinHt: bucket.length ? bucket[0] : undefined,
      priceMaxHt: bucket.length ? bucket[bucket.length - 1] : undefined,
      source: 'edi',
      active: true,
    })
  }

  const exclusions: SupplementExclusion[] = [...exclusionPairs].map((pair) => {
    const [a, b] = pair.split('|')
    return { id: `${labId}:${pair}`, labId, a, b }
  })

  const lab: Lab = {
    id: labId,
    name: labName || options.fileName || 'Laboratoire',
    createdAt: Date.now(),
    source: 'edi',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR',
    ediHeader,
  }

  const warnings: string[] = []
  const noPrice = products.filter((p) => p.listPriceHt == null).length
  if (noPrice) {
    warnings.push(
      `${noPrice} référence(s) sans tarif fournisseur dans ce fichier. Elles apparaissent avec un prix « non renseigné » : saisissez-le dans Produits & prix, aucun tarif n'est inventé.`,
    )
  }
  if (!supplements.length) {
    warnings.push('Aucun supplément déclaré dans ce fichier : les traitements devront être créés à la main.')
  }

  onProgress?.({ phase: 'termine', processed: total, total, message: 'Import terminé' })

  return {
    lab,
    products,
    supplements,
    exclusions,
    report: {
      labId,
      labName: lab.name,
      fileName: options.fileName ?? '',
      fileSize: options.fileSize ?? text.length,
      format: 'ALF / CV',
      durationMs: Date.now() - started,
      counts: {
        products: products.length,
        priceZones: zoneCount,
        powerRanges: rangeCount,
        supplements: supplements.length,
        associations,
        exclusions: exclusions.length,
        skippedLines,
      },
      warnings,
    },
  }
}

function ensureDraft(map: Map<string, Draft>, code: string): Draft {
  let d = map.get(code)
  if (!d) {
    d = { fields: [], zones: [], ranges: [], supplements: new Map(), gammes: new Set() }
    map.set(code, d)
  }
  return d
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100
}

function mode(values: number[]): number {
  const counts = new Map<number, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best = values[0]
  let bestCount = 0
  for (const [v, c] of counts) {
    if (c > bestCount) {
      best = v
      bestCount = c
    }
  }
  return best
}

export function slug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'lab'
}

/** Detection de format, pour router vers le bon adaptateur d'import. */
export function detectEdiFormat(sample: string): 'alf' | 'csv' | 'inconnu' {
  const firstLines = sample.slice(0, 4000).split(/\r?\n/).slice(0, 20)
  if (firstLines.some((l) => /^(00|10|11|12|15|19);/.test(l))) return 'alf'
  if (firstLines.some((l) => l.includes(';') || l.includes(','))) return 'csv'
  return 'inconnu'
}
