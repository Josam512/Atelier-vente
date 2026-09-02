/**
 * Modele verrier universel.
 *
 * Toute donnee fournisseur (EDI) est normalisee vers ces types. Les reglages
 * commerciaux du magasin vivent dans des tables separees, indexees par
 * `productId`, pour qu'un reimport de catalogue n'ecrase jamais le travail
 * de l'opticien.
 */

export type LensDesign =
  | 'afocal'
  | 'unifocal'
  | 'bifocal'
  | 'progressif'
  | 'degressif'

export type LensMaterial =
  | 'organique'
  | 'polycarbonate'
  | 'trivex'
  | 'mineral'
  | 'inconnu'

export type Fabrication = 'stock' | 'rx'

/** Niveau commercial affiche au client. */
export type Tier = 'essentiel' | 'confort' | 'premium'

export interface Lab {
  id: string
  name: string
  /** Couleur d'accent utilisee dans les parcours de ce laboratoire. */
  color?: string
  logoMediaId?: string
  createdAt: number
  /** Origine des donnees : import EDI ou saisie manuelle. */
  source: 'edi' | 'manual'
  currency: string
  /** Metadonnees de l'entete du fichier EDI. */
  ediHeader?: Record<string, string>
}

/** Une zone tarifaire : le prix depend de la puissance et du diametre. */
export interface PriceZone {
  /** Diametre ou plage de diametres declaree par le fournisseur (ex "70.75"). */
  diameter: string
  diameterMin?: number
  diameterMax?: number
  sphereMin?: number
  sphereMax?: number
  cylinderMin?: number
  cylinderMax?: number
  /** Prix tarif HT du verre pour cette zone. */
  priceHt: number
}

/** Plage de puissance disponible pour une gamme/diametre. */
export interface PowerRange {
  gamme: string
  diameter: string
  sphereMin?: number
  sphereMax?: number
  cylinderMax?: number
  additionMin?: number
  additionMax?: number
  step?: number
}

export interface LensProduct {
  /** `${labId}:${supplierCode}` */
  id: string
  labId: string
  supplierCode: string
  /** Libelle fournisseur brut. */
  rawName: string
  /** Libelle client, lisible, genere par le normaliseur puis editable. */
  displayName: string
  /** Nom commercial complet du verrier, ex "Attitude III Sport18 1.5 Trans XT Gris HMC". */
  commercialName: string
  /** Argumentaire fournisseur (souvent tres riche dans l'EDI). */
  description?: string

  design: LensDesign
  fabrication: Fabrication
  /** Nom de gamme fournisseur, ex "Rx Shamir", "Stock Shamir". */
  gamme?: string
  /** Gamme commerciale, ex "Attitude III Sport18". C'est ce que le client choisit. */
  family?: string

  index?: number
  realIndex?: number
  material: LensMaterial
  abbe?: number
  density?: number
  /** Protection UV en nanometres. */
  uvNm?: number

  photochromic: boolean
  polarized: boolean
  blueFilter: boolean
  /** Categorie solaire 0-4, 0 = verre clair. */
  solarCategory?: number
  tintLabel?: string
  mirror: boolean
  /** Code de traitement deduit du libelle, ex "GUV". */
  coatingCode?: string
  /**
   * Glose maison expliquant le sigle ("Antireflet premium + protection UV").
   * Jamais affichee seule : le nom vendu est celui du catalogue, pris dans la
   * table des supplements du laboratoire.
   */
  coatingGloss?: string

  /** Hauteur de montage minimale (multifocaux). */
  minFittingHeight?: number
  /** Longueur de progression, progressifs et degressifs. */
  corridor?: number

  /** Verre a usage bureau / proximite, meme lorsque l'EDI le classe progressif. */
  officeUse: boolean
  /** Verre a vocation solaire : teinte, polarise ou photochromique fonce. */
  sunUse: boolean

  priceZones: PriceZone[]
  powerRanges: PowerRange[]
  /** Prix tarif HT de reference (zone la plus courante). */
  listPriceHt?: number
  listPriceMinHt?: number
  listPriceMaxHt?: number

  /** Codes des supplements compatibles (issus des associations EDI). */
  supplementCodes: string[]
  /**
   * Majoration HT du fournisseur pour ce verre, par code de supplement.
   * Portee par la fiche produit plutot que par une table d'associations : un
   * catalogue verrier compte des centaines de milliers d'associations, et les
   * stocker une par une rendrait import et demarrage beaucoup trop lents.
   * Un montant a zero signifie « inclus », pas « inconnu ».
   */
  supplementPrices: Record<string, number>

  validFrom?: string
  validTo?: string
  active: boolean
  source: 'edi' | 'manual'
}

export type SupplementKind =
  | 'traitement'
  | 'teinte'
  | 'prestation'
  | 'autre'

export interface Supplement {
  id: string
  labId: string
  code: string
  label: string
  kind: SupplementKind
  /** Code de famille EDI brut ("01" prestation, "04" teinte, "05" traitement). */
  ediFamily?: string
  photochromic: boolean
  blueFilter: boolean
  polarized: boolean
  mirror: boolean
  gradient: boolean
  solarCategory?: number
  /** Prix HT le plus frequent parmi les associations produit. */
  defaultPriceHt?: number
  priceMinHt?: number
  priceMaxHt?: number
  source: 'edi' | 'manual'
  active: boolean
}

/** Paire de supplements incompatibles (relation symetrique). */
export interface SupplementExclusion {
  id: string
  labId: string
  a: string
  b: string
}

export interface ImportReport {
  id: string
  labId: string
  labName: string
  fileName: string
  fileSize: number
  format: string
  importedAt: number
  durationMs: number
  counts: {
    products: number
    priceZones: number
    powerRanges: number
    supplements: number
    associations: number
    exclusions: number
    skippedLines: number
  }
  /** Reglages commerciaux preserves lors de ce reimport. */
  preserved: number
  warnings: string[]
}
