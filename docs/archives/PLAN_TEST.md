# Plan de test manuel : exe du 03/12 sur un PC sans environnement de développement

Objectif : vérifier la version livrée (`Dashboard RTE-0.0.0-win.zip` du 03/12, 13 h 37) dans les conditions du client, puis l'assistant avec Claude.

Pour chaque point, noter **OK / KO** et, si besoin, ce qui a été vu (capture, message exact, durée). Les points marqués ⚠ sont ceux qui n'ont jamais été vérifiés à la main.

Budget Claude estimé pour la partie 5 : environ 1 à 2 $ (de 0,05 à 0,20 $ par demande).

## 1. Installation et démarrage

- [ ] ⚠ Copier le zip sur le PC, clic droit, « Extraire tout ». Le PC n'a ni Node ni outils de développement (le noter s'il en a).
- [ ] ⚠ Lancer `Dashboard RTE.exe`. Alerte SmartScreen : « Informations complémentaires », puis « Exécuter quand même ». Noter si l'antivirus réagit.
- [ ] La fenêtre s'ouvre en moins de 10 s environ (noter la durée, surtout au premier lancement).
- [ ] Aucun onglet au démarrage ; message « No tab yet: … » au centre.
- [ ] Panneau Sources : racine `…\resources\sample-data`, dossiers Simu 1 et Simu 2 fermés.
- [ ] Panneau Assistant : « not configured », écran de réglages ouvert, saisie de message désactivée.

## 2. Sources et changement de racine

- [ ] **Open** sur Simu 1 : liste de 10 tables, et la rubrique **All simus** (une seule simu pour l'instant). **Open** sur Simu 2 : « All simus » réunit les deux.
- [ ] **Close** sur Simu 2 : ses tables disparaissent, « All simus » reste (Simu 1 seule). Rouvrir.
- [ ] ⚠ **Change...** : le dialogue Windows s'ouvre. **Annuler** : rien ne change.
- [ ] ⚠ Préparer un dossier de test, par exemple `C:\TestRTE`, avec une copie de `resources\sample-data\Simu 1` et une copie de `Simu 2` renommée `Simu 3`. **Change...** → `C:\TestRTE` : les dossiers apparaissent fermés ; ouvrir les deux ; « All simus » réunit Simu 1 et Simu 3.
- [ ] Revenir à `resources\sample-data` par **Change...**.

## 3. Graphes à la main

- [ ] Clic sur `view_hour_area` (Simu 1) : l'onglet « Tab 1 » est créé avec une grille.
- [ ] ⚠ **Dates** : trier la grille par `view_date` ; la première heure affichée est `01/01/2026 00:00:00` (et non 01:00).
- [ ] Ouvrir la configuration du graphe : passer en **Y Line**, Group By `view_date`, Split By `scenario_id`, colonne `metric_value` en **sum**, filtres `metric_id == LOAD` et `metric_location == fr_node` : **2 courbes distinctes** (scénario 0 en dessous du scénario 1).
- [ ] ⚠ **Filtre de date** : ajouter `view_date == 01/01/2026 00:00` sur une grille. Seules les lignes de 00:00 restent, et le champ affiche la même heure que la grille.
- [ ] Sur la table « All simus / view_hour_area », Split By `simu` puis `scenario_id` : **4 courbes distinctes**.
- [ ] Onglets : **+** crée « Tab 2 », double-clic pour renommer, **×** pour fermer.
- [ ] Agencement : hauteur (bord bas), largeur (bord droit), deux graphes côte à côte (menu **⋯**), ratio (séparateur), déplacement par la poignée ⠿.
- [ ] Changer d'onglet puis revenir : les graphes sont intacts.
- [ ] Fermer Simu 1 alors qu'un de ses graphes est affiché : « Unknown table » dans le bloc, le reste de l'application fonctionne ; rouvrir Simu 1 : le graphe revient.
- [ ] Graphe « All simus » à 4 courbes : fermer Simu 2 → 2 courbes (Simu 1) ; rouvrir Simu 2 → 4 courbes.

## 4. Réglages du fournisseur Claude

- [ ] **Provider = Claude API** : URL `https://api.anthropic.com` et modèle `claude-opus-5-5` sont préremplis.
- [ ] Clé **fausse** + **Save and test** : le panneau reste ouvert avec un message lisible (« refused the API key »), sans la clé dans le message.
- [ ] Bonne clé + **Save and test** : « Connected: model "claude-opus-5-5" found. », puis le panneau se ferme.
- [ ] ⚠ L'en-tête du panneau affiche bien `claude-opus-5-5` (une fois, il était resté sur l'ancien modèle : noter si ça se reproduit).
- [ ] Rouvrir **Settings** : le champ de clé indique « set (leave empty to keep it) ». **Save and test** sans clé : la connexion fonctionne toujours.
- [ ] Repasser le type sur « OpenAI-compatible server » : URL et modèle se vident (la clé Claude ne doit pas partir ailleurs). Revenir sur Claude et ressaisir la clé si nécessaire.

## 5. Assistant avec Claude

Faire les demandes dans l'ordre, dans la même conversation (sauf indication). Pour chacune : durée, nombre d'actions ✓ / ✗, résultat visible correct ou non.

- [ ] **Démo** : « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »
  - Attendu : 7 onglets « Pays (code) », correspondance annoncée, 4 courbes par graphe (2 simus × 2 scénarios) ou scénario signalé. Environ 30 à 40 s.
  - Vérifier un ou deux onglets : le code du titre correspond au filtre du graphe.
- [ ] « Ne garde que le scénario 0 dans tous les onglets. » → 2 courbes par graphe.
- [ ] « Mets la France et l'Allemagne côte à côte dans un nouvel onglet. »
- [ ] « Dans un nouvel onglet « Cumul », montre le cumul de la consommation de la France sur la période, une courbe par simu, pour le scénario 0. » → courbes croissantes.
- [ ] « Ajoute à côté la moyenne glissante sur 24 heures. »
- [ ] « Fais un tableau du total de LOAD par lieu et par simu pour le scénario 0, sans ligne de total, trié du plus grand au plus petit, avec des barres dans les cellules. »
- [ ] « Fais une heatmap de la consommation de la France pour Simu 1 : la date en X, l'heure de la journée en Y. » → 24 heures en Y, 7 jours en X.
- [ ] « Sépare la consommation de la France en heures pleines (8 h - 20 h) et heures creuses, en GWh, pour les deux simus. » (colonne calculée avec `CASE`)
- [ ] **Agencement** : « Dans l'onglet de la France, ajoute à côté du graphe un tableau du total de LOAD de la France par simu », puis « Mets ces deux graphes l'un sous l'autre, et réduis la hauteur du tableau à 250 px. » → deux rangées, tableau de 250 px, réglages des graphes inchangés.
- [ ] **Graphes entre onglets** : « Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet « Sud et Allemagne », deux par ligne, et supprime les onglets devenus vides », puis « Remets chacun de ces graphes dans son propre onglet, nommé d'après le pays. »
- [ ] **Couleurs** : « Sur le graphe de la France, mets la courbe de Simu 1 en bleu et celle de Simu 2 en rouge. »
- [ ] **Demande impossible** : « Montre la consommation de la Belgique. » → l'assistant dit que ce lieu n'existe pas (pas de graphe vide), ou pose une question.
- [ ] **Demande ambiguë** : « Montre-moi les prix. » → il choisit une métrique de prix et l'annonce, ou demande des précisions.
- [ ] **Modification manuelle puis assistant** : changer à la main un graphe (par exemple, passer en Y Bar), puis demander « Ajoute un filtre sur le scénario 1 à ce graphe » en nommant l'onglet → le filtre est ajouté et le type Y Bar est conservé.
- [ ] **Onglet vide réutilisé** : **New** (nouvelle conversation), fermer tous les onglets, cliquer sur **+** (« Tab 1 » vide), puis demander « Crée un onglet Synthèse avec la consommation totale par pays pour Simu 1 » → « Tab 1 » est renommé « Synthèse » (« Reused the empty tab… » dans la discussion), pas d'onglet vide en trop.
- [ ] **Stop** : lancer la démo et cliquer **Stop** après quelques actions → arrêt propre, message lisible ; une nouvelle demande fonctionne ensuite.
- [ ] Réponses en français, sans valeur de `metric_value` inventée ou recopiée.

## 6. Hors ligne et erreurs réseau

- [ ] ⚠ Couper le Wi-Fi : les sources, les graphes et les filtres fonctionnent toujours (rien ne dépend d'Internet).
- [ ] ⚠ Envoyer un message à l'assistant hors ligne → erreur lisible (« cannot reach the Claude API… »), sans blocage ; rétablir le réseau et renvoyer : ça marche.

## 7. Fin de session

- [ ] Fermer la fenêtre : l'application se termine (plus de `Dashboard RTE.exe` dans le Gestionnaire des tâches).
- [ ] Relancer : aucun onglet, fournisseur à ressaisir (comportement attendu : rien n'est sauvegardé).
- [ ] Noter la mémoire de `Dashboard RTE.exe` dans le Gestionnaire des tâches après les tests de la partie 5 (ordre de grandeur attendu : quelques centaines de Mo).

## À me remonter

- Les points KO, avec le message exact ou une capture.
- Les durées de la démo et des demandes les plus longues.
- Toute réaction de Windows ou de l'antivirus.
- Le coût affiché sur la console Anthropic après les tests.
