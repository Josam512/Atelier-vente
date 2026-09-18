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
- Choix du verre en questions successives, une par écran : type de vision,
  amincissement, gamme, traitement. C'est l'ordre de l'entretien : ce que le
  porteur doit voir, puis l'épaisseur que sa correction impose, et seulement
  ensuite le confort. La teinte se choisit à l'étape « Confort et protection »,
  avec les photochromiques et les polarisants — la poser deux fois obligeait à
  répondre deux fois à la même question.
- Une question sans alternative n'est pas posée : elle se règle d'office et
  ne figure pas au fil des réponses.
- Répondre à une question n'efface que les réponses situées après elle dans
  l'ordre configuré.
  Le fil des réponses reste affiché et chacune se reprend d'un geste.
- Type de vision borné par l'ordonnance : sans addition, progressif et
  dégressif sont refusés, avec une échappatoire explicite quand l'addition
  n'a simplement pas été saisie.
- Traitements pris dans le catalogue du laboratoire, sous leur nom de
  catalogue et rien d'autre : ceux intégrés à une référence comme ceux
  facturés en supplément — vingt-neuf sur la gamme Alite Rx là où la version
  précédente n'en montrait que six. Un traitement que la gamme propose mais
  que l'indice retenu exclut reste affiché, grisé, avec sa raison : rien ne
  disparaît en silence. Le tarif affiché est celui de cette gamme,
  car un même traitement n'y est pas facturé au même prix : « Miroir Flash
  Blue » vaut 16,50 € HT sur Attitude III Fashion18 et 17,60 € sur Att3
  Fashion18. Les formulations maison (« antireflet standard ») restent en
  sous-titre, pour traduire le sigle sans jamais le remplacer.
- Le devis et le récapitulatif portent eux aussi le nom du catalogue, la
  lecture en clair passant en seconde ligne.
- Les gammes portent le nom du catalogue du laboratoire, jamais un nom
  inventé : les déclinaisons (matière, traitement, photochromie, teinte)
  deviennent des réponses aux questions suivantes, pas des gammes distinctes.
- Amincissements filtrés par la correction, avec le gain d'épaisseur chiffré
  au bord pour la puissance et le calibre du dossier, 1.74 inclus.
- Mesures droite et gauche côte à côte ; l'écart total se déduit des
  demi-écarts au lieu de se saisir.
- Options proposées sur le verre réellement retenu : le laboratoire n'autorise
  pas les mêmes traitements ni les mêmes teintes sur toutes ses références, et
  un afocal n'en accepte aucun. Une option retenue se retire d'une croix.
- Prestations techniques (cylindre fort, prisme, diamètre réduit, détourage)
  déduites de la correction et de la monture, jamais proposées au client.
- Vue client sans aucun élément interne.
- Historique des dossiers, reprise d'un devis.

**Deuxième paire**
- Parcours court guidé par l'usage — même équipement de secours, solaire,
  bureau — au lieu de la liste brute du catalogue.
- Le type de vision de la première paire est repris : un progressif appelle un
  progressif, avec les gammes du même laboratoire.
- L'amincissement de la première paire est suggéré par défaut, et reste
  modifiable.
- Les verres sans correction sont exclus : ils n'équipent personne.

**Montures et formes**
- Import CSV avec détection et correction de la correspondance de colonnes.
- Lecture de fichiers OMA/VCA, aperçu du contour, formes génériques.
- Liaison forme / référence monture.

**Caméra et reconnaissance**
- Reconnaissance de texte locale, moteur auto-hébergé chargé à la demande.
- Photo préparée avant lecture : agrandissement, niveaux de gris pondérés,
  seuillage adaptatif par image intégrale. Une photo prise de biais sous un
  néon ne rendait rien du tout ; elle se lit désormais. Les variantes sont
  essayées dans l'ordre — seuillée, en gris, brute — et la première qui donne
  une correction exploitable est retenue.
- Ordonnance acceptée sous toutes ses formes : photo, capture d'écran, image
  importée, et PDF — le texte d'un PDF de cabinet est lu directement, un PDF
  scanné est rendu en image puis reconnu.
- L'attribution des yeux ne dépend plus d'un marqueur : à défaut d'« OD » ou
  d'« Œil droit », l'ordre tranche, l'œil droit étant toujours écrit en
  premier. Tableaux nus, marqueur sur une autre ligne, correction noyée dans
  la prose : tout se lit, avec un cran de confiance en moins quand seule la
  convention désigne l'œil.
- Ordonnance : photo ou import, extraction OD/OG sphère, cylindre, axe,
  addition, niveau de confiance et ligne source. Formes reconnues : « OD/OG »,
  « Oeil droit » sans ligature comme « Œil droit », « OEIL DROIT », « Oeil D »,
  « Right eye », en phrase comme en colonnes, avec ou sans symbole degré. La
  ligature « Œ » est reconnue même quand le moteur la rend « (E » ou « ( ».
  Le cylindre est lu aussi lorsqu'il partage la parenthèse de l'axe —
  « (160° -0.25) -5.25 ». Un cylindre dont le signe s'est perdu à la lecture
  n'est jamais annoncé en confiance haute.
- En cas d'échec, le texte reconnu s'affiche directement, sans repli : c'est
  la seule façon de savoir si la photo ou l'analyse est en cause. Les valeurs sont reportées
  aussitôt dans les champs — transposées si le magasin travaille en cylindre
  positif — et le report s'annule d'un clic.
- Mode de découpage adapté à ce qu'on lit : une page pour une ordonnance, une
  ligne pour une gravure de branche. Cherchée comme une page entière, une
  gravure ne rend rien du tout — chaîne vide, sans erreur ni message. Mesuré
  sur une photo de branche AFM : « page » rend « », « ligne » rend
  « MARYLL p.53 M.100 46022 145 ».
- Branche de monture : le carré gravé entre calibre et pont est rendu « 0 »,
  « 1 », « O », « D » ou « l » selon la gravure — les trois cotes sont
  reconstituées dans tous ces cas. Quand modèle et coloris ont la même allure
  — « P.53 » et « M.100 » chez AFM —, c'est le catalogue qui tranche, aucune
  expression régulière ne les séparant de façon fiable.
- Quelques éléments gravés suffisent : « P8 4323 » retrouve la ligne P.8 en
  43-23 et en reprend coloris, hauteur, longueur de branche et tarif. Les
  cotes accolées sans séparateur sont séparées quand les deux moitiés sont un
  calibre et un pont plausibles — « 1234 » reste donc une référence.
- Un modèle peut porter un nom ou un numéro, et les plus courts — « P.8 »,
  « DL.9 » — se gravent sans le point. Ils sont acceptés, et une référence
  exacte l'emporte toujours sur une simple inclusion : le coloris « M.100 »
  lu sur la branche ne fait plus correspondre le modèle « JM.100 ».
- Un même modèle se décline en coloris, jusqu'à trente-six chez ce monturier.
  Quand la gravure donne le modèle et la taille mais pas le coloris, toutes
  les déclinaisons sont proposées, et l'écran le dit.
- Champ modèle nettoyé du coloris que certains fournisseurs y recopient : chez
  AFM, cent vingt et un modèles portaient leur coloris dans le nom.
- Branche de monture : extraction marque, référence, coloris et cotes gravées,
  rapprochement avec le catalogue montures, report des côtes. Quand aucune
  référence ne correspond, la lecture brute est affichée poste par poste,
  chacun reprenable d'un geste, au lieu d'un simple constat d'échec.
- Tolérance aux confusions d'OCR : O/zéro, l/un, S/cinq, carré gravé lu zéro.
- Texte reconnu consultable, pour comprendre un échec.

**Décomposition des prix**
- Prix du verre nu, de l'amincissement et du traitement déduits des écarts de
  tarif au sein d'une même gamme, chacun éditable individuellement.
- Fiabilité annoncée : nombre de comparaisons, écart constaté, et signalement
  quand le catalogue ne permet pas de conclure.
- Répartition inverse : d'un prix de vente cible vers des postes cohérents,
  selon ce que l'opticien veut mettre en avant.

**Ordre du parcours**
- Étapes du dossier et blocs du choix de verre réordonnables dans
  l'administration, appliqués immédiatement en mode vente.
- Le filtrage ne dépend plus de l'ordre : chaque bloc calcule ses options à
  partir des autres choix déjà faits.

**Montures**
- Import EDI .CM, deux gabarits reconnus : Safilo (enregistrement 31, tarif en
  centimes) et l'enregistrement 30, tarif en euros — Andy Brook, AFM Optic.
  Deux fournisseurs d'un même gabarit ne remplissent pas les mêmes champs :
  AFM déclare la hauteur de calibre et la vignette, Andy Brook les laisse
  vides. Les deux positions sont lues, un champ vide restant vide.
- Côte B enfin disponible sur un catalogue réel (2 090 montures AFM sur
  2 186) : l'estimation d'épaisseur s'appuie alors sur le diamètre utile réel
  plutôt que sur une valeur par défaut.
- Catalogue AFM Optic embarqué dans la preview : 2 186 montures avec côtes,
  coloris, tarifs et code-barres, chargées au premier lancement. Marque, modèle,
  coloris, côte A, pont, branche, EAN, tarif, photo. Absence de côte B
  signalée à l'import.
- Jeu de caractères détecté fichier par fichier : les catalogues exportés en
  UTF-8 ne s'affichent plus en « Ã‰caille foncÃ© ».
- Recherche par modèle, référence ou code-barres, qui remplit les cotes.

**Preview**
- Build en fichier HTML unique, ouvrable sans serveur, avec 4 975 références
  de démonstration embarquées (gzip + base64). L'extrait est choisi par
  recouvrement : chaque combinaison gamme × design × indice garde de quoi
  couvrir tous ses traitements et tous ses suppléments, si bien que la
  démonstration propose exactement les mêmes traitements que le catalogue
  entier.
- Fichier unique, moteur de reconnaissance et moteur PDF compris : tout
  fonctionne depuis un simple `file://`, sans serveur ni réseau.
- Repli automatique quand IndexedDB est indisponible : tout fonctionne en
  mémoire, l'application le signale au lieu d'échouer.
- Repli automatique quand les Web Workers sont indisponibles : l'analyse EDI
  se fait alors sur le fil principal.

**Apparence**
- Surface claire : fond blanc, encre noire, laiton assombri pour rester
  lisible sur du papier. La rampe `ink` va de la page (950) à l'encre la plus
  dense (100), si bien que les composants n'ont pas changé de classe — seules
  les valeurs ont bougé.
- Les filets ne sont plus des blancs transparents, invisibles sur fond clair,
  mais un jeu de gris dédié.

**Système**
- Réimport sans perte du paramétrage, avec compteur de réglages préservés.
- Export et restauration de la configuration magasin.
- Code d'accès à l'administration, masquage global des marges.
- Multi-magasin, médiathèque.
- 267 tests automatisés.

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

## Limites connues

- **La reconnaissance pèse lourd dans le fichier autonome.** Moteur de texte
  et moteur PDF portent la page à une dizaine de mégaoctets. C'est le prix
  d'un fichier qui fonctionne sans serveur ; l'application installée, elle,
  charge le moteur à la demande.
- **La côte B n'est pas fournie par tous les monturiers.** Safilo ne la
  déclare pas. Sans elle, le diamètre utile ne peut pas être déduit des seules
  cotes boxing : il faut la saisir, ou importer un fichier de forme.
- **Le catalogue montures ne contient pas de contour.** Rechercher un modèle
  remplit les cotes et la photo ; la forme vient d'un fichier OMA importé, ou
  d'une forme générique.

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
