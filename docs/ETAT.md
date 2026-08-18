# État de la livraison

## Livré et vérifié

**Moteur EDI**
- Parseur ALF/CV complet : enregistrements 00, 01, 10, 11, 12, 15, 16, 19, 90.
- Catalogue Shamir réel : 12 142 références, 33 673 zones tarifaires,
  42 356 plages de puissance, 131 suppléments, 248 448 associations,
  3 319 incompatibilités. Analysé en moins d'une seconde.
- Tarifs HT réels extraits de l'enregistrement 12.
- Normalisation : design, indice, matière, Abbe, densité, UV, catégorie
  solaire, photochromique, polarisant, filtre bleu, miroir, traitement,
  hauteur de montage, longueur de progression.
- Nom commercial complet reconstruit depuis la description.
- Import dans un Web Worker, avec progression et rapport détaillé.

**Prix**
- Cascade globale / laboratoire / catégorie / sous-catégorie / produit.
- Prix de revient HT forcé par référence.
- Coefficient global / laboratoire / catégorie / produit.
- Prix de vente TTC imposé par référence.
- Tarif fournisseur saisi à la main quand l'EDI ne le fournit pas.
- Arrondis 249 · 249,90 · 250 · multiple de 5 · multiple de 10, sur HT ou TTC.
- TVA, marge en euros et en pourcentage.
- Table des 12 142 références en fenêtre virtuelle, filtres, recherche,
  actions de masse, produits manuels.

**Offres**
- Conditions : laboratoire, catégorie, niveau, référence, famille, indice
  mini/maxi, traitements obligatoires, nombre d'équipements, montant minimum,
  magasin, période de validité.
- Avantages : deuxième paire (gamme relative ou liste), verres offerts,
  traitement offert, supplément seul, remise % ou €, prix fixe.
- Priorité, cumulabilité, arbitrage entre offres exclusives.
- Test sur panier fictif, avec explication du déclenchement ou du refus.

**Parcours**
- Éditeur d'étapes avec conditions SI, sources de données EDI, restrictions
  ALORS sur les étapes suivantes.
- Options éditables : titre client, sous-titre, argument, photo, prix indicatif.
- En mode vente, les traitements et teintes proposés sortent des associations
  du laboratoire, et les combinaisons interdites disparaissent.

**Vente**
- Dossier client, correction en listes déroulantes, transposition cylindrique
  réglable, mesures, monture, verres, options, deuxième paire, récapitulatif.
- Comparateur Essentiel / Confort / Premium avec prix d'appel réels.
- Gain d'épaisseur chiffré par indice, 1.74 inclus.
- Vue client sans aucun élément interne.
- Historique des dossiers, reprise d'un devis.

**Montures et formes**
- Import CSV avec détection et correction de la correspondance de colonnes.
- Lecture de fichiers OMA/VCA, aperçu du contour, formes génériques.
- Liaison forme / référence monture.

**Preview**
- Build en fichier HTML unique, ouvrable sans serveur, avec 4 418 références
  de démonstration embarquées (gzip + base64).
- Repli automatique quand IndexedDB est indisponible : tout fonctionne en
  mémoire, l'application le signale au lieu d'échouer.
- Repli automatique quand les Web Workers sont indisponibles : l'analyse EDI
  se fait alors sur le fil principal.

**Système**
- Réimport sans perte du paramétrage, avec compteur de réglages préservés.
- Export et restauration de la configuration magasin.
- Code d'accès à l'administration, masquage global des marges.
- Multi-magasin, médiathèque.
- 114 tests automatisés.

## Volontairement hors périmètre

- **Dialogue avec un traceur.** Aucune liaison série, TCP ou pilote. Les
  fichiers OMA sont un format d'entrée, rien de plus.
- **Bases de formes commerciales.** L'application est prête à recevoir les
  tracés de Frames Data ou d'un fournisseur ; l'accès relève d'une licence
  distincte. Couverture confirmée pour Luxottica, Safilo, Marcolin, Marchon,
  Morel, Oakley, ProDesign, Silhouette et Kering. Minima reste à vérifier.
- **OCR automatique d'ordonnance.** L'image s'importe et s'affiche pendant la
  saisie ; les valeurs sont confirmées par l'opticien. Un service externe se
  branche dans les réglages. L'ordonnance étant une donnée de santé, l'image
  peut être effacée dès la validation.

## Approximations assumées

- **L'estimation d'épaisseur est géométrique**, fondée sur les cotes boxing et
  la base de forme théorique. Elle sert à comparer des indices, pas à annoncer
  une épaisseur de fabrication. L'interface le dit à chaque affichage.
- **Quelques champs EDI restent non interprétés** plutôt que devinés. Ils
  n'affectent ni la classification, ni le tarif, ni les compatibilités. Voir
  `FORMAT-EDI-ALF.md`.

## Pour aller plus loin

1. Back-end et synchronisation multi-magasin.
2. PWA hors ligne complète.
3. Adaptateurs EDI Essilor, Zeiss, Hoya, BBGR.
4. Simulation d'épaisseur exacte à partir du contour OMA.
5. Facturation, tiers payant, export vers le logiciel de gestion.
