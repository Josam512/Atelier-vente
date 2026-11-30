# Atelier Verre

Aide à la vente verrière pour opticiens : un parcours client, des catalogues
EDI réels, un moteur de prix et un moteur d'offres.

L'application est une webapp autonome. Elle tourne dans le navigateur, stocke
les catalogues en local et n'a besoin d'aucun serveur pour fonctionner.

## Démarrer

```bash
cd atelier-verre
npm install
npm run dev
```

`npm install` installe aussi le moteur de reconnaissance dans `public/ocr`, en
le copiant depuis les paquets npm verrouillés. Ces dix mégaoctets ne sont pas
versionnés ; pour les réinstaller seuls : `npm run setup:ocr`.

Puis, dans l'application : **Administration → Laboratoires & EDI → Importer un
catalogue EDI**, et choisissez le fichier livré par votre verrier
(`ALF_STD_FR.CV.txt` pour Shamir France).

```bash
npm run build      # build de production
npm run preview    # servir le build
npm test           # 114 tests du moteur métier
npm run e2e        # parcours complet dans un vrai navigateur
```

## Preview autonome

Un fichier HTML unique, ouvrable d'un double-clic, sans serveur ni
installation — pratique pour montrer l'outil à quelqu'un :

```bash
npm run build:preview   # produit dist-preview/index.preview.html
npm run build:artifact  # même chose, en fragment publiable
```

Un seul fichier, moteur de reconnaissance compris : la photo d'ordonnance, le
PDF et la photo de branche fonctionnent depuis un simple `file://`, sans
serveur ni réseau. Il y a eu un temps deux fichiers, l'un avec le moteur et
l'autre sans ; c'était un piège, puisque ouvrir le mauvais donnait une erreur
réseau incompréhensible au moment de photographier. La page pèse une dizaine
de mégaoctets, ce qui est le prix d'un outil qui marche hors ligne.

La preview embarque un catalogue de démonstration : 4 975 références réelles
couvrant toutes les gammes, tous les designs et tous les indices, gzippées et
encodées dans la page — trente mégaoctets de catalogue tiennent ainsi dans six
cent cinquante kilooctets.

L'extrait n'est pas pris au fil des références : pour chaque combinaison
gamme × design × indice, un recouvrement glouton retient de quoi couvrir tous
les traitements intégrés et tous les suppléments associés. Prendre « les quatre
premières » remplissait le catalogue sans le représenter — un Blue Shield ou un
Glacier Sun manquait à la démonstration alors qu'il existe bel et bien au
catalogue. Vérifié : les 3 770 combinaisons du fichier Shamir sont couvertes
sans perte, et la démonstration propose exactement les mêmes traitements que le
fichier entier. Régénérer cet extrait :

```bash
node scripts/build-demo-catalog.mjs chemin/vers/ALF_STD_FR.CV.txt
```

Deux différences avec l'application installée, et rien d'autre : la preview ne
persiste rien entre deux ouvertures, et l'export de configuration est désactivé
quand la page est affichée dans un cadre isolé, où le navigateur interdit
l'enregistrement de fichier.

`npm run e2e` demande un serveur `npm run preview` déjà lancé, et un Chromium
accessible à Playwright (`CHROMIUM_PATH=…` si besoin). Il importe l'extrait de
catalogue livré dans `samples/`, traverse l'administration puis une vente
entière, et vérifie qu'aucune information interne ne fuite en vue client.

## Deux modes, strictement séparés

**Mode vente** — ce que le client voit. Plein écran, sombre, sans un seul
élément de back-office. Le bouton « Vue client » masque en plus tout ce qui
reste interne : prix d'achat, marges, notes.

**Administration** — catalogues, prix, remises, offres, parcours, montures,
médias, réglages. Espace séparé, verrouillable par code.

## Lecture par la caméra

Deux endroits où photographier remplace la saisie. La reconnaissance tourne
**entièrement sur le poste** : l'image ne quitte pas le navigateur, aucun
service tiers n'est appelé. Le moteur, environ six mégaoctets, n'est chargé
qu'au premier usage réel.

**L'ordonnance.** Le bouton est en tête d'étape, avant le tableau de saisie.
Les valeurs lues sont affichées avec leur niveau de confiance et la ligne dont
elles proviennent ; rien n'est reporté sans un clic. Un dépliant « voir le
texte reconnu » montre exactement ce que la machine a lu, pour comprendre un
échec plutôt que le subir.

**L'intérieur de branche.** Marque, référence, coloris et cotes gravées sont
extraits, puis confrontés au catalogue montures. Le résultat indique ce qui a
concordé — marque, modèle, calibre, pont, coloris — et son degré de certitude.
Un code-barres lisible l'emporte sur tout le reste. Même sans référence
trouvée, les cotes lues sont reportées.

L'OCR encaisse les confusions habituelles : `O` pour zéro, `l` pour un,
`0G` pour `OG`, et le carré gravé entre les cotes rendu par un zéro
(« 52▫18 » lu « 52018 »).

Les codes coloris ne sont jamais pris pour des références modèle : `C08`,
`807`, `KB7` comme `C39B` sont reconnus comme coloris, ce qui fait remonter la
bonne déclinaison au lieu de toutes celles qui partagent le modèle.

Le moteur se charge normalement depuis le serveur de l'application. Pour
l'essayer sur un fichier HTML ouvert seul, utilisez la variante
`npm run build:preview:ocr`, qui l'embarque dans la page. Depuis un téléphone
relié au poste : `npm run dev -- --host`, puis l'adresse du poste dans le
navigateur du téléphone.

## Le parcours de vente

1. **Le client** — prénom, nom, âge, besoins. Aucun nom prérempli.
2. **Sa vue** — correction en listes déroulantes OD/OG, transposition
   cylindrique réglable. Facultatif.
3. **Ses mesures** — écarts, hauteurs, galbe. Facultatif.
4. **Sa monture** — recherche catalogue, saisie manuelle, import OMA/VCA.
   Facultatif.
5. **Ses verres** — une question par écran, dans l'ordre de l'entretien : type
   de vision, amincissement, gamme, traitement antireflet, puis verre clair /
   photochromique / teinté. Les gammes portent
   le nom du catalogue du laboratoire ; les déclinaisons deviennent les
   réponses aux questions suivantes. Sans addition à l'ordonnance, progressif
   et dégressif ne sont pas proposés — la correction est unifocale.
6. **Confort & protection** — uniquement les traitements que le laboratoire
   autorise réellement sur le verre retenu. Les prestations techniques
   (cylindre fort, prisme, diamètre réduit, détourage) se déduisent seules de
   la correction et de la monture : elles ne sont jamais présentées au client.
7. **Deuxième paire** — parcours court guidé par l'usage : même équipement de
   secours, paire solaire, paire bureau. Le type de vision de la première
   paire est repris, son amincissement suggéré, et les offres paramétrées sont
   évaluées en direct.
8. **Récapitulatif** — vue vendeur avec marges, ou vue client sans rien d'interne.

Seules les étapes 1, 5 et 8 sont nécessaires. Les autres se sautent.

**Aucune donnée n'est obligatoire pour vendre.** En contrepartie, sans âge ni
correction, le logiciel ne recommande rien : il l'affiche explicitement plutôt
que de prétendre qu'un progressif est « recommandé » à un enfant de cinq ans.

## Essayer les teintes en direct

À l'étape **Confort & protection**, au-dessus des teintes, le bouton « Essayer
les teintes en direct » ouvre l'essayage dans un autre onglet. Le client garde
sa monture et ses verres de démonstration : la caméra repère les verres et leur
donne la teinte, comme de vrais verres solaires. On revient ensuite ici pour
retenir la teinte sur sa carte.

- **Les teintes proposées** sont celles que le laboratoire autorise sur le
  verre retenu, sous leur nom de catalogue. Une teinte déjà retenue n'écarte
  pas les autres de l'essayage : il sert justement à les comparer.
- **La couleur est indicative.** Le catalogue nomme ses teintes sans en donner
  la couleur. Elle est déduite du libellé (« Brun », « Gris Smoke », « Vert »…)
  et l'intensité de la lettre de catégorie, d'un pourcentage ou du champ du
  fichier. Une teinte dont le nom ne dit pas la couleur — « India »,
  « Sahara » — n'est pas simulée, et l'écran dit combien sont dans ce cas.
- **Ce que cela demande** : une connexion, et la caméra. C'est la seule
  fonction de l'application qui sort du poste : elle ouvre
  `pro.luneyes.com/essayage-solaire-ia-fluide/`, où tourne l'essayage. L'image, elle,
  ne quitte pas l'appareil, et la liste des teintes voyage dans le fragment de
  l'adresse, qui n'est envoyé à aucun serveur.

Les règles de déduction sont dans `src/domain/tintPreview.ts`, l'adresse de
l'essayage aussi (`TRY_ON_URL`).

## Les traitements viennent du catalogue, jamais d'ailleurs

Un verrier vend le même traitement de deux façons, et les deux comptent :
intégré à une référence complète (« Attitude III 1.6 **HMC** »), ou facturé en
supplément sur un verre nu. L'étape traitement liste les deux — vingt-neuf
choix sur la gamme Alite Rx, là où ne montrer que les références intégrées en
laissait six.

Et rien ne disparaît en silence. Un traitement que la gamme propose mais que
l'indice retenu n'accepte pas reste affiché, grisé, avec sa raison :
« proposé sur cette gamme, mais pas avec l'indice 1.5 retenu ». Sans cela,
répondre à une question antérieure suffisait à effacer la moitié de la liste
sans que personne ne sache pourquoi.

Chaque traitement porte **le nom du catalogue** : `HMC`, `Glacier+ UV`,
`Miroir Power Gold`, `AntiFog Sun`. La traduction du sigle — « antireflet
standard » — passe en sous-titre : elle explique, elle ne renomme pas.

Le tarif affiché est **celui de cette gamme**, parce qu'il n'est pas le même
d'une gamme à l'autre :

| Traitement | Attitude III Fashion18 | Att3 Fashion18 |
| --- | --- | --- |
| Miroir Flash Blue | 16,50 € HT | 17,60 € HT |
| Miroir Power Blue | 18,75 € HT | 19,80 € HT |

Le tarif fournisseur est porté par l'association verre × supplément, pas par le
supplément seul : c'est cette association que l'import lit, et c'est elle qui
sert au devis. Quand le laboratoire n'annonce aucun surcoût, l'écran affiche
« Inclus » — pas « 0 € », qui laisserait croire à un tarif manquant.

## L'ordre du parcours vous appartient

Tous les opticiens ne vendent pas dans le même ordre. Dans **Parcours de
vente**, deux listes se réordonnent :

- les **étapes du dossier** — la vue, les mesures, la monture, les verres, le
  confort, la deuxième paire. L'accueil ouvre, le récapitulatif ferme ;
- les **questions du choix de verre** — type de vision, gamme, amincissement,
  traitement, option solaire. Commencer par l'amincissement puis choisir la
  gamme fonctionne exactement comme l'inverse : chaque question calcule ses
  réponses à partir de tous les autres choix déjà faits, donc ce qui reste
  affiché est toujours réellement disponible.

## Ce que le moteur EDI lit vraiment

Testé sur le catalogue Shamir France livré avec le projet — 343 417 lignes,
31 Mo, analysé en moins d'une seconde dans un Web Worker :

| Donnée | Volume |
| --- | --- |
| Références verres | 12 142 |
| Zones tarifaires (prix HT par diamètre et puissance) | 33 673 |
| Plages de puissance | 42 356 |
| Traitements, teintes et prestations | 131 |
| Associations verre / supplément avec leur majoration | 248 448 |
| Incompatibilités entre suppléments | 3 319 |

### Catalogues montures

Moteur d'import distinct, comme prévu dès le départ. Le format `.CM` est
reconnu seul ; un export tableur passe par une correspondance de colonnes que
vous validez. Sur le catalogue Safilo France livré avec le projet — 14 939
références, 25 marques — sont lus la marque, le modèle, le coloris et son code,
la **côte A**, le **pont**, la longueur de branche, l'EAN, le tarif et la photo
fournisseur.

Ce catalogue **ne contient pas la côte B**, ni de contour de forme :
l'application le signale à l'import plutôt que de laisser croire le contraire.
La hauteur se saisit à la main, ou se déduit d'un fichier OMA importé.

### Catalogues verres

**Les tarifs sont dans le fichier.** Ils vivent dans l'enregistrement `12`,
pas dans la fiche produit — une lecture naïve de la fiche `10` conclut à tort
que le catalogue ne contient aucun prix. Le format est documenté dans
[`docs/FORMAT-EDI-ALF.md`](docs/FORMAT-EDI-ALF.md).

Quand une donnée manque réellement, elle s'affiche « non renseigné ». Aucun
tarif n'est inventé.

## Décomposer un tarif « en bloc »

Les verriers publient une référence par combinaison : « Autograph III 1.67
Glacier+ UV » est un seul article, à un seul tarif. Impossible, en l'état, de
dire au client ce que coûte l'amincissement, ni de tarifer un traitement
séparément.

L'application reconstitue la décomposition depuis le catalogue lui-même. Au
sein d'une gamme, deux références qui ne diffèrent que par l'indice donnent le
prix de l'amincissement ; deux qui ne diffèrent que par le traitement donnent
le prix du traitement. Sur le catalogue Shamir, cela donne par exemple, pour
Autograph III : verre nu 122 € HT, indice 1.60 +24 €, 1.67 +34 €, 1.74 +64 €,
antireflet standard +16 €, premium +33,50 €, filtre lumière bleue +39,50 €.

Chaque poste indique sur combien de comparaisons il repose, et **chacun reste
modifiable individuellement**. Quand le catalogue ne permet pas de trancher —
trop peu de références comparables, écarts contradictoires — le poste est
marqué « à confirmer » plutôt qu'appliqué en silence.

**Dans l'autre sens :** annoncez le prix auquel vous voulez vendre
l'équipement complet, et l'application propose des répartitions tenables entre
verre, amincissement et traitement — fidèle au catalogue, verre mis en avant,
traitement mis en avant, amincissement mis en avant, ou traitement offert. Le
total tombe juste au centime.

## Le moteur de prix

```
tarif EDI HT
  → remise globale / laboratoire / catégorie / sous-catégorie / produit
= prix de revient calculé
  → prix de revient HT forcé manuellement
= prix de revient retenu
  → coefficient global / laboratoire / catégorie / produit
  → arrondi commercial (249 · 249,90 · 250 · multiple de 5 ou 10)
= prix de vente HT → TVA → prix de vente TTC → marge € et %
```

Le niveau le plus précis gagne toujours. Un prix de revient forcé ignore toutes
les remises. Un prix de vente TTC imposé court-circuite le coefficient.

Quand la correction est connue, le prix retenu est celui de la **zone de
puissance correspondante**, pas un tarif moyen.

## Le moteur d'offres

Une offre est une règle SI / ALORS, jamais du code :

- **SI** laboratoire, catégorie, niveau de gamme, référence, famille, indice
  mini/maxi, traitements obligatoires, nombre d'équipements, montant minimum,
  magasin, période de validité.
- **ALORS** deuxième paire (gamme inférieure / identique / supérieure / libre /
  liste), verres offerts, traitement offert, supplément seul, remise en % ou en
  €, prix fixe.

Priorité, cumulabilité, et un bouton **Tester l'offre** avec panier fictif qui
explique pourquoi la règle se déclenche — ou pourquoi elle ne se déclenche pas.

## Réimporter un tarif ne détruit rien

Trois couches séparées :

1. **Données fournisseur** — remplacées à chaque import.
2. **Paramétrage magasin** — remises individuelles, prix de revient forcés,
   coefficients, produits manuels. Conservés.
3. **Présentation commerciale** — offres, parcours, photos, montures, formes.
   Conservés.

Le rapport d'import indique combien de réglages ont été préservés.

## Ce que l'application ne fait pas

- **Aucun dialogue avec un traceur.** Pas de liaison série, pas de TCP, pas de
  pilote. Les fichiers OMA/VCA sont lus comme un simple format d'entrée.
- **Aucune base de formes embarquée.** L'application est prête à recevoir les
  tracés de Frames Data ou d'un fournisseur, mais leur accès relève d'une
  licence commerciale distincte.
- **Aucun OCR d'ordonnance automatique par défaut.** L'image s'importe et
  s'affiche pendant la saisie ; les valeurs sont confirmées par l'opticien. Un
  service externe se branche dans les réglages.
- **La simulation d'épaisseur est une estimation**, calculée géométriquement.
  L'interface le dit à chaque affichage. Une simulation de fabrication exige le
  contour réel du calibre.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — structure et choix techniques
- [`docs/FORMAT-EDI-ALF.md`](docs/FORMAT-EDI-ALF.md) — le format ALF/CV décodé
- [`docs/ETAT.md`](docs/ETAT.md) — ce qui est livré, ce qui reste à faire
