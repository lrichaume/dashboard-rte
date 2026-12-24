# Dashboard RTE : visite guidée

Ce parcours fait le tour des fonctionnalités de l'application en un peu moins de deux heures, sur les **données d'exemple** livrées avec elle (dossiers `Simu 1` et `Simu 2`, valeurs factices heure par heure sur l'année 2026, 2 scénarios). L'installation, la configuration et les limites de cette version sont décrites dans le mode d'emploi (`MODE_EMPLOI.md`).

Le parcours suit l'usage habituel de l'outil :
- **A. À la main** : ouvrir des simulations, construire un tableau de bord, annuler, l'enregistrer ;
- **B. Avec l'assistant** : demander des graphes en langage courant, vérifier et valider ses modifications ;
- **C. Aller plus loin qu'un graphe** : monotone, jointure de deux tables, épisodes, quantiles ;
- **D. Adapter l'assistant à son métier** : instructions et codes couleur ;
- **E. Joindre un rapport** : retrouver les graphes d'un rapport d'étude sur ses propres données ;
- **F. À vous de jouer** : vos propres demandes ;
- **G. Retrouver et partager son travail** : sessions.

**Peu de temps ?** Le parcours court prend environ 30 minutes et montre l'essentiel : étapes 1 à 5, puis 10 et 11 (l'assistant), 23 et 24 (monotone, échanges pendant les défaillances) et 26 (instructions et codes couleur). Avant l'étape 10, lire le début de la partie B pour configurer l'assistant.

Pour chaque étape : ce qu'il faut faire, ce qu'on doit voir, une case à cocher et une zone de remarques. Vos remarques nous aident à améliorer l'application : ce qui ne marche pas, ce qui surprend, ce qui manque, ce qui serait plus pratique autrement.

Les demandes à l'assistant sont données à titre d'exemple : vous pouvez les reformuler à votre façon, c'est même l'intérêt.

**Coût** : avec l'API Claude, les parties B à F coûtent environ 1 à 2 \$ (de quelques centimes à 0,30 \$ par demande). Le reste de l'application n'utilise pas le LLM et ne coûte rien.

---

## A. À la main

### 1. Démarrage

Lancer `Dashboard RTE.exe` (voir le mode d'emploi pour l'alerte Windows au premier lancement).

**Attendu** : à gauche, le panneau **Sources** avec les dossiers `Simu 1` et `Simu 2` ; au centre, aucun onglet ; à droite, le panneau **Assistant** avec ses réglages.

- [ ] Fait
- Remarques :

### 2. Ouvrir les simulations

Cliquer sur **Open** devant `Simu 1`, puis devant `Simu 2`.

**Attendu** : chaque dossier affiche la liste de ses tables (une par fichier). La rubrique **All simus** réunit, pour chaque type de fichier, les deux simulations dans une même table, avec une colonne `simu` en plus.

- [ ] Fait
- Remarques :

### 3. Premier graphe

Cliquer sur la table `view_hour_area` de `Simu 1`.

Cliquer ensuite sur l'en-tête de la colonne `view_date` pour trier le tableau par date (du plus récent au plus ancien), puis une deuxième fois (du plus ancien au plus récent), puis une troisième fois pour retirer le tri.

**Attendu** : un onglet « Tab 1 » est créé, avec un tableau des données. Après le premier clic, la première ligne affiche la date **31/12/2026 23:00:00** ; après le deuxième, **01/01/2026 00:00:00** ; après le troisième, la flèche de tri disparaît de l'en-tête.

- [ ] Fait
- Remarques :

### 4. Régler le graphe

Ouvrir le panneau de configuration du graphe (bouton de configuration en haut à droite du graphe), puis :
- type **Y Line** (cliquer sur Datagrid pour ouvrir la liste des types de graphes) ;
- `view_date` dans **X Axis (Group By)** ;
- `metric_value` dans **Y Axis**, avec l'agrégat **sum** ;
- filtres `metric_id == LOAD` et `metric_location == fr_node`.

**Attendu** : la consommation horaire de la France sur l'année, tous scénarios additionnés : plus forte en hiver, plus faible en été, avec une oscillation chaque jour.

Essayer ensuite `scenario_id` dans **Series (Split By)** : une courbe par scénario.

- [ ] Fait
- Remarques :

### 5. Comparer les simulations

Cliquer sur la table `view_hour_area` de **All simus**, et la régler comme à l'étape 4, avec `simu` dans **Split By** (à la place de `scenario_id`).

**Attendu** : un second graphe dans l'onglet, avec une courbe par simulation.

Fermer ensuite `Simu 2` (bouton **Close**) : la courbe de Simu 2 disparaît. La rouvrir : elle revient.

- [ ] Fait
- Remarques :

### 6. Onglets et agencement

- **+** pour créer un onglet, double-clic sur son titre pour le renommer, **×** ou un clic avec la molette pour le fermer. Avec beaucoup d'onglets, la molette au-dessus de la barre d'onglets les fait défiler (vers le haut : vers la gauche ; vers le bas : vers la droite).
- Poignée **⠿** d'un graphe : le glisser à côté d'un autre graphe, ou entre deux rangées.
- Bord bas d'un graphe : changer sa hauteur. En tirant contre le bas de la zone des onglets, le graphe continue de grandir et la page défile ; en tirant contre le haut, il continue de rétrécir et la page remonte. Bord droit : changer sa largeur. Séparateur entre deux graphes : changer leur partage.
- Menu **⋯** d'un graphe : tailles précises, **Fit to window height** (hauteur de la fenêtre), et placement. Il s'affiche en entier même pour un bloc petit ou étroit.

**Attendu** : les graphes gardent leurs réglages quand on les déplace, et quand on change d'onglet puis qu'on revient.

- [ ] Fait
- Remarques :

### 7. Textes

Cliquer sur **+ Text**, à droite de la barre d'onglets, et écrire par exemple :

```
# Consommation de la France
Courbes de **LOAD** pour `fr_node`, *une par simulation*.

| Simulation | Rôle |
|---|---|
| Simu 1 | référence |
| Simu 2 | variante |
```

Puis **Ctrl+Entrée** (ou cliquer en dehors du bloc). Double-cliquer sur le texte pour le modifier, puis appuyer sur **Échap** : la modification est annulée.

Placer ensuite le texte au-dessus d'un graphe (poignée **⠿**), puis changer sa hauteur (bord bas), et revenir à la hauteur automatique avec **Fit to content** du menu **⋯**.

**Attendu** : un titre, du gras, de l'italique, du code et un tableau mis en forme. Le bloc prend juste la hauteur de son texte. Il se déplace et se redimensionne comme un graphe, et l'en-tête du bloc reprend sa première ligne.

- [ ] Fait
- Remarques :

### 8. Annuler et rétablir

1. Ouvrir le panneau de configuration d'un graphe, changer son type (par exemple passer en **Y Bar**), puis ajouter un filtre : faire glisser la colonne `scenario_id` dans la zone **Where** et saisir la valeur `0`. Fermer le panneau, puis agrandir ce graphe en tirant son bord bas.
2. Appuyer deux fois sur **Ctrl+Z** (ou cliquer sur `↶`, à droite de la barre d'onglets).
3. Appuyer deux fois sur **Ctrl+Y** (ou `↷`).
4. Supprimer l'onglet avec **×**, puis cliquer sur `↶`.

**Attendu** :
1. L'infobulle de `↶` indique « Undo: resize ».
2. Le graphe reprend sa hauteur, puis, au second Ctrl+Z, son type d'origine **et** perd son filtre (un seul passage dans le panneau = une seule étape).
3. Les deux modifications reviennent.
4. L'onglet revient avec ses graphes, leurs réglages et le texte.

- [ ] Fait
- Remarques :

### 9. Enregistrer une session

1. Sous le menu **Session** (en haut du panneau Sources), cliquer sur **▸ Description** et écrire une description au choix. Puis **Session**, **Save as...** : la fenêtre d'enregistrement de Windows s'ouvre dans le dossier des données d'exemple, à côté de `Simu 1` et `Simu 2`. Enregistrer à cet endroit sous le nom « Visite A ».
2. Modifier un graphe (par exemple son type), puis appuyer sur **Ctrl+S**.
3. **Session**, **New**, puis **Session**, **Open...**, et choisir `Visite A.rtedash`.

**Attendu** :
1. Le nom « Visite A » s'affiche à côté du menu.
2. Après la modification, un `•` suit le nom ; il disparaît après **Ctrl+S**, sans fenêtre d'enregistrement.
3. **New** vide le tableau de bord et la description (les simulations restent ouvertes) ; **Open...** retrouve les onglets, les graphes avec leurs réglages, le texte, l'agencement et la description, **sans `•`**.

- [ ] Fait
- Remarques :

---

## B. Avec l'assistant

Pour partir d'un tableau de bord vide : **Session**, **New** (la partie A reste dans `Visite A.rtedash`).

Configurer le fournisseur LLM (lien **Settings** du panneau Assistant, voir le mode d'emploi), puis cliquer sur **Save and test** : le panneau se ferme quand la connexion fonctionne.

Pendant une demande, chaque action de l'assistant s'affiche dans la discussion (✓ réussie, ✗ refusée, avec la raison), et les onglets et graphes apparaissent au fur et à mesure. Le bouton **Stop** interrompt la demande en cours ; le lien **New** démarre une nouvelle conversation (les onglets restent). Une demande très longue s'interrompt d'elle-même tous les 30 échanges avec le modèle pour vous demander **Continue** ou **Stop**.

Quelques conseils pour cette partie :
- **Vérifier chaque résultat** avant de le valider : l'assistant peut se tromper (par exemple garder une valeur par heure alors qu'on a demandé une valeur par jour). Il suffit alors de lui dire ce qui ne va pas (« l'axe X est encore par heure ») ou de cliquer sur **Reject** et de reformuler.
- Les demandes nomment l'onglet visé (« dans l'onglet de la France (fr_node) ») : au fil de la visite, plusieurs graphes parlent de la France, et « le graphe de la France » deviendrait ambigu.
- La conversation s'allonge à chaque demande, et chaque appel au modèle la renvoie en entier : les demandes deviennent plus lentes (et plus chères avec Claude). Quand elle devient longue, un rappel au-dessus de la zone de saisie propose d'en commencer une nouvelle. Dans cette visite, plusieurs étapes le rappellent aussi (**New**) : elles ne dépendent pas de la conversation.

### 10. La demande de démonstration

> Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus.

**Attendu** (30 à 60 secondes) :
- un onglet par pays, nommé avec le code de lieu utilisé, par exemple « France (fr_node) », et dans chacun une courbe par simulation ;
- dans sa réponse, l'assistant explique comment il a associé les codes aux pays, et qu'il montre la **moyenne sur les scénarios** (son choix quand on ne précise rien) ;
- les modifications sont en **aperçu** : un bandeau orange au-dessus des onglets les résume (par exemple « 7 tabs added, 7 blocks added »), et un point orange suit le titre de chaque onglet ajouté ;
- sous la réponse, une ligne grise indique ce que la demande a consommé (appels au modèle, tokens envoyés et produits ; voir étape 12).

Vérifier sur un ou deux onglets que le code du titre correspond bien au filtre du graphe, et que le pays est le bon : `al_node` est l'Albanie, mais l'assistant le prend parfois pour la Belgique (le lui dire suffit : « al_node, c'est l'Albanie »). **Ne pas valider tout de suite.**

- [ ] Fait
- Remarques :

### 11. Affiner, rejeter, valider

1. Sans valider, demander :
   > Ne garde que le scénario 0 dans tous les graphes.
2. Cliquer sur **Reject**.
3. Appuyer sur **Ctrl+Z**.
4. Cliquer sur **Validate**.

**Attendu** :
1. Les graphes changent ; le bandeau reste ouvert (il compte toujours « 7 tabs added » : des onglets ajoutés puis modifiés restent des ajouts).
2. Le tableau de bord redevient celui d'avant la première demande (vide), et la discussion note le rejet.
3. Le rejet est annulé : les modifications des deux demandes reviennent d'un coup, avec le bandeau, et la discussion le note (« Changes brought back »). L'assistant est prévenu à la demande suivante que le tableau de bord a changé sans lui (rejet, annulation ou modification à la main).
4. Le bandeau disparaît et la discussion note « Changes validated. ». Les modifications restent annulables avec **Ctrl+Z**, comme les vôtres.

Dans la suite, cliquer sur **Validate** quand le résultat convient (ou **Reject**, puis reformuler la demande).

- [ ] Fait
- Remarques :

### 12. Tokens consommés

1. Regarder la ligne grise sous la dernière réponse de l'assistant, puis passer la souris dessus.
2. Regarder **Σ** dans l'en-tête de la discussion, puis passer la souris dessus.
3. Cliquer sur **New** (en haut de la discussion), puis faire une petite demande (par exemple « Quelles simulations sont disponibles ? »).

**Attendu** :
1. La ligne indique le nombre d'appels au modèle et les tokens envoyés et produits (par exemple « 3 calls · 25k in · 600 out ») ; l'infobulle donne les nombres exacts.
2. **Σ** donne le total de la conversation, plus grand que celui d'une seule demande.
3. **New** vide la discussion et retire **Σ** (les onglets restent) ; après la nouvelle demande, **Σ** revient avec le seul total de cette demande : environ 28k tokens en 2 appels pour une question simple, car la consigne et la description des outils sont envoyées à chaque appel. Une conversation de toute la partie B sans **New** dépasse le million de tokens.

- [ ] Fait
- Remarques :

### 13. Taille du panneau

1. Tirer le bord gauche du panneau de l'assistant vers la gauche, puis double-cliquer sur ce bord.
2. Cliquer sur `⤢` dans l'en-tête de la discussion, puis de nouveau sur `⤢`.
3. Cliquer sur `»`, puis sur la bande « Assistant » à droite.
4. Écrire dans le champ de saisie plusieurs lignes (**Maj+Entrée** pour passer à la ligne), sans envoyer, puis les effacer.

**Attendu** :
1. Le panneau s'élargit et les graphes se resserrent ; le double-clic lui rend sa largeur d'origine.
2. Le panneau prend la moitié de la fenêtre (moins sur un petit écran : le tableau de bord garde au moins 350 px), puis reprend sa largeur.
3. Le panneau se replie en une bande étroite et le tableau de bord prend toute la largeur ; un clic le rouvre, avec la discussion intacte.
4. Le champ grandit avec le texte, puis défile ; il reprend sa taille une fois vidé.

- [ ] Fait
- Remarques :

### 14. Questions sur les données

> Sans rien créer : combien y a-t-il de scénarios dans chacune des simus, et quels pays ? Réponds ici, dans la discussion.

**Attendu** : une réponse mise en forme (liste ou tableau) dans la discussion, sans rien modifier au tableau de bord. L'assistant compte les valeurs distinctes des colonnes : il ne lit jamais les valeurs de mesure (`metric_value`). Sans « sans rien créer », il peut comprendre « tableau » comme un tableau à ajouter au tableau de bord.

- [ ] Fait
- Remarques :

### 15. Calculs sur les séries

Avant de commencer : cliquer sur **New** dans la discussion (les onglets restent).

> Dans un nouvel onglet « Cumul », montre le cumul de la consommation de la France sur la période, une courbe par simu, pour le scénario 0.

puis :

> Ajoute à côté la moyenne glissante sur 24 heures.

**Attendu** : des courbes croissantes pour le cumul, et des courbes lissées pour la moyenne glissante (l'oscillation de chaque jour disparaît, il reste les saisons et les semaines), côte à côte.

- [ ] Fait
- Remarques :

### 16. Tableau de synthèse

> Fais un tableau du total de LOAD par lieu et par simu pour le scénario 0, trié du plus grand au plus petit, avec des barres dans les cellules.

**Attendu** : un tableau avec une ligne par lieu, une colonne par simulation et une barre dans chaque cellule (avec ou sans la valeur, selon le modèle : on peut demander ensuite d'afficher les valeurs).

- [ ] Fait
- Remarques :

### 17. Colonnes calculées

> Fais une heatmap de la consommation de la France pour Simu 1 : le mois en X, l'heure de la journée en Y.

puis :

> Fais un graphe en barres de la consommation de la France par mois, séparée en heures pleines (8 h - 20 h) et heures creuses, en GWh, pour les deux simus.

**Attendu** : l'assistant crée lui-même les colonnes dont il a besoin (mois, heure, catégorie heures pleines / creuses, conversion d'unité) et l'explique dans sa réponse. La heatmap a 12 colonnes (une par mois) et 24 lignes : la pointe du soir et l'hiver ressortent ; le graphe en barres, 12 groupes de barres (un par mois), séparés par simulation. Ordre de grandeur : en janvier, environ 40 000 GWh pour la France (heures pleines et creuses réunies).

**À vérifier** : il arrive que l'assistant crée la colonne du mois mais garde la date et l'heure sur l'axe X (heatmap en bandes diagonales, ou des milliers de barres au lieu de 12), tout en annonçant un regroupement. Ou qu'il réunisse les deux simulations dans les mêmes barres. Le lui dire, par exemple « En X, mets seulement le mois » ou « Les deux simus sont mélangées : il faut des barres séparées pour Simu 1 et Simu 2 » ou « Les valeurs sont mille fois trop grandes : la conversion en GWh manque » : il corrige en général du premier coup.

Pour finir, demander par exemple « Rapproche les barres Simu 1 et Simu 2 d'un même mois et écarte les mois entre eux » : l'assistant règle l'espacement des groupes de barres (réglage `group_pad`, aussi dans l'onglet Style du graphe).

- [ ] Fait
- Remarques :

### 18. Mise en forme

Avant de commencer : cliquer sur **New** dans la discussion (les onglets restent).

> Dans l'onglet de la France (fr_node), mets la légende du graphe en haut à gauche et affiche les nombres entiers, sans abréviation.

**Attendu** : la légende passe en haut à gauche et l'axe affiche « 60 000 » au lieu de « 60.0K » (le séparateur des milliers suit la langue de Windows). L'assistant modifie l'onglet nommé même s'il n'est pas affiché : cliquer sur son titre (marqué d'un point orange) pour voir le résultat.

- [ ] Fait
- Remarques :

### 19. Agencement par l'assistant

> Dans l'onglet de la France (fr_node), ajoute à côté du graphe un tableau du total de LOAD de la France par simu.

puis :

> Mets ces deux graphes l'un sous l'autre, et réduis la hauteur du tableau à 250 px.

puis :

> Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet, deux par ligne, et supprime les onglets devenus vides.

**Attendu** : les graphes sont déplacés sans perdre leurs réglages.

- [ ] Fait
- Remarques :

### 20. Textes par l'assistant

> Dans l'onglet de la France (fr_node), ajoute au-dessus du graphe un titre « Consommation de la France » et une phrase qui explique ce que montre le graphe.

puis :

> Mets ce texte à gauche du graphe, avec 30 % de la largeur, et complète-le avec la liste des filtres utilisés par le graphe.

puis :

> Ajoute sous le graphe un court texte « Source : données factices ».

**Attendu** : les textes sont créés à la bonne place (au-dessus, à côté, en dessous), mis en forme (titre, liste), et décrivent le graphe (métrique, lieu, filtres) sans donner de valeurs chiffrées : l'assistant ne voit pas les valeurs.

- [ ] Fait
- Remarques :

### 21. Modifier à la main, puis demander à l'assistant

Changer à la main le type d'un graphe (par exemple passer en **Y Bar**), puis demander à l'assistant une modification de ce même graphe en nommant son onglet, par exemple :

> Dans l'onglet du Royaume-Uni, affiche le scénario 1 au lieu du scénario 0.

**Attendu** : la modification est faite et votre changement manuel est conservé (l'assistant est prévenu que le tableau de bord a changé et le relit).

- [ ] Fait
- Remarques :

### 22. Demandes imprécises ou impossibles

Avant de commencer : cliquer sur **New** dans la discussion (les onglets restent).

> Montre la consommation de la Belgique.

> Montre-moi les prix.

**Attendu** : pour la Belgique, absente des données d'exemple, l'assistant dit qu'elle n'y est pas et liste les lieux disponibles. Il lui arrive d'essayer d'abord un code (`be_node`) et de laisser un onglet avec un graphe vide : **Reject** le retire. Pour les prix, il choisit une métrique et un lieu, ou fait la moyenne de tous les lieux, et annonce ses hypothèses ; ou il demande une précision.

- [ ] Fait
- Remarques :

---

## C. Aller plus loin qu'un graphe

Un graphe lit une seule table et la résume une seule fois. Pour aller plus loin, l'application crée des **tables dérivées**, à la main ou par l'assistant.

Avant de commencer : cliquer sur **New** dans la discussion, puis créer un onglet avec `+`. `Simu 1` et `Simu 2` doivent être ouvertes.

### 23. Monotone, à la main

1. En bas du panneau Sources, rubrique **Derived tables**, cliquer sur **+ Duration curve**.
2. Nom : « Monotone France ». Table : `All simus / view_hour_area`. Conditions : `metric_id == LOAD`, puis **+ Add a condition** et `metric_location == fr_node`.
3. **Create**, lire le message, puis **Close**.
4. Supprimer la table avec `×`, puis **Ctrl+Z**.

**Attendu** :
- Le message rappelle que les 2 scénarios sont triés ensemble.
- La courbe s'ajoute d'elle-même à l'onglet actif dès **Create** ; un clic sur « Monotone France » dans la liste en ajouterait une autre.
- Le graphe montre une courbe décroissante par simulation, de 0 à 100 % du temps ; celle de la Simu 2 est au-dessus.
- À la suppression, le graphe affiche « Unknown table » ; **Ctrl+Z** ramène la table et la courbe.

- [ ] Fait
- Remarques :

### 24. Échanges pendant les défaillances

> Dans la Simu 1, montre le profil horaire moyen des échanges entre la France et ses voisins aux heures où la France est en défaillance.

**Attendu** : l'assistant crée une table dérivée (visible dans **Derived tables**), puis un graphe par heure et par liaison. Les défaillances n'ont lieu que de 17 h à 23 h : les courbes s'arrêtent à ces heures, avec un maximum en soirée. À 20 h : environ 2 850 MW sur `ch_fr_link`, 2 760 sur `de_fr_link`, 2 430 sur `es_fr_link` et −3 670 sur `fr_uk_link`. Le signe est positif du premier pays vers le second : la France importe donc sur les quatre liaisons. La moyenne ne porte que sur les heures de défaillance : la table dérivée ne contient qu'elles. **Reject** retire le graphe et la table.

La même jointure se fait à la main avec **+ Join** (mode d'emploi, section 3).

- [ ] Fait
- Remarques :

### 25. Épisodes et quantiles

> Combien d'épisodes de défaillance la France connaît-elle en moyenne, selon leur durée ? Un graphe qui compare les deux simus.

> Pour la consommation de la France dans la Simu 1, montre au cours du temps, en janvier, la médiane et les quantiles 5 % et 95 % sur les scénarios.

**Attendu** : pour les épisodes, des barres par durée en heures, une par simulation, côte à côte. Moyennes par scénario dans la Simu 1 : 3,5 épisodes d'une heure, 0,5 de 4 heures, 2,5 de 5 heures et 0,5 de 7 heures. Pour les quantiles, trois courbes proches sur le mois de janvier, avec la date en axe : les données d'exemple n'ont que 2 scénarios.

- [ ] Fait
- Remarques :

---

## D. Adapter l'assistant à son métier

### 26. Instructions et codes couleur

1. Cliquer sur **Instructions** dans l'en-tête de la discussion. Lire le profil **Antares**, puis faire défiler ses couleurs.
2. Cliquer sur **+ Add a colour**. Écrire « Simu 1 » comme libellé, taper `rgb(0, 102, 204)` dans le champ de droite, puis cliquer ailleurs. Ajouter une deuxième ligne « Simu 2 », avec une couleur choisie dans le carré.
3. Onglet **This session** : écrire « Écris les titres des graphes en majuscules. » Cliquer sur **Save**, puis sur **Close**.
4. Cliquer sur **New** dans la discussion, puis demander :

> Dans un nouvel onglet, la consommation (LOAD) de la France pour les deux simus, une couleur par simu.

Puis :

> Dans un nouvel onglet, la production de la France par mois et par filière dans la Simu 1, en barres empilées, avec mes codes couleur.

Ouvrir le menu **⋯** de ce graphe et décocher **Use colour codes**, puis la recocher. Ouvrir ensuite le panneau de configuration du graphe et changer la couleur de `metric_value` à la main, puis faire **Ctrl+Z**.

5. Rouvrir **Instructions**, choisir **None** dans **Active profile**, **Save**, **Close**. Cliquer sur **New**, puis demander :

> Dans un nouvel onglet, la consommation (LOAD) de l'Espagne pour les deux simus.

Pour finir, remettre **Antares** comme profil actif et, dans **This session**, remplacer la consigne par « Écris les titres des graphes en français. », pour que la suite de la visite n'ait plus de titres en majuscules (**Save**, **Close**).

**Attendu** :
1. Le profil décrit les colonnes habituelles, la moyenne sur les scénarios et les libellés des filières. Les couleurs (63) sont celles du rapport d'exemple : filières, échanges, pays.
2. Le code tapé devient `#0066cc` et le carré prend cette couleur. Un code invalide (par exemple `bleu`) s'affiche en rouge, et **Save** le refuse avec un message.
3. Un point suit **This session**. Les instructions de session seront enregistrées avec la session (étape 29).
4. Le titre du graphe est en majuscules. Chaque simu a sa couleur (bleu `#0066cc` pour Simu 1). L'assistant fait la moyenne sur les scénarios et le dit. Dans le graphe par filière, avec une barre par mois, chaque filière a la couleur du rapport d'exemple (nucléaire jaune, gaz orange…), et le menu **⋯** montre **Use colour codes** cochée, avec le nombre de couleurs, puis la liste « valeur → libellé → couleur » (par exemple `nuclear → Nucleaire`). Décochée : couleurs habituelles de Perspective ; recochée : codes de retour. Couleur changée à la main : la case se décoche seule ; **Ctrl+Z** rend les codes.
5. Sans profil, l'assistant n'a plus ni les explications sur les scénarios, ni les codes couleur : les courbes reprennent les couleurs habituelles, et l'assistant peut additionner les scénarios, ou en faire la moyenne sans le dire. C'est ce que le profil lui apprend.

- [ ] Fait
- Remarques :

---

## E. Joindre un rapport

### 27. Refaire les graphes d'un rapport

Le dossier `Documentation` contient un petit rapport fictif, `RAPPORT_EXEMPLE.html` (deux graphes : consommation annuelle par pays, prix mensuel en France), fait pour les données d'exemple. On peut l'ouvrir dans un navigateur pour le voir. Cliquer d'abord sur **New** dans la discussion.

1. Cliquer sur **📎** (à gauche du champ de saisie) et choisir `RAPPORT_EXEMPLE.html`, ou le glisser sur le panneau de l'assistant.
2. Cliquer sur **View**, parcourir le texte, puis **Close**. Cocher **Include the paragraphs (numbers masked)** et cliquer de nouveau sur **View**.
3. Demander :
   > Voici notre rapport. Refais ses graphes sur nos données, pour Simu 1, dans un nouvel onglet.
4. Lire le plan proposé, puis répondre pour le valider ou le corriger, par exemple : « Ok, vas-y, mais pour le graphe 1 fais des barres comme dans le rapport, en GWh. »
5. Vérifier les deux graphes, et demander une correction si besoin.
6. Joindre un autre fichier, puis cliquer sur **✕**.

**Attendu** :
1. Le fichier apparaît au-dessus du champ de saisie : « 2 charts, 0 tables », et une estimation des tokens (avec Claude, un avertissement orange : le contenu part chez un fournisseur externe).
2. On voit exactement ce qui sera envoyé : les titres, puis pour chaque graphe son titre, ses axes, son type et ses séries ; **aucune valeur**. Avec la case cochée, le texte des paragraphes s'ajoute, chaque nombre remplacé par `#`.
3. Le message porte 📎 et le nom du fichier. L'assistant lit les données mais **ne crée rien** : il répond par un plan, une ligne par graphe (table, mesure, calcul, filtres et axes ; pays du rapport → codes des données), et finit par une question.
4. L'assistant crée un onglet avec les deux graphes, en tenant compte de la correction, et le tout reste en aperçu jusqu'à **Validate**.
5. Le prix doit avoir **une valeur par mois** (12 points), plus élevée en hiver (janvier, avec ses heures de défaillance, autour de 160 €/MWh). S'il a une valeur par heure ou par jour : « Le graphe des prix doit avoir une valeur par mois, s'il te plaît. » Consommation : environ 410 000 GWh par an pour la France ; environ 17 000 indique qu'il a additionné les moyennes de la table journalière (« Utilise la table horaire ») ; le double indique une somme sur les deux scénarios au lieu de leur moyenne (« Fais la moyenne sur les scénarios, comme dans le rapport »).
6. Le fichier joint disparaît ; rien n'est envoyé.

Avec un vrai rapport d'étude (R Markdown avec des graphes Plotly), demander une section précise (« Refais la première section ») : l'assistant marque « ne peut pas être fait » ce que les données ne permettent pas, avec la raison. Les données d'exemple n'ont que quelques pays et quelques mesures : sur vos propres simulations, le plan est plus complet. Avec Qwen, compter quelques minutes pour une section, et vérifier chaque graphe.

Si l'assistant répond que sa réponse était trop longue et a été coupée, renvoyer le même message.

La suite de la visite ne dépend pas de cette étape.

- [ ] Fait
- Remarques :

---

## F. À vous de jouer

### 28. Vos propres demandes

Essayer les graphes et les questions qui vous seraient utiles au quotidien.

- Remarques :

---

## G. Retrouver et partager son travail

Cette partie vient en dernier : elle fait fermer l'application, et les réglages du LLM sont alors à ressaisir.

### 29. Enregistrer, fermer, reprendre

1. **Ctrl+S** : la fenêtre d'enregistrement s'ouvre (le tableau de bord fait depuis la partie B n'a pas encore de fichier). Enregistrer à côté de `Simu 1` et `Simu 2` sous le nom « Visite ».
2. Modifier un graphe, puis fermer l'application.
3. Cliquer sur **Cancel** dans l'alerte, appuyer sur **Ctrl+S**, puis fermer l'application.
4. Relancer l'application, puis **Session**, **Open...**, et choisir `Visite.rtedash`.

**Attendu** :
1. Le nom « Visite » s'affiche à côté du menu **Session**.
2. Une alerte prévient que le tableau de bord n'est pas enregistré.
3. L'application se ferme sans alerte.
4. La fenêtre rouvre à la même taille et à la même place, le panneau de l'assistant garde sa largeur. La session retrouve tous les onglets faits depuis la partie B, et les tables dérivées, qui sont recalculées. La conversation avec l'assistant est vide, et ses réglages sont à ressaisir (ils ne sont jamais enregistrés).

- [ ] Fait
- Remarques :

### 30. Partager une session

1. Dans l'Explorateur Windows, créer un dossier (par exemple `Documents\Partage test`), et y copier `Visite.rtedash` et le dossier `Simu 2` seulement.
2. Dans l'application, **Session**, **Open...**, et choisir la copie de `Visite.rtedash`.

**Attendu** : la racine de données devient `Partage test`, `Simu 2` est rouvert, et un message signale que `Simu 1` est introuvable. Les graphes de **All simus** n'ont plus que `Simu 2`. Ceux faits sur la table de `Simu 1` seule, s'il y en a (ceux des étapes 24 et 27, par exemple), affichent « Unknown table », et leurs tables dérivées « not available ». Le message d'ouverture rappelle aussi que la session contient des instructions pour l'assistant (celles de l'étape 26) : on les retrouve dans **Instructions**, onglet **This session**.

En pratique, on transmet la session avec les dossiers de simulation qu'elle utilise (ou on indique où les trouver) : la session ne contient aucune donnée, seulement la description du tableau de bord.

- [ ] Fait
- Remarques :
