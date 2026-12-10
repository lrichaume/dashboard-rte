# Dashboard RTE : visite guidée

Ce parcours fait le tour des fonctionnalités de l'application en une heure environ, sur les **données d'exemple** livrées avec elle (dossiers `Simu 1` et `Simu 2`, valeurs factices). L'installation, la configuration et les limites de cette version sont décrites dans le mode d'emploi (`MODE_EMPLOI.md`). Le tableau de bord s'enregistre dans une session (étape 19), pour le reprendre plus tard ou le partager.

Pour chaque étape : ce qu'il faut faire, ce qu'on doit voir, une case à cocher et une zone de remarques. Vos remarques nous aident à améliorer l'application : ce qui ne marche pas, ce qui surprend, ce qui manque, ce qui serait plus pratique autrement.

Les demandes à l'assistant sont données à titre d'exemple : vous pouvez les reformuler à votre façon, c'est même l'intérêt.

**Coût** : avec l'API Claude, l'ensemble de la partie B coûte environ 1 à 2$ (de quelques centimes à 0,20$ par demande). Le reste de l'application n'utilise pas le LLM et ne coûte rien.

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

**Attendu** : la consommation horaire de la France sur la semaine.

Essayer ensuite `scenario_id` dans **Split By** : une courbe par scénario.

- [ ] Fait
- Remarques :

### 5. Comparer les simulations

Cliquer sur la table `view_hour_area` de **All simus**, et la régler comme à l'étape 4, avec `simu` dans **Split By**.

**Attendu** : une courbe par simulation sur le même graphe.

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

- Simu 1 : référence
- Simu 2 : variante
```

Puis **Ctrl+Entrée** (ou cliquer en dehors du bloc). Double-cliquer sur le texte pour le modifier, puis appuyer sur **Échap** : la modification est annulée.

Placer ensuite le texte au-dessus d'un graphe (poignée **⠿**), puis changer sa hauteur (bord bas), et revenir à la hauteur automatique avec **Fit to content** du menu **⋯**.

**Attendu** : un titre, du gras, de l'italique, du code et une liste mis en forme. Le bloc prend juste la hauteur de son texte. Il se déplace et se redimensionne comme un graphe, et l'en-tête du bloc reprend sa première ligne.

- [ ] Fait
- Remarques :

---

## B. Avec l'assistant

Configurer d'abord le fournisseur LLM (lien **Settings** du panneau Assistant, voir le mode d'emploi), puis cliquer sur **Save and test** : le panneau se ferme quand la connexion fonctionne.

Pendant une demande, chaque action de l'assistant s'affiche dans la discussion (✓ réussie, ✗ refusée, avec la raison), et les onglets et graphes apparaissent au fur et à mesure. Le bouton **Stop** interrompt la demande en cours ; le lien **New** démarre une nouvelle conversation (les onglets restent). Une demande très longue s'interrompt d'elle-même tous les 30 échanges avec le modèle pour vous demander **Continue** ou **Stop**.

Les modifications de l'assistant restent en **aperçu** (bandeau orange, blocs entourés) jusqu'à **Validate** ou **Reject** ; les demandes suivantes affinent l'aperçu. Dans les étapes 8 à 18, cliquer sur **Validate** quand le résultat convient (l'aperçu est essayé en détail dans la partie D).

Pour partir d'un tableau de bord vide, fermer les onglets de la partie A.

### 8. La demande de démonstration

> Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus.

**Attendu** (30 à 40 secondes) : un onglet par pays, nommé avec le code de lieu utilisé, par exemple « France (fr_node) ». L'assistant explique dans sa réponse comment il a associé les codes aux pays, et ce qu'il a fait des deux scénarios présents dans les données.

Vérifier sur un ou deux onglets que le code du titre correspond bien au filtre du graphe.

- [ ] Fait
- Remarques :

### 9. Affiner

> Ne garde que le scénario 0 dans tous les graphes.

**Attendu** : une courbe par simulation dans chaque onglet.

- [ ] Fait
- Remarques :

### 10. Calculs sur les séries

> Dans un nouvel onglet « Cumul », montre le cumul de la consommation de la France sur la période, une courbe par simu, pour le scénario 0.

puis :

> Ajoute à côté la moyenne glissante sur 24 heures.

**Attendu** : des courbes croissantes pour le cumul, et des courbes lissées pour la moyenne glissante, côte à côte.

- [ ] Fait
- Remarques :

### 11. Tableau de synthèse

> Fais un tableau du total de LOAD par lieu et par simu pour le scénario 0, trié du plus grand au plus petit, avec des barres dans les cellules.

**Attendu** : une ligne par lieu, une colonne par simulation, avec une barre et la valeur dans chaque cellule.

- [ ] Fait
- Remarques :

### 12. Colonnes calculées

> Fais une heatmap de la consommation de la France pour Simu 1 : la date en X, l'heure de la journée en Y.

puis :

> Sépare la consommation de la France en heures pleines (8 h - 20 h) et heures creuses, en GWh, pour les deux simus.

**Attendu** : l'assistant crée lui-même les colonnes dont il a besoin (date, heure, catégorie heures pleines / creuses, conversion d'unité) et l'explique dans sa réponse.

Astuce : pour l'axe des X, « la date » et « le jour de la semaine » donnent deux graphes différents ; « le jour » seul est ambigu.

- [ ] Fait
- Remarques :

### 13. Agencement par l'assistant

> Dans l'onglet de la France, ajoute à côté du graphe un tableau du total de LOAD de la France par simu.

puis :

> Mets ces deux graphes l'un sous l'autre, et réduis la hauteur du tableau à 250 px.

puis :

> Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet, deux par ligne, et supprime les onglets devenus vides.

**Attendu** : les graphes sont déplacés sans perdre leurs réglages.

- [ ] Fait
- Remarques :

### 14. Textes par l'assistant

> Dans l'onglet de la France, ajoute au-dessus du graphe un titre « Consommation de la France » et une phrase qui explique ce que montre le graphe.

puis :

> Mets ce texte à gauche du graphe, avec 30 % de la largeur, et complète-le avec la liste des filtres utilisés par le graphe.

puis :

> Ajoute sous le graphe un court texte « Source : données factices ».

**Attendu** : les textes sont créés à la bonne place (au-dessus, à côté, en dessous), mis en forme (titre, liste), et décrivent le graphe (métrique, lieu, filtres) sans donner de valeurs chiffrées : l'assistant ne voit pas les valeurs.

- [ ] Fait
- Remarques :

### 15. Mise en forme

> Sur le graphe de la France, mets la légende en haut à gauche et affiche les nombres en format compact.

puis :

> Mets la courbe de Simu 1 en bleu et celle de Simu 2 en rouge.

**Attendu** : la mise en forme est appliquée. Pour les couleurs, l'assistant peut expliquer qu'il a dû réorganiser le graphe, car une couleur ne se règle que par colonne et non par courbe.

- [ ] Fait
- Remarques :

### 16. Modifier à la main, puis demander à l'assistant

Changer à la main le type d'un graphe (par exemple passer en **Y Bar**), puis demander à l'assistant une modification de ce même graphe en nommant son onglet, par exemple :

> Dans l'onglet du Royaume-Uni, ajoute un filtre sur le scénario 1.

**Attendu** : la modification est faite et votre changement manuel est conservé.

- [ ] Fait
- Remarques :

### 17. Demandes imprécises ou impossibles

> Montre la consommation de la Belgique.

> Montre-moi les prix.

**Attendu** : pour la Belgique, absente des données d'exemple, l'assistant le dit au lieu de créer un graphe vide. Pour les prix, il choisit une métrique et l'annonce, ou demande une précision.

- [ ] Fait
- Remarques :

### 18. Vos propres demandes

Essayer les graphes et les questions qui vous seraient utiles au quotidien.

- Remarques :

---

## C. Enregistrer et partager

### 19. Sessions

1. Sous le menu **Session** (en haut du panneau Sources), cliquer sur **▸ Description** et écrire une description au choix. Puis **Session**, **Save as...** : la fenêtre d'enregistrement de Windows s'ouvre dans le dossier des données d'exemple, à côté de `Simu 1` et `Simu 2`. Enregistrer à cet endroit sous le nom « Visite ».
2. Modifier un graphe (par exemple son type), puis appuyer sur **Ctrl+S**.
3. **Session**, **New**, puis **Session**, **Open...**, et choisir `Visite.rtedash`.
4. Partage : dans l'Explorateur Windows, créer un dossier (par exemple `Documents\Partage test`), et y copier `Visite.rtedash` et le dossier `Simu 1` seulement. Dans l'application, **Session**, **Open...**, et choisir la copie de `Visite.rtedash`.
5. Modifier un graphe, puis fermer l'application.

**Attendu** :
1. Le nom « Visite » s'affiche à côté du menu.
2. Après la modification, un `•` suit le nom ; il disparaît après **Ctrl+S**, sans fenêtre d'enregistrement.
3. **New** vide le tableau de bord et la description ; **Open...** retrouve les onglets, les graphes avec leurs réglages, les textes, l'agencement et la description, **sans `•`**. La conversation avec l'assistant est vide.
4. La racine de données devient `Partage test`, `Simu 1` est rouvert, et un message signale que `Simu 2` est introuvable : les graphes qui utilisent `Simu 2` seul affichent « Unknown table », ceux de **All simus** n'ont plus que `Simu 1`.
5. Une alerte prévient que le tableau de bord n'est pas enregistré.

- [ ] Fait
- Remarques :

---

## D. Annuler, aperçu de l'assistant

### 20. Annuler et rétablir

1. Dans un onglet, ouvrir le panneau de configuration d'un graphe, changer son type (par exemple passer en **Y Bar**), puis ajouter un filtre : faire glisser la colonne `scenario_id` dans la zone **Where** et saisir la valeur `0`. Fermer le panneau, puis agrandir ce graphe en tirant son bord bas.
2. Appuyer deux fois sur **Ctrl+Z**.
3. Appuyer deux fois sur **Ctrl+Y**.
4. Supprimer un onglet avec `×`, puis cliquer sur `↶`.

**Attendu** :
1. L'infobulle de `↶` indique « Undo: resize ».
2. Le graphe reprend sa hauteur, puis, au second Ctrl+Z, son type d'origine **et** perd son filtre (un seul passage dans le panneau = une seule étape).
3. Les deux modifications reviennent.
4. L'onglet revient avec ses graphes et leurs réglages.

- [ ] Fait
- Remarques :

### 21. Aperçu des modifications de l'assistant

1. Demander :
   > Ajoute à côté du premier graphe de l'onglet de la France un graphe en barres de la consommation moyenne par simu.
2. Puis, sans valider :
   > Mets plutôt des barres horizontales, et ajoute un titre au-dessus.
3. Cliquer sur **Reject**, puis appuyer sur **Ctrl+Z**.
4. Refaire une petite demande (par exemple « Renomme cet onglet en France ») et cliquer sur **Validate**.

**Attendu** :
1. Un bandeau orange résume les modifications (« 1 block added ») ; le nouveau graphe est entouré en orange, et un point orange suit le titre de l'onglet.
2. Le bandeau reste et cumule les deux demandes (« 2 blocks added »).
3. **Reject** rend l'onglet tel qu'il était avant la première demande, et la discussion le note ; **Ctrl+Z** annule le rejet : les modifications des deux demandes reviennent d'un coup, avec le bandeau.
4. Le bandeau disparaît, la discussion note « Changes validated. », et **Ctrl+Z** annule encore cette modification.

- [ ] Fait
- Remarques :

## E. Le panneau de l'assistant

### 22. Compteur de tokens

1. Après les demandes précédentes, regarder la ligne grise sous la dernière réponse de l'assistant, puis passer la souris dessus.
2. Regarder **Σ** dans l'en-tête de la discussion, puis passer la souris dessus.
3. Cliquer sur **New** (en haut de la discussion), puis faire une petite demande (par exemple « Quelles simulations sont disponibles ? »).

**Attendu** :
1. La ligne indique le nombre d'appels au modèle et les tokens envoyés et produits (par exemple « 3 calls · 25k in · 600 out ») ; l'infobulle donne les nombres exacts.
2. **Σ** donne le total de la conversation, plus grand que celui d'une seule demande.
3. **New** vide la discussion et retire **Σ** ; après la nouvelle demande, **Σ** revient avec le seul total de cette demande (environ 18k tokens avec Qwen pour une question simple : la consigne et la description des outils sont envoyées à chaque appel).

- [ ] Fait
- Remarques :

### 23. Taille du panneau

1. Tirer le bord gauche du panneau de l'assistant vers la gauche, puis double-cliquer sur ce bord.
2. Cliquer sur `⤢` dans l'en-tête de la discussion, puis de nouveau sur `⤢`.
3. Cliquer sur `»`, puis sur la bande « Assistant » à droite.
4. Écrire dans le champ de saisie plusieurs lignes (**Maj+Entrée** pour passer à la ligne), sans envoyer, puis les effacer.
5. Élargir le panneau, fermer l'application et la relancer.

**Attendu** :
1. Le panneau s'élargit et les graphes se resserrent ; le double-clic lui rend sa largeur d'origine.
2. Le panneau prend la moitié de la fenêtre (moins sur un petit écran : le tableau de bord garde au moins 350 px), puis reprend sa largeur.
3. Le panneau se replie en une bande étroite et le tableau de bord prend toute la largeur ; un clic le rouvre, avec la discussion intacte.
4. Le champ grandit avec le texte, puis défile ; il reprend sa taille une fois vidé.
5. Le panneau garde sa largeur.

- [ ] Fait
- Remarques :

### 24. Joindre un rapport

Il faut un rapport d'étude en HTML (par exemple un rapport R Markdown avec des graphes Plotly) ; à défaut, un fichier `.txt` avec quelques consignes.

1. Cliquer sur **📎** (à gauche du champ de saisie) et choisir le rapport, ou le glisser sur le panneau de l'assistant.
2. Cliquer sur **View**, parcourir le texte, puis **Close**. Cocher **Include the paragraphs (numbers masked)** et cliquer de nouveau sur **View**.
3. Demander : « Voici notre rapport. Refais la première section sur nos données, dans un nouvel onglet. » (ou une section précise du rapport).
4. Lire le plan proposé, puis répondre, par exemple : « Ok, fais ce qui est faisable comme tu le proposes, et ignore le reste. » (ou corriger une ligne du plan).
5. Joindre un autre fichier, puis cliquer sur **✕**.

**Attendu** :
1. Le fichier apparaît au-dessus du champ de saisie avec le nombre de graphes et de tableaux trouvés et une estimation des tokens (avec Claude, un avertissement orange : le contenu part chez un fournisseur externe).
2. On voit le plan du rapport : les titres, puis pour chaque graphe son titre, ses axes, son type et les noms de ses séries, et pour chaque tableau ses colonnes ; **aucune valeur**. Avec la case cochée, le texte des paragraphes s'ajoute, chaque nombre remplacé par `#`.
3. Le message porte 📎 et le nom du fichier. L'assistant lit les données mais **ne crée rien** : il répond par un plan, une ligne par graphe du rapport (table, mesure ou « ne peut pas être fait » avec la raison, calcul, filtres et axes), et finit par une question.
4. L'assistant crée les graphes du plan, avec les corrections demandées, annonce les correspondances retenues (noms du rapport → valeurs des données) et rappelle ce qu'il n'a pas fait. Avec Qwen, compter quelques minutes pour une section.
5. Le fichier joint disparaît ; rien n'est envoyé.

- [ ] Fait
- Remarques :
