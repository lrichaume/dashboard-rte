# Dashboard RTE : visite guidée

Ce parcours fait le tour des fonctionnalités de l'application en une heure et demie environ, sur les **données d'exemple** livrées avec elle (dossiers `Simu 1` et `Simu 2`, valeurs factices sur une semaine). L'installation, la configuration et les limites de cette version sont décrites dans le mode d'emploi (`MODE_EMPLOI.md`).

Le parcours suit l'usage habituel de l'outil :
- **A. À la main** : ouvrir des simulations, construire un tableau de bord, annuler, l'enregistrer ;
- **B. Avec l'assistant** : demander des graphes en langage courant, vérifier et valider ses modifications ;
- **C. Le panneau de l'assistant** : tokens consommés, taille du panneau ;
- **D. Joindre un rapport** : retrouver les graphes d'un rapport d'étude sur ses propres données ;
- **E. Retrouver et partager son travail** : sessions.

Pour chaque étape : ce qu'il faut faire, ce qu'on doit voir, une case à cocher et une zone de remarques. Vos remarques nous aident à améliorer l'application : ce qui ne marche pas, ce qui surprend, ce qui manque, ce qui serait plus pratique autrement.

Les demandes à l'assistant sont données à titre d'exemple : vous pouvez les reformuler à votre façon, c'est même l'intérêt.

**Coût** : avec l'API Claude, les parties B à D coûtent environ 1 à 2 $ (de quelques centimes à 0,30 $ par demande). Le reste de l'application n'utilise pas le LLM et ne coûte rien.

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

Cliquer ensuite sur l'en-tête de la colonne `view_date` pour trier le tableau par date (du plus récent au plus ancien), puis une seconde fois (du plus ancien au plus récent).

**Attendu** : un onglet « Tab 1 » est créé, avec un tableau des données. Après le premier clic, la première ligne affiche la date **07/01/2026 23:00:00** ; après le second, **01/01/2026 00:00:00**.

- [ ] Fait
- Remarques :

### 4. Régler le graphe

Ouvrir le panneau de configuration du graphe (bouton de configuration en haut à gauche du graphe), puis :
- type **Y Line** ;
- `view_date` dans **Group By** ;
- `metric_value` dans les colonnes, avec l'agrégat **sum** ;
- filtres `metric_id == LOAD` et `metric_location == fr_node`.

**Attendu** : la consommation horaire de la France sur la semaine, tous scénarios additionnés.

Essayer ensuite `scenario_id` dans **Split By** : une courbe par scénario.

- [ ] Fait
- Remarques :

### 5. Comparer les simulations

Cliquer sur la table `view_hour_area` de **All simus**, et la régler comme à l'étape 4, avec `simu` dans **Split By** (à la place de `scenario_id`).

**Attendu** : un second graphe dans l'onglet, avec une courbe par simulation.

Fermer ensuite `Simu 2` (bouton **Close**) : la courbe de Simu 2 disparaît. La rouvrir : elle revient.

- [ ] Fait
- Remarques :

### 6. Onglets et agencement

- **+** pour créer un onglet, double-clic sur son titre pour le renommer, **×** pour le fermer.
- Poignée **⠿** d'un graphe : le glisser à côté d'un autre graphe, ou entre deux rangées.
- Bord bas d'un graphe : changer sa hauteur. En tirant contre le bas de la zone des onglets, le graphe continue de grandir et la page défile ; en tirant contre le haut, il continue de rétrécir et la page remonte. Bord droit : changer sa largeur. Séparateur entre deux graphes : changer leur partage.
- Menu **⋯** d'un graphe : tailles précises, **Fit to window height** (hauteur de la fenêtre), et placement.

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

### 10. La demande de démonstration

> Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus.

**Attendu** (30 à 60 secondes) :
- un onglet par pays, nommé avec le code de lieu utilisé, par exemple « France (fr_node) », et dans chacun une courbe par simulation ;
- dans sa réponse, l'assistant explique comment il a associé les codes aux pays, et qu'il montre la **moyenne sur les scénarios** (son choix quand on ne précise rien) ;
- les modifications sont en **aperçu** : un bandeau orange au-dessus des onglets les résume (par exemple « 7 tabs added, 7 blocks added »), et un point orange suit le titre de chaque onglet ajouté ;
- sous la réponse, une ligne grise indique ce que la demande a consommé (appels au modèle, tokens envoyés et produits ; voir partie C).

Vérifier sur un ou deux onglets que le code du titre correspond bien au filtre du graphe. **Ne pas valider tout de suite.**

- [ ] Fait
- Remarques :

### 11. Affiner, rejeter, valider

1. Sans valider, demander :
   > Ne garde que le scénario 0 dans tous les graphes.
2. Cliquer sur **Reject**.
3. Appuyer sur **Ctrl+Z**.
4. Cliquer sur **Validate**.

**Attendu** :
1. Les graphes changent ; le bandeau reste et cumule les deux demandes.
2. Le tableau de bord redevient celui d'avant la première demande (vide), et la discussion note le rejet.
3. Le rejet est annulé : les modifications des deux demandes reviennent d'un coup, avec le bandeau.
4. Le bandeau disparaît et la discussion note « Changes validated. ». Les modifications restent annulables avec **Ctrl+Z**, comme les vôtres.

Dans la suite, cliquer sur **Validate** quand le résultat convient (ou **Reject**, puis reformuler la demande).

- [ ] Fait
- Remarques :

### 12. Questions sur les données

> Combien y a-t-il de scénarios dans chacune des simus, et quels pays ? Réponds par un tableau.

**Attendu** : une réponse sous forme de tableau, sans rien modifier au tableau de bord. L'assistant compte les valeurs distinctes des colonnes : il ne lit jamais les valeurs de mesure (`metric_value`).

- [ ] Fait
- Remarques :

### 13. Calculs sur les séries

> Dans un nouvel onglet « Cumul », montre le cumul de la consommation de la France sur la période, une courbe par simu, pour le scénario 0.

puis :

> Ajoute à côté la moyenne glissante sur 24 heures.

**Attendu** : des courbes croissantes pour le cumul, et des courbes lissées pour la moyenne glissante, côte à côte.

- [ ] Fait
- Remarques :

### 14. Tableau de synthèse

> Fais un tableau du total de LOAD par lieu et par simu pour le scénario 0, trié du plus grand au plus petit, avec des barres dans les cellules.

**Attendu** : une ligne par lieu, une colonne par simulation, avec une barre et la valeur dans chaque cellule.

- [ ] Fait
- Remarques :

### 15. Colonnes calculées

> Fais une heatmap de la consommation de la France pour Simu 1 : la date en X, l'heure de la journée en Y.

puis :

> Sépare la consommation de la France en heures pleines (8 h - 20 h) et heures creuses, en GWh, pour les deux simus.

**Attendu** : l'assistant crée lui-même les colonnes dont il a besoin (date, heure, catégorie heures pleines / creuses, conversion d'unité) et l'explique dans sa réponse. La heatmap utilise la table de `Simu 1` (et non celle de **All simus**).

Astuce : pour l'axe des X, « la date » et « le jour de la semaine » donnent deux graphes différents ; « le jour » seul est ambigu.

- [ ] Fait
- Remarques :

### 16. Mise en forme

> Sur le graphe de la France, mets la légende en haut à gauche et affiche les nombres en format compact.

puis :

> Mets la courbe de Simu 1 en bleu et celle de Simu 2 en rouge.

**Attendu** : la mise en forme est appliquée. Pour les couleurs, l'assistant peut expliquer qu'il a dû réorganiser le graphe, car une couleur ne se règle que par colonne et non par courbe.

- [ ] Fait
- Remarques :

### 17. Agencement par l'assistant

> Dans l'onglet de la France, ajoute à côté du graphe un tableau du total de LOAD de la France par simu.

puis :

> Mets ces deux graphes l'un sous l'autre, et réduis la hauteur du tableau à 250 px.

puis :

> Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet, deux par ligne, et supprime les onglets devenus vides.

**Attendu** : les graphes sont déplacés sans perdre leurs réglages.

- [ ] Fait
- Remarques :

### 18. Textes par l'assistant

> Dans l'onglet de la France, ajoute au-dessus du graphe un titre « Consommation de la France » et une phrase qui explique ce que montre le graphe.

puis :

> Mets ce texte à gauche du graphe, avec 30 % de la largeur, et complète-le avec la liste des filtres utilisés par le graphe.

puis :

> Ajoute sous le graphe un court texte « Source : données factices ».

**Attendu** : les textes sont créés à la bonne place (au-dessus, à côté, en dessous), mis en forme (titre, liste), et décrivent le graphe (métrique, lieu, filtres) sans donner de valeurs chiffrées : l'assistant ne voit pas les valeurs.

- [ ] Fait
- Remarques :

### 19. Modifier à la main, puis demander à l'assistant

Changer à la main le type d'un graphe (par exemple passer en **Y Bar**), puis demander à l'assistant une modification de ce même graphe en nommant son onglet, par exemple :

> Dans l'onglet du Royaume-Uni, ajoute un filtre sur le scénario 1.

**Attendu** : la modification est faite et votre changement manuel est conservé (l'assistant est prévenu que le tableau de bord a changé et le relit).

- [ ] Fait
- Remarques :

### 20. Demandes imprécises ou impossibles

> Montre la consommation de la Belgique.

> Montre-moi les prix.

**Attendu** : pour la Belgique, absente des données d'exemple, l'assistant le dit au lieu de créer un graphe vide. Pour les prix, il choisit une métrique et l'annonce, ou demande une précision.

- [ ] Fait
- Remarques :

### 21. Vos propres demandes

Essayer les graphes et les questions qui vous seraient utiles au quotidien.

- Remarques :

---

## C. Le panneau de l'assistant

### 22. Tokens consommés

1. Regarder la ligne grise sous la dernière réponse de l'assistant, puis passer la souris dessus.
2. Regarder **Σ** dans l'en-tête de la discussion, puis passer la souris dessus.
3. Cliquer sur **New** (en haut de la discussion), puis faire une petite demande (par exemple « Quelles simulations sont disponibles ? »).

**Attendu** :
1. La ligne indique le nombre d'appels au modèle et les tokens envoyés et produits (par exemple « 3 calls · 25k in · 600 out ») ; l'infobulle donne les nombres exacts.
2. **Σ** donne le total de la conversation, plus grand que celui d'une seule demande.
3. **New** vide la discussion et retire **Σ** (les onglets restent) ; après la nouvelle demande, **Σ** revient avec le seul total de cette demande : une dizaine de milliers de tokens pour une question simple, car la consigne et la description des outils sont envoyées à chaque appel. D'où l'intérêt de **New** quand on change de sujet.

- [ ] Fait
- Remarques :

### 23. Taille du panneau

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

---

## D. Joindre un rapport

### 24. Refaire une section d'un rapport

Il faut un rapport d'étude en HTML (par exemple un rapport R Markdown avec des graphes Plotly) ; à défaut, un fichier `.txt` avec quelques consignes. Cliquer d'abord sur **New** dans la discussion.

1. Cliquer sur **📎** (à gauche du champ de saisie) et choisir le rapport, ou le glisser sur le panneau de l'assistant.
2. Cliquer sur **View**, parcourir le texte, puis **Close**. Cocher **Include the paragraphs (numbers masked)** et cliquer de nouveau sur **View**.
3. Demander : « Voici notre rapport. Refais la première section sur nos données, dans un nouvel onglet. » (ou une section précise du rapport).
4. Lire le plan proposé, puis répondre, par exemple : « Ok, fais ce qui est faisable comme tu le proposes, et ignore le reste. » (ou corriger une ligne du plan).
5. Joindre un autre fichier, puis cliquer sur **✕**.

**Attendu** :
1. Le fichier apparaît au-dessus du champ de saisie avec le nombre de graphes et de tableaux trouvés et une estimation des tokens (avec Claude, un avertissement orange : le contenu part chez un fournisseur externe).
2. On voit exactement ce qui sera envoyé : le plan du rapport, avec les titres, puis pour chaque graphe son titre, ses axes, son type et les noms de ses séries, et pour chaque tableau ses colonnes ; **aucune valeur**. Avec la case cochée, le texte des paragraphes s'ajoute, chaque nombre remplacé par `#`.
3. Le message porte 📎 et le nom du fichier. L'assistant lit les données mais **ne crée rien** : il répond par un plan, une ligne par graphe du rapport (table, mesure ou « ne peut pas être fait » avec la raison, calcul, filtres et axes), et finit par une question.
4. L'assistant crée les graphes du plan, avec les corrections demandées, annonce les correspondances retenues (noms du rapport → valeurs des données) et rappelle ce qu'il n'a pas fait. Le tout reste en aperçu jusqu'à **Validate**. Avec Qwen, compter quelques minutes pour une section.
5. Le fichier joint disparaît ; rien n'est envoyé.

Les données d'exemple ne couvrent qu'une semaine et quelques mesures : beaucoup de graphes d'un vrai rapport seront marqués « ne peut pas être fait ». Sur vos propres simulations, le plan est plus complet.

- [ ] Fait
- Remarques :

---

## E. Retrouver et partager son travail

### 25. Enregistrer, fermer, reprendre

1. **Ctrl+S** : la fenêtre d'enregistrement s'ouvre (le tableau de bord de la partie B n'a pas encore de fichier). Enregistrer à côté de `Simu 1` et `Simu 2` sous le nom « Visite ».
2. Modifier un graphe, puis fermer l'application.
3. Cliquer sur **Cancel** dans l'alerte, appuyer sur **Ctrl+S**, puis fermer l'application.
4. Relancer l'application, puis **Session**, **Open...**, et choisir `Visite.rtedash`.

**Attendu** :
1. Le nom « Visite » s'affiche à côté du menu **Session**.
2. Une alerte prévient que le tableau de bord n'est pas enregistré.
3. L'application se ferme sans alerte.
4. La fenêtre rouvre à la même taille et à la même place, le panneau de l'assistant garde sa largeur. La session retrouve tous les onglets des parties B et D. La conversation avec l'assistant est vide, et ses réglages sont à ressaisir (ils ne sont jamais enregistrés).

- [ ] Fait
- Remarques :

### 26. Partager une session

1. Dans l'Explorateur Windows, créer un dossier (par exemple `Documents\Partage test`), et y copier `Visite.rtedash` et le dossier `Simu 2` seulement.
2. Dans l'application, **Session**, **Open...**, et choisir la copie de `Visite.rtedash`.

**Attendu** : la racine de données devient `Partage test`, `Simu 2` est rouvert, et un message signale que `Simu 1` est introuvable. Les graphes faits sur `Simu 1` seule (la heatmap de l'étape 15) affichent « Unknown table » ; ceux de **All simus** n'ont plus que `Simu 2`.

En pratique, on transmet la session avec les dossiers de simulation qu'elle utilise (ou on indique où les trouver) : la session ne contient aucune donnée, seulement la description du tableau de bord.

- [ ] Fait
- Remarques :
