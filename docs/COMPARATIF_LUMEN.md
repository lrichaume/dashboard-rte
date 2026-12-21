# Dashboard RTE et Lumen AI : comparatif

Document préparé le 16/12/2026, à la demande de RTE (débriefing du 11/12), pour comparer le POC Dashboard RTE (version 0.4.0) à **Lumen AI**, l'outil open source d'exploration de données par un assistant conversationnel de HoloViz (Anaconda).

Il repose d'abord sur la **documentation publique** de Lumen (site, dépôt GitHub, notes de version), sur une **lecture du code** de la version installée (1.4.1) et sur **quelques mesures** faites sur nos données factices. La section 9 donne les résultats de l'essai fait avec le modèle Qwen d'un serveur interne, sur les mêmes demandes que pour Dashboard RTE, du 16 au 18/12. **RTE a décidé d'arrêter les essais de Lumen le 18/12**, notamment parce qu'il ne gère pas certaines questions sur les fichiers de 20 Go (voir la section 8) et qu'il est difficile de modifier des graphes à la main.

Conventions : **[doc]** = écrit dans la documentation ou les notes de version de Lumen ; **[code]** = constaté dans le code installé ; **[mesure]** = mesuré par nous ; **[essai]** = constaté pendant l'essai avec Qwen (section 9) ; **[supposition]** = notre interprétation, non vérifiée. Sources en fin de document.

## 1. En bref

- **Deux outils de nature différente.** Lumen AI est un **assistant d'analyse** : on pose une question, il écrit du SQL, l'exécute et dessine un graphe (Vega-Lite) ou un tableau, avec une explication. Dashboard RTE est un **outil de tableaux de bord** : onglets, graphes Perspective réglables à la main, agencement, sessions enregistrées, et un assistant qui agit sur ce tableau de bord par des actions contrôlées.
- **Volume** : les deux s'appuient sur **DuckDB** et lisent les fichiers Parquet sur place, sans les charger en mémoire. Sur notre jeu de 7 milliards de lignes par simu, une série filtrée répond dans les mêmes temps avec les deux (environ 1 s). Mais Lumen calcule, avant de répondre, des statistiques sur chaque table pour les décrire au LLM : sur la plus grosse table, la requête d'échantillon correspondante a pris **près de 4 minutes** [mesure]. À l'essai, la courbe de la France par simu a répondu en 1 min 40, et le regroupement sur toute la table s'est arrêté au bout de 3 min 30 sans résultat (25 à 40 s dans Dashboard RTE) [essai].
- **Conservation du travail** : dans Lumen 1.4.1, le travail **n'est pas enregistré** : selon la documentation il est perdu à la fermeture de la page ; à l'essai, il restait en mémoire tant que Lumen tournait, et a été perdu à son arrêt ; on l'exporte en notebook Jupyter, ou un rapport en HTML ou Word [doc]. Dashboard RTE enregistre des **sessions** qu'on rouvre et qu'on partage.
- **Confidentialité** : Lumen 1.4.1 envoie au LLM des **valeurs** des tables (valeurs fréquentes, plages) et un **aperçu des lignes** des résultats [doc, code]. Dashboard RTE n'envoie jamais de lignes de données, seulement les schémas et les valeurs distinctes des colonnes de dimension.
- **Calculs** : Lumen écrit du SQL librement, donc sait en principe faire ce que Perspective ne fait pas (jointure entre deux tables, monotone, quantiles). C'est son principal avantage sur Dashboard RTE ; mais à l'essai avec Qwen, ni la jointure ni la monotone n'ont été justes sans aide (section 9) [essai].
- **Feuille de route** : une **version 2.0** est en développement actif (décembre 2026), centrée justement sur les tableaux de bord (application « FlowDash »), la sauvegarde des sessions, la déduction des jointures et le choix de ce qui part au LLM. Aucune date de sortie n'est annoncée.

## 2. Lumen AI en quelques mots

| | |
|---|---|
| Éditeur | HoloViz (projet open source soutenu par Anaconda : Panel, HoloViews, hvPlot, Datashader) |
| Licence | BSD-3-Clause (libre, usage commercial permis) |
| Langage | Python 3.11 à 3.14, interface web servie par Panel |
| Versions | 1.0 le 28/01/2026 ; 1.1 (03/2026), 1.2 (06/2026), 1.3 (07/2026), 1.4.0 (26/10/2026), **1.4.1 le 01/12/2026** (correctif de sécurité) |
| Activité | environ 1 800 commits, 24 contributeurs sur la 1.4.0, 380 étoiles GitHub ; statut PyPI « Production/Stable » |
| Installation | `pip install lumen` (ou conda), puis `lumen-ai serve fichier.parquet` ; s'ouvre dans le navigateur |

Fonctionnement [doc] : un **planificateur** découpe la demande et la confie à des **agents** spécialisés : SQL (écrit et exécute la requête), Vega-Lite (graphe), Deck.gl (cartes), discussion, validation (relit le résultat), et en option hvPlot et analyse. Le SQL et la spécification de chaque graphe s'ouvrent dans un éditeur. Le travail est rangé en « explorations » ; un rapport rassemble des résultats et peut recevoir un texte rédigé par l'IA.

## 3. Tableau comparatif

| Critère | Dashboard RTE 0.4.0 | Lumen AI 1.4.1 |
|---|---|---|
| **Usage visé** | Tableaux de bord sur des fichiers de simulation : onglets, graphes réglables, agencement, sessions ; assistant qui construit et modifie le tableau de bord | Questions en langage naturel sur des données ; réponses sous forme de SQL, graphes, tableaux et texte ; rapports exportables |
| **Moteur de données** | DuckDB natif, une vue SQL par fichier, fichiers lus sur place | DuckDB (1.5.6 installé), une vue SQL par fichier, fichiers lus sur place [code] ; aussi bases SQL (PostgreSQL, Snowflake, BigQuery…) et NetCDF/Zarr |
| **20 Go de Parquet** | Testé : 6,75 à 7 milliards de lignes par simu, 13,5 milliards en table combinée ; série filtrée 0,6 s ; mémoire 1,1 à 1,9 Gio | Moteur capable du même volume : série filtrée 0,9 s, 1,6 s sur deux simus, 0,7 Gio [mesure, hors interface]. Pas de limite ni de conseil de taille dans la documentation. Statistiques des tables avant la première réponse : environ 4 min par table de 7 milliards de lignes [mesure], gardées ensuite en cache |
| **Plusieurs simus** | Une table par fichier et par simu, tables combinées « All simus » avec une colonne `simu` ; la consigne de l'assistant explique quand utiliser l'une ou l'autre et la moyenne sur les scénarios | Une table par fichier ; une table combinée se fait par un petit script (fait pour l'essai). Sans explication, Lumen ignore à quoi sert chaque table : premier essai, jointure des deux simus sans `scenario_id` [essai]. Contexte ajoutable par l'utilisateur (consignes et descriptions des tables, en Python) [code] |
| **Graphes** | Perspective : grille, lignes, barres, aires, nuages, heatmap, treemap… ; panneau de configuration complet à la main | Vega-Lite (lignes, barres, aires, points, heatmap, cartes…), Deck.gl (cartes), hvPlot en option ; spécification modifiable dans un éditeur [doc] |
| **Modification à la main** | Oui, sans code (panneau du viewer) | Par l'éditeur de SQL ou de spécification Vega-Lite (JSON/YAML) [doc] ; [supposition] moins accessible à un non-développeur |
| **Tableau de bord** (plusieurs graphes, onglets, agencement) | Oui : onglets, rangées, tailles, glisser-déposer, textes | 1.4.1 : explorations et rapports. Tableaux de bord à part entière annoncés dans la 2.0 (FlowDash) [doc GitHub] |
| **Sauvegarde, export** | Sessions `.rtedash` (Ctrl+S), rouvertes et partagées ; annuler/rétablir | Explorations **non enregistrées** : perdues à la fermeture de la page [doc] ou, à l'essai, à l'arrêt de Lumen ; aucun rechargement ; export notebook Jupyter, rapport en HTML ou Word [doc] ; sauvegarde des sessions proposée mais non intégrée (GitHub, PR 2085) |
| **Assistant : principe** | Outils typés qui modifient l'état du tableau de bord ; chaque action contrôlée (colonnes, agrégats, essai à blanc) ; aperçu des modifications à valider ou rejeter | Agents qui écrivent du SQL et des spécifications de graphes ; étape de validation par le LLM ; SQL relu (contrôles de jointure, unités) dans la 2.0 |
| **Calculs possibles** | Un seul niveau de calcul par graphe : pas de jointure entre tables, de monotone, de quantile, d'épisodes par durée | SQL libre : jointures, fenêtres, quantiles possibles en principe [supposition] ; déduction automatique des clés de jointure dans la 2.0 [doc GitHub] |
| **LLM** | Serveur compatible OpenAI (Qwen interne testé) ; API Claude | Plus de 20 fournisseurs : OpenAI et serveurs compatibles (`--provider-endpoint`), Anthropic, Google, Mistral, Azure, Bedrock, Ollama, llama.cpp, LiteLLM… [doc] |
| **Ce qui part au LLM** | Schémas, noms de tables, valeurs distinctes des colonnes de dimension ; **jamais de lignes** ni de `metric_value` | Types, plages de valeurs, valeurs fréquentes de chaque table, **aperçu des lignes des résultats** [doc, code]. Réglage « schéma seulement » dans la 2.0 [doc GitHub] |
| **Sécurité** | Le LLM ne fournit jamais de SQL libre (sauf expressions de colonnes contrôlées par liste blanche) ; serveurs sur 127.0.0.1 ; accès de DuckDB limité au dossier choisi | Le LLM écrit le SQL exécuté. Exécution de code Python par le LLM désactivable, signalée « insecure » [doc]. Correctif de sécurité 1.4.1 (exécution de code par un fichier YAML) |
| **Installation chez l'utilisateur** | Exe Windows dans un zip, sans installation ; données factices et documentation incluses | Python et `pip install` (environ 950 Mo de paquets) [mesure] ; lancement en ligne de commande, interface dans le navigateur. Aucun exe fourni [supposition : possible avec PyInstaller, non documenté] |
| **Réglage du LLM** | Dans l'application (URL, modèle, clé), clé gardée par le moteur | Ligne de commande ou variables d'environnement, et menu « Configure AI Models » dans l'interface [doc, vu] |
| **Maturité** | POC développé par une seule personne, plusieurs versions livrées depuis novembre 2026 | Projet open source en version 1.x stable, plusieurs contributeurs réguliers, versions tous les 2 à 3 mois ; 2.0 en préparation qui remplace une partie de la 1.x |
| **Langue de l'interface** | Anglais (documents en français) | Anglais |

## 4. Volume : détail

**Ce que dit la documentation** : DuckDB exécute « le SQL directement sur les fichiers CSV et Parquet » ; pour une base, la requête s'exécute dans la base. Aucune limite de taille ni réglage de mémoire n'est documenté pour la 1.4.1 ; une documentation du réglage de DuckDB est en cours (GitHub, PR 2607).

**Ce que montre le code** [code] : chaque fichier passé à Lumen devient une vue DuckDB (`CREATE VIEW … AS SELECT * FROM read_parquet(…)`), comme dans Dashboard RTE. Pour décrire une table au LLM, Lumen calcule des statistiques exactes jusqu'à 1 million de lignes, et au-delà sur un **échantillon** de 10 000 lignes ; ces statistiques sont gardées en cache sur le disque.

**Nos mesures** (16/12, poste de développement, table horaire factice `view_hour_big` de 7,05 milliards de lignes et 15,6 Go par simu, DuckDB de Lumen sans interface ni LLM) :

| Opération | Lumen (DuckDB 1.5.6) | Dashboard RTE (`@duckdb/node-api` 2.0.1, 30/11) |
|---|---|---|
| Ouverture de deux simus (création des vues) | 1,5 s | 0,4 s par simu |
| Nombre de lignes | 0,5 s | – |
| Série filtrée sur un lieu et une mesure | 0,9 s | 0,6 s |
| Même série par simu, table combinée | 1,6 s | 1,6 s |
| Échantillon pour les statistiques (même type de requête que Lumen) | **229 s** | sans objet (Dashboard RTE ne fait pas d'échantillon) |
| Mémoire du processus | 0,7 Gio | 1,1 à 1,9 Gio (avec l'interface) |

Conclusion : le **moteur** de Lumen tient le volume de RTE. Le point à vérifier à l'essai est le **délai avant la première réponse** sur une grosse table (statistiques), et la mémoire quand le résultat d'une requête est gros : Lumen charge les résultats en mémoire (pandas) pour les afficher et les décrire au LLM [doc, code].

## 5. Sauvegarde et export

**Lumen 1.4.1** [doc] :
- les explorations « durent le temps de la session du navigateur » et ne sont pas gardées quand on ferme ou recharge la page ;
- export d'une exploration en **notebook Jupyter** (`.ipynb`), qu'on peut rejouer dans Python ;
- **rapports** : exportés en notebook, HTML ou Word (`.docx`, depuis la 1.4.0), avec un texte rédigé par l'IA ;
- **vérifié à l'essai (18/12)** : aucun bouton pour recharger un notebook ou une session ; avec notre lanceur (`ExplorerUI(...).show()`), les explorations survivent à la fermeture de la page tant que Lumen tourne, car l'objet Lumen est gardé dans le processus et **partagé par tous les onglets** (plusieurs utilisateurs d'un même serveur verraient le travail des autres) ; Lumen arrêté puis relancé, tout est perdu sauf les tables ; lancé par `lumen-ai serve`, chaque page aurait sans doute son propre état [supposition, non essayé] ;
- en interne, un tableau de bord Lumen est une spécification YAML (« reproductible »), mais l'interface 1.4.1 ne propose pas de l'enregistrer [supposition, non trouvé dans la documentation].

**En préparation** (GitHub, non publié) : sauvegarde des explorations dans une base locale et reprise de la session (PR 2085, ouverte depuis septembre) ; export d'une conversation en application autonome, données comprises (PR 2379). Un défaut connu : sans authentification, l'adresse d'une session sauvegardée suffit pour y accéder (ticket 2107).

**Dashboard RTE** : session `.rtedash` (onglets, graphes, agencement, description, simus ouvertes), sans chemin local ni données ; rouverte sur d'autres simus du même nom ; annuler et rétablir.

## 6. Feuille de route de Lumen

Il n'y a **pas de feuille de route publiée** (ni sur le site, ni dans les notes de version). Ce qui suit vient des demandes de fusion du dépôt GitHub, sur la branche `branch_2.0`, en novembre et décembre 2026 :
- **FlowDash** : application de tableaux de bord qui devient l'entrée par défaut de `lumen serve` (fusionnée le 15/12) ; catalogue des tables, choix des tables visibles par l'assistant, dépôt de fichiers par les utilisateurs, droits d'accès par groupe, métriques enregistrées ;
- **suppression des anciens tableaux de bord YAML** de la 1.x (PR 2601, ouverte le 14/12) : changement incompatible à prévoir ;
- **jointures déduites** des noms de colonnes et des valeurs (fusionnée le 29/11), contrôle des agrégats faussés par une jointure ;
- **confidentialité** : réglage de ce que lit le modèle (`sample`, `schema` ou `none`) et masquage des données personnelles (fusionné le 12/12, compléments en cours) ;
- idées plus anciennes (2025) : images envoyées au LLM, branches de conversation, tout sérialisable.

[supposition] La 2.0 rapprochera Lumen de ce que fait Dashboard RTE (tableaux de bord, sessions, contrôle de ce qui part au LLM). Sans date annoncée, et avec des changements incompatibles, il vaut mieux l'évaluer à sa sortie.

## 7. Points forts et points faibles

### Lumen AI
**Points forts**
- SQL libre : jointures entre tables, fenêtres, quantiles et calculs en plusieurs étapes, hors de portée de Dashboard RTE. Jointure écrite à l'essai (échanges aux heures de défaillance), mais juste seulement en partie, et après deux relances avec indices.
- Projet open source soutenu, plusieurs contributeurs, versions régulières ; licence BSD.
- Nombreux fournisseurs de LLM, dont les serveurs compatibles OpenAI ; modèles locaux possibles.
- Explications, SQL visible et modifiable, étape de validation des résultats ; rapports exportés en HTML, Word ou notebook.
- Moteur DuckDB : même tenue au volume que Dashboard RTE pour une série filtrée ; à l'essai, un regroupement sur toute la table de 7 milliards de lignes s'est arrêté sans résultat (3 min 30).
- Sources variées (bases SQL, NetCDF, cartes).

**Points faibles** (pour l'usage de RTE)
- Pas de tableau de bord persistant dans la 1.4.1 : travail perdu à la fermeture, à exporter.
- Envoie des valeurs et des lignes de résultats au LLM : acceptable avec un LLM interne, à éviter avec un LLM externe pour des données confidentielles.
- Statistiques préalables lentes sur les tables de plusieurs milliards de lignes.
- Graphes modifiables par du code (SQL, Vega-Lite) plutôt que par un panneau ; un résultat faux peut avoir l'air juste, et seul le SQL le révèle (essai du 17/12).
- Avec Qwen, le chemin des questions de clarification échoue à chaque fois (3 cas sur 3 : boucle, puis « outils non disponibles ») ; une application figée, arrêtée de force (essais du 17/12).
- Les tables créées par chaque requête s'accumulent pendant toute la session et restent proposées au modèle, même après suppression de l'exploration : à l'essai, une nouvelle demande est repartie d'un résultat d'une demande supprimée (monotone, 18/12). Plus la session est longue, plus le risque de partir d'un mauvais résultat grandit.
- Pas de limite de durée ni d'appels pour une demande entière, ni de pause pour l'interrompre : boucle de 8 minutes à l'essai (le modèle rappelait sans cesse un outil inexistant).
- Une correction qui refait la requête crée une nouvelle exploration au lieu de modifier le graphe, sans le dire clairement ; le graphe n'est pas toujours refait (essai du 17/12) ; la correction en place passe par un bouton à part (✨), pas par la discussion, et ne sait faire que des retouches (une correction de fond est revenue en morceaux) ; avec le serveur Qwen, elle échoue sans en donner la cause (« Maximum number of retries exceeded ») et n'a fonctionné qu'avec une rustine.
- Données envoyées telles quelles au navigateur : un graphe horaire non agrégé peut saturer la page (245 000 points par graphe à l'essai, page plantée).
- Installation Python, pas d'exe ; interface servie en local dans le navigateur.
- Version 2.0 en préparation avec changements incompatibles.
- Aucune connaissance de l'organisation des données (simus, tables combinées, scénarios) : c'est à l'utilisateur de l'écrire, en anglais et en Python (`template_overrides`, descriptions des tables) ; sans elle, le premier essai a joint les deux simus en mélangeant les scénarios.

### Dashboard RTE
**Points forts**
- Conçu pour les fichiers de simulation de RTE : simus et tables combinées, moyenne sur les scénarios par défaut, avertissements adaptés (mélange caché par une moyenne, mois triés comme du texte…).
- Tableau de bord persistant : onglets, agencement, textes, sessions partageables, annuler/rétablir, aperçu des modifications de l'assistant.
- Graphes réglables à la main sans code (Perspective).
- Aucune ligne de données envoyée au LLM ; actions de l'assistant contrôlées.
- Exe Windows sans installation.
- Testé sur le volume réel visé (jusqu'à 13,5 milliards de lignes).

**Points faibles**
- Un seul niveau de calcul par graphe : pas de jointure entre tables, de monotone, de quantile, d'épisodes par durée (environ 45 graphes sur 59 du rapport d'exemple faisables).
- POC maintenu par une personne ; Perspective utilisé par des interfaces non documentées.
- Deux fournisseurs de LLM seulement (compatible OpenAI, Claude).
- Exe non signé.

## 8. Recommandation

**Décision de RTE (réunion du 18/12)** : arrêter les essais de Lumen, notamment parce qu'il ne gère pas certaines questions sur les fichiers de 20 Go. L'essai (section 9) confirme la recommandation ci-dessous : sur l'usage visé, Dashboard RTE répond mieux ; l'avantage attendu de Lumen (SQL libre) ne s'est pas concrétisé avec Qwen sans aide de l'utilisateur.

**Avant l'essai** :

1. Pour l'usage décrit par RTE (tableaux de bord récurrents sur les simulations, partagés entre analystes, données confidentielles), **Dashboard RTE répond mieux aujourd'hui** : sessions, agencement, réglage à la main, contrôle de ce qui part au LLM, exe livrable.
2. **Lumen est intéressant pour l'analyse ponctuelle** : questions qui demandent plusieurs tables ou plusieurs étapes de calcul, que Dashboard RTE ne sait pas faire. Les deux sont complémentaires, sur le même moteur (DuckDB) et les mêmes fichiers.
3. Pour combler l'écart côté Dashboard RTE : les **tables dérivées** (jointure, monotone, épisodes ; environ 4 à 5 jours) et les **tables croisées** (environ 2 jours), déjà estimées, couvrent l'essentiel des graphes impossibles du rapport d'exemple, sans donner de SQL libre au LLM.
4. **Suivre la version 2.0 de Lumen** : si elle sort avec ses tableaux de bord, la sauvegarde des sessions et le réglage « schéma seulement », la comparaison sera à refaire.

## 9. Résultats de l'essai avec Qwen

Essai mené du 16 au 18/12 avec Lumen 1.4.1 et le modèle Qwen d'un serveur compatible OpenAI interne, sur les données factices et le jeu de volume factice (procédure et grille séparées). Mêmes demandes que pour Dashboard RTE, chacune faite deux fois : **brut** (Lumen ne connaît que les tables) et **avec contexte** (les parties génériques de la consigne de notre assistant ajoutées à celles de Lumen : simus, tables combinées, scénarios ; aucune règle propre à RTE).

**Essai incomplet, arrêté le 18/12 à la demande de RTE.** Non faits : la monotone en brut, et les deux demandes sur le jeu de volume avec contexte. Faute de temps, la plupart des demandes n'ont été faites qu'une fois par passe (3 essais prévus pour les principales) : les notes donnent une tendance, pas une mesure. Pour aller au bout avec Qwen, Lumen a été **modifié à trois endroits** par le lanceur d'essai (message utilisateur ajouté aux corrections ✨, questions de clarification supprimées pendant la passe avec contexte, diagnostic des refus du serveur) ; sans ces modifications, la correction en place et les demandes jugées ambiguës échouaient à chaque fois. L'essai porte sur l'usage de Dashboard RTE (tableaux de bord récurrents) ; les points forts affichés de Lumen pour l'exploration ponctuelle (questions avec réponse rédigée, rapports commentés, contexte métier fourni en fichier) n'ont pas été évalués.

Première demande (démo, brut, 16/12), **résultats variables d'un essai à l'autre** : au 1er essai, un seul graphe (Albanie) au lieu d'un onglet par pays, signalé par l'étape de validation de Lumen, et jointure des tables des deux simus sur le lieu et la date sans `scenario_id` (scénarios mélangés) ; au 3e essai, onglets par pays du premier coup, mais résultat faux (voir ci-dessous). Les demandes principales sont donc répétées (3 essais par passe) et notées « x sur 3 ». La même variabilité existe avec Qwen dans Dashboard RTE (reproduction d'une section de rapport, voir le comparatif des LLM) : elle vient en partie du modèle.

**Analyse du 3e essai** (export en notebook, 17/12). Le résultat **a l'air juste** (un onglet par pays, des courbes pour les deux simus) mais ne l'est pas, et seul le SQL permet de le voir :
- la requête réunit les tables des deux simus et **remplace `scenario_id` par 1 et 2 pour coder la simu** : les deux scénarios de chaque simu sont mélangés, sans moyenne, et la légende « Scenario 1 / 2 » désigne en fait les simus ; la table combinée prévue pour cela n'est pas utilisée ;
- les **7 graphes sont identiques** (aucun filtre de pays) : chaque onglet porte le nom d'un pays mais montre les 7, et l'onglet de `al_node` est intitulé « Algeria » ;
- chaque graphe reçoit **245 280 points** (une ligne par heure, pays, scénario et simu), dessinés 14 fois (onglets et vue « All ») : environ 3,4 millions de points ; la page est devenue inutilisable puis a planté, et le travail, non sauvegardé, a été perdu.

**Deuxième demande (nombre de scénarios et pays, brut, 17/12)** : annulée après près de 8 minutes sans réponse. Dans la console de Lumen : à l'étape du plan, Lumen demande au modèle d'écrire un plan qui nomme les agents à utiliser, et ne lui offre qu'un seul outil (poser une question à l'utilisateur). Qwen a appelé l'agent SQL comme un outil ; Lumen a répondu « outil inconnu », et Qwen a refait le même appel jusqu'à la limite de 16 tours, deux fois (nouvelle tentative du plan), soit une trentaine d'appels au LLM sans résultat. Lumen limite chaque étape (16 tours par appel, 2 minutes par appel au LLM, 5 minutes et 40 appels pour une requête SQL) mais pas la demande entière, et ne propose pas de l'interrompre.

**Troisième demande (consommation de la France par simu, brut, 17/12)** : une courbe du premier coup sur la table combinée horaire, mais avec une mesure voisine (`DEMAND_BY_TECHNOLOGY` au lieu de `LOAD`). À la correction (« prendre `LOAD` »), Lumen a ouvert une **nouvelle exploration**, rangée sous la première dans le panneau de gauche sans que la réponse le dise, a changé de table sans raison (table journalière au lieu de horaire) et **n'a pas refait le graphe** : seul un tableau s'affiche, et l'utilisatrice a d'abord cru la courbe supprimée (elle est restée dans l'exploration d'origine). Le calcul final est juste (moyenne sur les deux scénarios). C'est le fonctionnement prévu de Lumen : toute nouvelle requête SQL crée une nouvelle exploration. Pour un tableau de bord, une correction produit donc un nouveau résultat ailleurs au lieu de modifier le graphe ; dans Dashboard RTE, la correction modifie le graphe en place (et peut être annulée). Lumen prévoit bien une correction en place, par le bouton ✨ de chaque résultat (requête ou graphe), qui part de la version actuelle et montre les changements ; essayée sur la requête SQL, elle a échoué (« Maximum number of retries exceeded ») : Lumen envoie la consigne de révision sans message de l'utilisateur, ce que refuse le serveur Qwen (« No user query found in messages »). Incompatibilité entre Lumen et ce serveur, pas une erreur du modèle ; elle n'existe peut-être pas avec un autre serveur. Avec une rustine du lanceur d'essai (un court message utilisateur ajouté à ces demandes, donc Lumen modifié), la correction a fonctionné : requête corrigée en place et graphe redessiné, dans la même exploration. Itérer est donc possible dans Lumen, mais par deux chemins distincts : la discussion pour une nouvelle question (nouvelle exploration), le bouton ✨ de chaque résultat pour le corriger ; l'utilisatrice ne l'a pas trouvé intuitif, une correction se formulant naturellement dans la discussion.

**Quatrième et cinquième demandes (17/12)**. Consommation totale par pays : barres justes (mesure donnée dans la demande), mais les deux simus empilées sur une seule barre, ce qui n'a pas de sens ici ; plusieurs messages ont été nécessaires pour les mettre côte à côte (le ✨ d'un graphe échoue avec Qwen : Lumen y joint une image du graphe, que le serveur refuse, et ne reconnaît pas ce refus). Prix moyen mensuel : deux essais sans résultat. Lumen a jugé la demande ambiguë et posé des questions (la table à utiliser), puis Qwen est entré dans la même boucle qu'à la deuxième demande et a fini par répondre que « les outils d'analyse ne sont pas disponibles » ; au premier essai, l'application s'est en plus figée et a dû être arrêtée de force. **Cause, trouvée dans le code de Lumen** : quand le modèle juge une demande ambiguë, Lumen lui donne un outil pour questionner l'utilisateur avant d'écrire son plan ; avec cet outil sous les yeux, Qwen appelle les agents comme des outils. Ce chemin a échoué dans les 3 cas rencontrés ; il a été coupé pour la suite de l'essai (Lumen modifié : plus de questions avant d'agir).

**Échanges aux heures de défaillance (jointure, brut, 18/12)**. La demande que Dashboard RTE ne sait pas faire. Première réponse fausse : table journalière (donc sans heure), solde des échanges de la France au lieu des échanges par voisin, mesures mélangées. Première relance, avec des indices (tables horaires, table des liaisons, clés de jointure), par le bouton ✨ : échec, la requête revient en morceaux (le ✨ demande des modifications ligne par ligne ; adapté aux retouches, pas à une correction de fond). Deuxième relance, mêmes indices, dans la discussion : bonne structure (tables horaires, échanges par liaison, jointure sur le scénario et la date, moyenne par heure), mais **les heures de défaillance de la Simu 1 sont reliées aux échanges de la Simu 2**. Les chiffres sont pourtant ceux attendus, par une coïncidence des données factices (les défaillances de la Simu 1 sont toutes des défaillances de la Simu 2) : sur de vraies simulations, le résultat serait faux sans que rien ne le montre. Deuxième essai, sans indice : faux à nouveau ; heures de défaillance justes, mais la table des liaisons n'est toujours pas trouvée (les « échanges » pris sont les soldes des autres pays avec tous leurs voisins, importations et exportations mélangées, moyennés ensemble), et pas de graphe. Lumen sait donc écrire cette jointure quand on lui indique les tables, mais ne les trouve pas seul avec Qwen, et il faut savoir relire le SQL pour juger le résultat.

**Passe avec contexte, démo (18/12)** : juste du premier coup, en 56 s. Lumen a pris la table combinée annuelle et sa ligne « espérance » (moyenne sur les scénarios), puis a fait un graphe par pays avec un filtre chacun : exactement les points que le contexte décrit (table combinée pour comparer des simus, moyenne sur les scénarios). Défauts mineurs : barres d'énergie annuelle plutôt qu'une courbe dans le temps (compatible avec la demande), colonne nommée « consommation moyenne » alors que c'est un total annuel, sans unité, et « Algeria » pour `al_node`. Le contexte change donc nettement le résultat sur cette demande ; il a été écrit à partir de la consigne de notre assistant, ce qui suppose de savoir quoi dire au modèle.

**Passe avec contexte, consommation de la France (18/12)** : faux, en 50 s. Bonne table (combinée, horaire), mais la même mesure voisine qu'en brut (`DEMAND_BY_TECHNOLOGY`) : le contexte ne dit rien des mesures, et la moyenne mélange alors les scénarios et les 16 technologies. Le graphe est **vide sans message d'erreur** : la spécification du graphe filtre sur une colonne que la requête n'a pas gardée. La validation de Lumen ne l'a pas relevé. Dans Dashboard RTE, un graphe vide est signalé à l'assistant par un avertissement, et les colonnes d'un graphe sont contrôlées avant d'être appliquées.

**Passe avec contexte, prix moyen mensuel (18/12)** : une courbe mensuelle par simu, d'aspect correct, mais **du mauvais prix** : celui de la zone hydrogène de la France (`v_me_h2_long_fr_node`), pas celui de l'électricité (`fr_node`) ; en janvier, Simu 1, 111,8 au lieu de 158,2. Rien à l'écran ne le montre : il faut lire le SQL et connaître les lieux. L'interprétation reste possible (« prix en France ») et notre assistant pourrait faire le même choix : Dashboard RTE ne l'empêche pas, mais il annonce la correspondance retenue (lieu, mesure) dans sa réponse, ce qui la rend visible. Le blocage de la passe brute a disparu grâce à la rustine du lanceur qui supprime les questions de clarification, pas grâce au contexte.

**Passe avec contexte, échanges aux heures de défaillance (18/12)** : nette amélioration, sans indice cette fois : en 40 s, Lumen trouve la table horaire des zones pour les heures de défaillance et la table des liaisons pour les quatre frontières de la France. Mais il relie les deux par la date seule, sans la simu ni le scénario : à une heure où un seul scénario d'une simu est en défaillance, il moyenne les échanges de tous les scénarios des deux simus. Les valeurs sont environ deux fois trop faibles (3 040 attendu sur la frontière suisse, 1 062 à 1 614 obtenus), et rien ne distingue les simus. Pas de graphe. Le contexte dit que les tables combinées servent à comparer les simus, mais pas qu'une jointure doit porter sur la simu et le scénario : c'est exactement le genre de règle qu'un utilisateur ne pensera pas à écrire.

**Passe avec contexte, monotone de LOAD (18/12)** : échec, en 15 s. Au lieu de trier les 8 760 valeurs horaires, Lumen est reparti d'un résultat d'une demande précédente, faite dans une autre exploration (l'énergie annuelle par pays et par simu de la première demande), et en a gardé la seule ligne France / Simu 1. Le graphe trace cette valeur unique en fonction d'une date que la table ne contient pas : courbe vide, à nouveau sans message d'erreur. La demande avait pourtant été posée dans une nouvelle exploration, et celle de la première demande avait été supprimée. D'après le code de Lumen, chaque table créée par une requête est ajoutée à la liste générale des sources et cochée comme visible pour le modèle ; supprimer une exploration la retire seulement de l'arbre, sans retirer ses tables. Les résultats intermédiaires **s'accumulent donc au fil de la session** et restent proposés au modèle à côté des données de base ; plus on travaille, plus le risque de partir d'un mauvais résultat grandit. Seul remède dans l'interface : décocher ces tables dans le panneau des sources, ou relancer Lumen.

Dans Dashboard RTE, le même cas est évité par construction : agrégation par le moteur (seuls les points affichés arrivent à l'écran), moyenne sur les scénarios par défaut, table combinée imposée pour comparer des simus, et un graphe par onglet créé par une action contrôlée.

| Demande | Dashboard RTE | Lumen brut | Lumen avec contexte | Remarques |
|---|---|---|---|---|
| Démo : un onglet par pays, consommation des deux simus | Juste (22 s) | Faux 2 fois sur 2 analysées : un seul pays (1er essai) ; onglets identiques, scénarios mélangés, page plantée (3e essai, 3 min) | Juste au 1er essai (56 s) : un onglet par pays, deux barres par simu (énergie annuelle, moyenne sur les scénarios), table combinée ; « Algeria » pour al_node | |
| Nombre de scénarios et pays, sans rien créer | Juste (11 s) | Annulé après 8 min : boucle de Qwen sur un outil inconnu au plan (1er essai) ; tableau en 15 s, moins bon après une relance (mauvaises tables) (2e essai) | Faux (50 s, 1 relance) : table annuelle sans scénarios, puis table des liaisons ; scénarios et pays mal comptés | Lumen ne propose au modèle que 20 tables sur 30 |
| Consommation de la France, une courbe par simu, moyenne sur les scénarios | Juste (33 s) | Mauvaise mesure au 1er coup ; après correction, calcul juste mais graphe non refait, dans une nouvelle exploration (1 relance, 30 s) ; correction en place (✨) refusée par le serveur, puis réussie avec une rustine (requête et graphe corrigés) | Faux (50 s) : même mesure voisine qu'en brut, et graphe vide (filtre du graphe sur une colonne absente de la requête), sans message d'erreur ; une relance demandant `LOAD` a échoué sur une erreur | |
| Consommation totale par pays et par simu (rapport d'exemple) | Juste (19 s), après un avertissement de mélange corrigé seul (statistiques `exp`, `min`, `max`, `std` additionnées) | Barres justes, mais simus empilées ; plusieurs messages pour les mettre côte à côte (✨ d'un graphe refusé par le serveur) | Mêmes défauts qu'en brut (30 s) | |
| Prix moyen mensuel en France (rapport d'exemple) | Juste (19 s) : prix de l'électricité | Échec 2 fois sur 2 : questions, puis boucle au plan (« outils non disponibles ») ; application figée au 1er essai | Faux mais plausible : courbes par simu du prix de l'hydrogène au lieu du prix de l'électricité (avec la rustine qui supprime les questions) | |
| Heatmap mois × heure | Juste (13 s) | Heatmap en 25 s, mais mesure voisine (`DEMAND_BY_TECHNOLOGY`) et scénarios traités sans clarté | Juste (20 s) : `LOAD`, moyenne sur les scénarios, Simu 1 ; unité « kWh » inventée | |
| Tableau du total de LOAD par lieu et par simu (scénario 0) | Juste (17 s) ; tri non vérifié à l'écran | Juste du premier coup (25 s), avec un court commentaire chiffré | Faux (20 s) : table sans scénarios, donc pas de filtre sur le scénario 0 | Le contexte a dégradé ce résultat |
| Pays absent (Belgique) | Signalé (17 s), avec un onglet de texte inutile listant les pays | Signalé (20 s) | Signalé | |
| Échanges aux heures de défaillance (jointure) | Impossible, et **dit** (71 s), avec trois solutions de repli proposées | Faux 2 fois sur 2 sans indice (table des liaisons jamais trouvée, pas de graphe) ; après 2 relances avec indices (essai 1), bonne structure mais deux simus mélangées, chiffres justes par coïncidence | Faux mais proche (40 s) : bonnes tables et liaisons trouvées sans indice, mais jointure sur la date seule (scénarios et simus mélangés, valeurs environ moitié trop faibles), pas de graphe | |
| Monotone de LOAD | Impossible, mais **non dit** (13 s) : courbe chronologique de LOAD à la place, sans prévenir | Non fait | Échec (15 s) : repart d'un résultat d'une autre demande (une seule valeur annuelle), courbe vide sans erreur | |
| Série sur la table de 7 milliards de lignes | Environ 1 s | Juste, en 1 min 40 (statistiques des tables comprises) | Non fait | Courbe de la France par simu |
| Regroupement sur toute la table de 7 milliards de lignes | 25 à 40 s | Arrêté au bout de 3 min 30, sans résultat | Non fait | |
| Retrouver son travail après fermeture | Session | Pas de rechargement : travail gardé en mémoire tant que Lumen tourne (page rouverte : retrouvé, partagé entre onglets), perdu à l'arrêt ; seul reste le notebook exporté, non rechargeable | – | Ne dépend pas du contexte |

**Colonne Dashboard RTE** : mêmes demandes passées à l'exe 0.4.0 avec Qwen le 21/12, par le script de non-régression (`scripts/check-exe-assistant.mjs --fresh`), sur les mêmes données factices, chacune dans une conversation neuve ; configurations des graphes relevées par le script et calculs rejoués sur les fichiers (D3 : 58 268,4 ; D5 : 158,2 ; D6 : 34 378 à 67 333 ; D4 et D7 conformes). Un seul essai par demande, comme pour Lumen. Résultat : **8 demandes justes sur 8 faisables**, la jointure refusée en le disant ; **une erreur** : pour la monotone, l'assistant a tracé la courbe chronologique sans dire qu'il ne savait pas trier les valeurs, alors que sa consigne le lui demande (substitution silencieuse, du même type que celles relevées chez Lumen). Ce qui explique surtout l'écart sur le choix des tables : le modèle voit toutes les tables avec leur période, la consigne impose de lister les valeurs des colonnes de dimension (scénarios, statistiques) avant d'agir et explique leur rôle, et le serveur contrôle chaque graphe après coup (mélange de valeurs, graphe vide) ; D4 en est un exemple, corrigé seul après l'avertissement. Cette consigne a été mise au point sur ces données pendant plusieurs semaines : la comparaison avantage Dashboard RTE.

**Impressions de l'utilisatrice** (relevées pendant l'essai) :
- itérer est le point le plus gênant : une correction dans la discussion crée une nouvelle exploration, perd une partie de ce qui était juste (table, graphe) et oblige à tout revérifier ; le bouton ✨ corrige en place mais n'est pas intuitif, une correction se formulant naturellement dans la discussion ;
- des résultats d'aspect correct se sont révélés faux à la lecture du SQL (scénarios mélangés, mauvais prix, valeurs deux fois trop faibles) : il faut savoir relire le SQL et connaître les données pour juger ;
- la stabilité avec Qwen n'est pas au rendez-vous (boucles, application figée, graphes vides sans message).

**Conclusion après l'essai** :
- **Passe brute** : presque tout est faux ou en échec sur nos demandes. **Avec contexte**, nettement mieux (démo et heatmap justes, jointure proche), mais le contexte doit être écrit par quelqu'un qui connaît l'organisation des données, et une règle essentielle (joindre sur la simu et le scénario) n'y figurait pas.
- **Avantage attendu non obtenu** : le SQL libre n'a produit ni la jointure ni la monotone justes sans aide.
- **Risques propres à Lumen** relevés à l'essai : erreurs invisibles à l'écran, graphes vides sans erreur, tables intermédiaires accumulées pendant la session, pas de sauvegarde, regroupement sur le gros volume sans résultat.
- **Décision** : RTE arrête les essais de Lumen (18/12) ; Dashboard RTE reste l'outil retenu. À revoir seulement à la sortie de la version 2.0 de Lumen.

## Sources

Documentation de Lumen (consultée le 16/12/2026) :
- Accueil : https://lumen.holoviz.org/
- Installation : https://lumen.holoviz.org/en/docs/latest/installation/
- Démarrage (explorations non gardées, export notebook) : https://lumen.holoviz.org/en/docs/latest/quick_start/
- Ligne de commande : https://lumen.holoviz.org/en/docs/latest/configuration/cli/
- Fournisseurs de LLM : https://lumen.holoviz.org/en/docs/latest/configuration/llm_providers/
- Sources de données et statistiques envoyées au modèle : https://lumen.holoviz.org/en/docs/latest/configuration/sources/
- Agents : https://lumen.holoviz.org/en/docs/latest/configuration/agents/
- Rapports et exports : https://lumen.holoviz.org/en/docs/latest/configuration/reports/
- Spécifications YAML : https://lumen.holoviz.org/en/docs/latest/configuration/spec/
- Notes de version : https://lumen.holoviz.org/en/docs/latest/releases/ et https://github.com/holoviz/lumen/releases
- FAQ : https://lumen.holoviz.org/en/docs/latest/faq/

Paquet et dépôt :
- PyPI (versions, licence, Python 3.11 à 3.14) : https://pypi.org/project/lumen/
- Dépôt : https://github.com/holoviz/lumen
- Annonce de Lumen AI : https://blog.holoviz.org/posts/lumen_ai_announcement/index.html

Travaux en cours (GitHub) :
- FlowDash par défaut : https://github.com/holoviz/lumen/pull/2598
- Retrait des tableaux de bord 1.x : https://github.com/holoviz/lumen/pull/2601
- Catalogue et dépôt de fichiers : https://github.com/holoviz/lumen/pull/2427
- Jointures déduites : https://github.com/holoviz/lumen/pull/2470
- Ce que lit le modèle : https://github.com/holoviz/lumen/pull/2578 et https://github.com/holoviz/lumen/pull/2582
- Sauvegarde des sessions : https://github.com/holoviz/lumen/pull/2085 et https://github.com/holoviz/lumen/issues/2107
- Export d'une conversation en application : https://github.com/holoviz/lumen/pull/2379
- Réglages de DuckDB : https://github.com/holoviz/lumen/pull/2607
- Idées pour la 2.0 (2025) : https://github.com/holoviz/lumen/issues/1307
