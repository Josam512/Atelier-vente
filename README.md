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
npm run build:preview     # produit dist-preview/index.preview.html
npm run build:artifact    # même chose, en fragment publiable
```

La preview embarque un catalogue de démonstration : 4 418 références réelles
couvrant toutes les gammes, tous les designs et tous les indices, gzippées et
encodées dans la page — onze mégaoctets de catalogue tiennent ainsi dans sept
cents kilooctets. Régénérer cet extrait :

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

## Le parcours de vente

1. **Le client** — prénom, nom, âge, besoins. Aucun nom prérempli.
2. **Sa vue** — correction en listes déroulantes OD/OG, transposition
   cylindrique réglable. Facultatif.
3. **Ses mesures** — écarts, hauteurs, galbe. Facultatif.
4. **Sa monture** — recherche catalogue, saisie manuelle, import OMA/VCA.
   Facultatif.
5. **Ses verres** — famille → niveau de confort → gamme → indice → référence.
6. **Confort & protection** — uniquement les traitements que le laboratoire
   autorise réellement sur le verre retenu.
7. **Deuxième paire** — les offres paramétrées, évaluées en direct.
8. **Récapitulatif** — vue vendeur avec marges, ou vue client sans rien d'interne.

Seules les étapes 1, 5 et 8 sont nécessaires. Les autres se sautent.

**Aucune donnée n'est obligatoire pour vendre.** En contrepartie, sans âge ni
correction, le logiciel ne recommande rien : il l'affiche explicitement plutôt
que de prétendre qu'un progressif est « recommandé » à un enfant de cinq ans.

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

**Les tarifs sont dans le fichier.** Ils vivent dans l'enregistrement `12`,
pas dans la fiche produit — une lecture naïve de la fiche `10` conclut à tort
que le catalogue ne contient aucun prix. Le format est documenté dans
[`docs/FORMAT-EDI-ALF.md`](docs/FORMAT-EDI-ALF.md).

Quand une donnée manque réellement, elle s'affiche « non renseigné ». Aucun
tarif n'est inventé.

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
