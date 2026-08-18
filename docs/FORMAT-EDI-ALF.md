# Le format ALF / CV décodé

Format d'échange des verriers français. Ce document décrit la structure
telle qu'elle a été relevée sur le catalogue `ALF_STD_FR.CV` de Shamir France
(version `V11R18`, tarif 2022, 343 417 lignes, 12 142 références) et vérifiée
par recoupement statistique sur l'ensemble du fichier.

Encodage ISO-8859-1, fins de ligne CRLF, champs séparés par `;`.
Chaque ligne commence par un couple `type;section`.

## Types d'enregistrement

| Type | Section | Nombre | Contenu |
| --- | --- | --- | --- |
| `00` | `0` | 1 | En-tête fournisseur |
| `01` | `01`–`04` | 4 | Déclaration des sections présentes |
| `10` | `01` | 12 142 | Fiche verre |
| `11` | `01` | 42 356 | Plage de puissance disponible |
| `12` | `01` | 33 673 | **Tarif HT** |
| `15` | `03` | 131 | Fiche supplément |
| `16` | `03` | 6 638 | Incompatibilité entre suppléments |
| `19` | `02` | 248 448 | Association verre / supplément |
| `90` | `04` | 23 | Totaux de contrôle |

## Le piège des tarifs

Le prix du verre **n'est pas dans la fiche produit**. Il vit dans
l'enregistrement `12`, au champ 12, et dépend du diamètre et de la zone de
puissance. Une lecture de la seule fiche `10` conclut donc à tort que le
catalogue ne contient aucun tarif.

Ordres de grandeur constatés sur le fichier Shamir, cohérents avec le marché :

| Design | Médiane HT | Maximum HT |
| --- | --- | --- |
| Afocal | 2,00 € | 8,30 € |
| Unifocal | 81 € | 176 € |
| Double foyer | 126 € | 192 € |
| Dégressif / bureau | 87 € | 116 € |
| Progressif | 164 € | 327 € |

## `00` — en-tête fournisseur

| Champ | Contenu |
| --- | --- |
| 2 | Version du format, ex `V11R18` |
| 4 | Raison sociale de l'émetteur |
| 6 | Horodatage de génération |
| 9 / 10 | Début et fin de validité du tarif |
| 12 | Libellé du tarif |
| dernier | Devise |

## `10` — fiche verre

| Champ | Contenu | Valeurs observées |
| --- | --- | --- |
| 2 | Code produit | clé unique |
| 3 | Statut | `1` actif, `0` inactif |
| 5 / 6 | Validité début / fin | |
| 9 | Libellé court fournisseur | abrégé, ex `Att3 Sport18 1.5 Trans XT Gris HMC` |
| 11 | **Géométrie** | `0` afocal · `1` unifocal · `2` double foyer · `4` progressif · `5` dégressif |
| 13 | Nature | `A` minéral · `B` organique |
| 14 | **Matière** | `0` minéral · `1` organique · `2` polycarbonate · `3` Trivex |
| 18 | Indice commercial | 1.5 · 1.53 · 1.56 · 1.59 · 1.6 · 1.67 · 1.74 · 1.8 |
| 19 | Indice réel (nD) | ex 1.498, 1.665 |
| 20 | Densité | ex 1.11 à 1.47 |
| 21 | Protection UV en nm | 320 à 400 |
| 24 | **Constringence (Abbe)** | 58 en 1.5 · 45 en 1.53 · 30 en 1.59 · 36 en 1.6 · 32 en 1.67 |
| 34 | Longueur de progression | multifocaux |
| 43 | Hauteur de montage minimale | 11 à 19 mm, multifocaux |
| 45 | Catégorie solaire | 0 à 4 |
| 46 | **Description commerciale** | phrase riche, exploitée pour le nom commercial |

### Nom commercial

Le champ 9 est abrégé pour tenir dans les logiciels de commande. Le **premier
segment du champ 46**, avant la première virgule, porte le nom complet :

```
champ 9  : Att3 Sport18 1.5 Trans XT Gris HMC
champ 46 : Attitude III Sport18 1.5 Trans XT Gris HMC, Verre progressif avec galbe…
```

Exception : pour environ 400 références, ce segment est une phrase marketing
générique commençant par « Verre … ». Le libellé court est alors conservé.

## `11` — plage de puissance

| Champ | Contenu |
| --- | --- |
| 3 | Type de fabrication : `1` stock, `2` RX |
| 4 | Nom de gamme, ex `Rx Shamir`, `Stock Shamir`, `RX Fast France` |
| 5 | Diamètre ou plage, ex `75` ou `70.75` pour 70 à 75 mm |
| 17 / 19 | Sphère minimale / maximale |
| 21 | Cylindre maximal |
| 23 | Pas de puissance, typiquement 0.25 |
| 25 / 26 | Addition minimale / maximale |
| 27 | Pas d'addition |

## `12` — tarif

| Champ | Contenu |
| --- | --- |
| 3 | Type de fabrication |
| 4 | Nom de gamme |
| 5 | Diamètre ou plage |
| 6 / 10 | Sphère minimale / maximale de la zone |
| 7 / 11 | Cylindre minimal / maximal de la zone |
| **12** | **Prix tarif HT du verre** |

Une référence porte de 1 à 7 zones. Le prix monte avec la puissance et le
cylindre : c'est pourquoi l'application choisit la zone correspondant à la
correction réelle du client dès qu'elle est connue.

## `15` — fiche supplément

| Champ | Contenu |
| --- | --- |
| 2 | Code supplément |
| 8 | Libellé |
| 11 | **Famille** : `01` prestation · `04` teinte · `05` traitement |
| 27 | Filtre lumière bleue (`1`) |
| 30 | Photochromique (`1`) |
| 44 | Catégorie solaire de la teinte, 0 à 4 |

## `19` — association verre / supplément

| Champ | Contenu |
| --- | --- |
| 2 | Code supplément |
| 3 | Code produit |
| 4 / 5 | Type et nom de gamme |
| **20** | **Majoration HT** pour ce couple |

C'est la table qui dit quels traitements un laboratoire accepte réellement sur
quel verre — la base des dépendances du parcours de vente.

Majorations relevées : détourage cerclé 6,30 € · détourage percé 9,50 € ·
teinte unie 5,50 € · dégradé 13,25 € · miroir 16,50 à 19,80 € · prisme 10,50 €.

**Une majoration à `0` est une information, pas une absence.** Elle signifie
que le traitement est déjà inclus dans la référence verre — c'est le cas de
`GUV`, `HMC`, `POL` ou `PHO`, dont le code est intégré au produit lui-même.

## `16` — incompatibilités

Paires symétriques de codes suppléments qui ne peuvent pas coexister :
3 319 paires distinctes, essentiellement teinte contre teinte, plus quelques
exclusions teinte contre traitement.

## Ce qui reste non déterminé

Quelques champs de la fiche `10` conservent une signification incertaine et ne
sont pas exploités plutôt que devinés : champs 12, 25 à 28, 31 à 33, 36 à 42.
Ils n'affectent ni la classification, ni le tarif, ni les compatibilités.


# Le format montures .CM

Relevé sur le catalogue Safilo France (`SAF_STD_FR.CM`, version `V11R18.1`,
14 939 références, 25 marques). Format distinct de l'ALF/CV des verriers :
moteur d'import séparé.

| Type | Contenu |
| --- | --- |
| `00` | en-tête : version, date, libellé, devise, nombre annoncé |
| `01` | fournisseur |
| `02` | distributeur |
| `31` | fiche monture |
| `99` | fin de fichier |

## `31` — fiche monture

| Champ | Contenu |
| --- | --- |
| 3 | Référence complète, modèle + coloris + taille concaténés |
| 4 | Code article fournisseur |
| 7 / 8 | UPC et EAN 13 |
| 10 | Marque |
| 15 | Modèle |
| 16 / 17 | Libellé et code coloris |
| **18** | **Calibre, c'est-à-dire la côte A** |
| 19 | Côte B — **non renseignée par Safilo** |
| **20** | **Pont (DBL)** |
| 21 | Diamètre effectif — non renseigné |
| 22 | Longueur de branche |
| **41** | **Prix, exprimé en centimes** |
| 47 | URL de la photo fournisseur |
| 52 / 53 | Période de validité |

Aucun contour de forme n'est transporté par ce format : la géométrie du
calibre relève d'un fichier OMA/VCA ou d'une base de formes sous licence.
