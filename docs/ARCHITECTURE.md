# Architecture

## Principe directeur

Trois couches qui ne se mélangent jamais :

```
données fournisseur   →   paramétrage magasin   →   présentation commerciale
   (import EDI)            (remises, prix)          (offres, parcours, photos)
   remplacées                conservées                  conservées
```

Un réimport de tarif ne touche que la première. C'est ce qui permet de
recevoir un nouveau catalogue sans perdre six mois de réglages.

## Structure

```
src/
  domain/            logique métier pure, testée, sans React
    types.ts         modèle verrier universel
    prescription.ts  correction, transposition cylindrique, lectures optiques
    pricing.ts       cascade remises → coefficients → arrondis → marges
    offers.ts        moteur de règles SI / ALORS
    journey.ts       parcours conditionnels et dépendances
    classify.ts      catalogue fournisseur → catégories commerciales
    recommendation.ts conseil, uniquement quand les données le permettent
    thickness.ts     estimation d'épaisseur par calotte sphérique
    oma.ts           lecture de fichiers de forme OMA/VCA
    frames.ts        catalogue montures et détection de colonnes
    quote.ts         devis : relie catalogue, prix et offres
    edi/alf.ts       parseur ALF/CV
  db/database.ts     IndexedDB via Dexie
  workers/           import EDI hors du fil principal
  state/             stores Zustand
  ui/sales/          mode vente
  ui/admin/          administration
```

`domain/` ne dépend de rien : ni React, ni Dexie, ni DOM. C'est ce qui rend
les 114 tests rapides et le moteur réutilisable côté serveur si un back-end
multi-magasin devient nécessaire.

## Choix techniques

**React + TypeScript + Vite.** Build de production sous 200 ko gzip, découpé
en trois chunks.

**Zustand plutôt que Redux.** Le catalogue est chargé une fois au démarrage et
gardé en mémoire avec ses index. Un clic dans le parcours ne déclenche aucune
requête.

**Dexie / IndexedDB.** Un catalogue de 12 000 références tient sans effort et
se relit instantanément. Pas de serveur nécessaire pour vendre.

**Web Worker pour l'import.** Un fichier de 31 Mo s'analyse en moins d'une
seconde sans jamais figer l'interface.

**Tailwind, deux surfaces.** `canvas` — sombre, éditorial, pour le mode vente
montré au client. `console` — clair, dense, pour l'administration.

## Décisions structurantes

**Les majorations de suppléments sont portées par la fiche produit**, pas par
une table d'associations. Le catalogue Shamir compte 248 448 associations :
les écrire une par une dans IndexedDB rendait l'import et le démarrage
inutilisables. Regroupées par produit, ce sont 12 142 enregistrements, et
l'import complet tient en quelques secondes.

**Le tarif dépend de la correction.** Un verre porte plusieurs zones de
puissance, chacune avec son prix. Dès que la correction est saisie, la zone
correspondante est retenue. Sans correction, c'est la zone la moins chère,
pour ne jamais gonfler un devis par défaut.

**Une donnée absente s'affiche absente.** Quand un tarif n'est pas dans le
fichier, la ligne affiche « non renseigné » et le total exclut la ligne. Aucun
montant plausible n'est fabriqué.

**Le mode client est une contrainte, pas une option.** Aucun composant
d'administration n'est monté pendant le mode vente. « Vue client » retire en
plus tout ce qui reste interne.

**Aucune recommandation sans données.** `recommend()` renvoie une confiance
`aucune` tant que l'âge et la correction manquent, et l'interface affiche le
message d'exploration libre.

## Tests

114 tests sur le moteur métier, dont la classification, les tarifs et les
compatibilités vérifiés contre un extrait réel du catalogue Shamir
(`samples/SHAMIR_ALF_EXTRAIT.CV.txt`, 325 références couvrant tous les designs
et tous les indices).

```bash
npm test
```

## Pistes d'industrialisation

- Back-end PostgreSQL et synchronisation multi-magasin. Le domaine étant pur,
  il se réutilise tel quel côté serveur.
- PWA et service worker pour un fonctionnement hors ligne complet.
- Adaptateurs EDI supplémentaires : la détection de format et l'interface
  `AlfParseResult` sont prêtes à recevoir un second parseur.
- Simulation d'épaisseur exacte à partir du contour OMA plutôt que des cotes
  boxing.
