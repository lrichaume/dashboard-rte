# Plan du POC

État, décisions en vigueur et reste à faire, en bref. Le détail de chaque fonctionnalité (essais, mesures, vérifications, défauts corrigés) est dans `docs/JOURNAL.md` (sur le poste seulement, hors dépôt depuis le 24/12).

## État (24/12)
- **0.5.1 préparée** (24/12) : améliorations de l'assistant avec Qwen et visite guidée réorganisée ; remplace la 0.5.0 (poussée avec son tag). À pousser avec le tag `v0.5.1`, Release GitHub à publier, puis à annoncer à la cliente.
- **0.4.0 livrée** (zip du 14/12, avec `Documentation`). Démo du 11/12 devant DIA² (RTE) réussie : le projet continue. CI et Release GitHub faites le 16/12.
- **Comparatif Lumen AI terminé** : essai arrêté par la cliente le 18/12, piste abandonnée (pas de tableau de bord, graphes non modifiables à la main, difficultés avec Qwen) ; `docs/COMPARATIF_LUMEN.md`. `C:\lumen-test` effacé (21/12).
- **Rapport d'exemple de la cliente** (HTML R Markdown, hors dépôt : `..\..\RapportHTML\RapportHTML\Rapport analyse MonEtude.html`) : environ 45 graphes sur 59 faisables avec la 0.4.0 ; jointures, monotones, épisodes et quantiles le sont devenus avec les tables dérivées (compte à refaire).
- **Correspondances (cliente, 07/12)** : `FLOW_LIN` de `xx_yy_link` positif de xx vers yy. H2 : `p2g` = électrolyse, `gas` = imports bateau, `long_term_storage` = stockage long terme, `echanges` = importations (production) ou exportations (consommation), `consoelec` = consommation des centrales à H2, `load` = usages propres, `UNSP_ENRG` = énergie non distribuée, `SPIL_ENRG` = énergie non évacuée.
- **Jeu de volume** dans `C:\rte-volume` (`view_hour_area` : 7,05 milliards de lignes et 1 220 scénarios par simu ; environ 18 Go par simu), remis en ordre le 24/12 : mêmes noms de vues que les données d'exemple, **toutes sur l'année** (`view_hour_big` est devenue `view_hour_area`) ; vues journalières et annuelles calculées depuis les horaires (`npm run gen:year`). Vues `mid` et anciennes vues d'une semaine dans `C:\rte-volume-mesures`.
- **Serveur Qwen interne** : contexte de 100k tokens, refuse les images. C'est bien Qwen 3.6, même si le serveur s'annonce `qwen3.5` (confirmé par l'équipe du serveur, 21/12). On n'ajuste plus l'assistant à Qwen (10/12).
- Scénario de démo d'origine (réussi avec Qwen et Claude) : « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Fonctionnalités (versions)
- **0.1.0** : sources (une table par fichier, tables combinées « All simus »), onglets et graphes Perspective, agencement en rangées, assistant par tool calling (Qwen ou Claude).
- **0.2.x** : blocs de texte, hauteur automatique, « Fit to window height / content ».
- **0.3.0** : sessions `.rtedash`.
- **0.5.0** (24/12) : **instructions** de l'assistant (21/12) : profils du poste (texte et codes couleur), instructions de session dans le `.rtedash`, panneau **Instructions** ; consigne du code générique, partie Antares dans le profil par défaut. **Codes couleur des séries** appliqués par l'application (21/12). **Tables dérivées** (jointure, monotone, épisodes) et **quantiles** (23/12).
- **0.5.1** (24/12) : assistant plus sûr avec Qwen (voir « Banc Qwen »), visite guidée réorganisée.
- **0.4.0** : annuler / rétablir, aperçu des modifications de l'assistant (Validate / Reject), compteur de tokens, panneau de l'assistant redimensionnable, fichier joint avec plan à valider pour un rapport, réponses en Markdown, retours de la visite guidée (14/12).

## Reste à faire
**Backlog de la cliente (réunion du 18/12)**. Prochaine réunion le **vendredi 08/01** ; 7 jours de travail d'ici là (21, 23, 24/12 ; 04, 06, 07, 08/01). Priorités de l'utilisatrice : instructions, graphes impossibles, vidéo, puis export si le temps le permet. Ordre proposé (à valider) :
1. ~~Instructions~~ : fait le 21/12 (voir « Décisions »).
2. ~~Graphes impossibles~~ : fait le 23/12 (tables dérivées et quantiles, voir « Décisions »).
3. **Export** (1 j) : tableau de bord en HTML, **interactif** (rapport interne, données dans le fichier) ou **figé** (rapport diffusable, images) ; graphes en PNG (méthode `plugin` de Perspective) ; SVG non fourni par Perspective, à étudier.
4. **Vidéo** (0,5 j, le dernier jour, une fois les fonctionnalités prêtes) : moins de 1 min 30, sans voix, cartons titres entre les fonctionnalités ; scénario et session de démo préparés par Claude, enregistrement par l'utilisatrice.

**Après le 08/01, ou si le temps le permet** (à confirmer) :
- **Sessions et dossiers** : la session enregistre les chemins des simulations (plus le dossier du fichier comme racine) ; simulations ouvertes depuis des dossiers différents ; **enregistrement comme modèle**, pour recréer la session sur d'autres données Décisions (21/12) : simu introuvable → l'utilisateur indique son chemin ; deux simus de même nom → renommage par défaut (« Simu 1 (2) »), modifiable ; ouverture d'un modèle → correspondances de simus pré-remplies, modifiables. Les clients listeront a priori des chemins d'un serveur interne.
- **Accès de l'assistant aux données** : case à cocher « envoi des données au LLM », décidée par l'utilisateur (décoché par défaut) ; outil de requête construit à partir de paramètres validés (jamais de SQL libre) ; dossier de **comparaison** de la puissance d'analyse des LLM (questions inventées ou demandées à la cliente en janvier).
- **View config dans le contexte** : fichiers `view_config_*.yml` du [GEMS-ViewsBuilder](https://github.com/AntaresSimulatorTeam/GEMS-ViewsBuilder) (exemples hors dépôt : `..\..\visualisation_sorties`) : mesures retenues, granularité, scénarios, lieux par vue ; les définitions (agrégation, unités) sont dans les catalogues du dépôt. Peut-être via les instructions de profil ou de session.
- **Images de graphes jointes** (Claude seulement ; budget 2 $, au plus 5 $).
- **Modèles par étude** : HTML DIESE (le rapport d'exemple), « rejeu » (rapport attendu), antaresViz (à préciser).
- **Antares Web (AntaREST)** : attendre la stabilisation de l'API et le Parquet ; pas de conversion CSV → Parquet.
- Hors périmètre : utilisateurs simultanés en client-serveur (Andromède).

**Autres points**
- Vues journalières : moyennes ou sommes ? Réponse probable dans les catalogues du view builder.
- **CSV : deux défauts non corrigés** (voir « Problèmes connus ») ; les sorties d'Antares Web devraient passer au Parquet.
- Qualité des appels d'outils du modèle du client sur une vraie demande.

### Évolutions possibles
- Sauvegarde automatique de la dernière session.
- Graphes liés (`perspective-workspace`).
- Cartes (Map Scatter, Map Line, Map Density) : points par longitude et latitude ; fond de carte chargé depuis Internet, à valider. Pas de choroplèthe.

## Questions ouvertes
- **À poser à la cliente le 08/01** : des vues équivalentes peuvent-elles porter des noms différents d'une simu à l'autre (correspondance de vues pour les modèles de session) ?
- LLM du client : a priori son propre serveur avec **Qwen 3.8** (« compatible OpenAI »), non testé.
- Exe non signé : alerte SmartScreen, sans blocage chez la cliente (10/12).
- Format des fichiers de vues (CSV, Parquet) : séparateurs, dates, décimales.

## Décisions en vigueur
**Produit**
- Pas de règle métier codée en dur. L'assistant déduit (par exemple un pays à partir d'un lieu), agit, et **annonce la correspondance retenue** (titres d'onglets « Pays (code) ») ; il ne pose une question que s'il est vraiment bloqué. Forme des graphes selon la formulation de l'utilisateur. **Exception : un rapport joint** → plan à valider d'abord (une ligne par graphe : table, mesure ou « impossible », calcul, filtres et axes), construction après la réponse (idée de l'utilisatrice, 09/12).
- Corrections de l'assistant **génériques** (avertissements des outils, principes), jamais propres à un rapport ou à un jeu de données : avertissements de mélange caché par une moyenne, de mois triés comme du texte, de moyenne sur plusieurs pas de temps ; graphe en double refusé ; période de chaque table affichée.
- Exe livré en **dossier zippé** (pas d'installateur), documents dans `Documentation`, téléchargé par la cliente sur la page Releases de GitHub. Documents pour la cliente en **français** et en Markdown. Versions `0.x` : correction = `0.x.y`, fonctionnalité = `0.(x+1).0`.
- Données factices en Parquet (`npm run gen:data`, 14 Mo par simu dans l'exe) : **année 2026 heure par heure**, 2 scénarios, 7 lieux, même modèle que le jeu de volume (`scripts/sim-model.ts`) ; vues journalière et annuelles calculées depuis les horaires ; ordre des colonnes variable, `scenario_id` BIGINT ou VARCHAR selon le fichier.
- L'application démarre sans onglet ; un clic sur une table crée l'onglet s'il n'y en a pas. `create_tab` de l'assistant réutilise un onglet vide au titre par défaut.
- **Annuler / aperçu** : historique d'états entiers dans le backend (100 étapes, vidé par une session), une étape par tour de l'assistant et par passage dans le panneau de configuration d'un viewer (de l'ouverture à la fermeture ; hors panneau, réglages à moins de 1,5 s). `settings` (panneau ouvert) n'est jamais stocké. Aperçu ouvert par la première modification de l'assistant ; les modifications à la main en font partie ; Reject = une étape (Ctrl+Z rend tout et rouvre l'aperçu) ; Ctrl+S enregistre l'aperçu tel quel. L'assistant reçoit une note quand le tableau a changé hors de lui.
- **Scénarios** (profil Antares) : sans indication de l'utilisateur, l'assistant fait la **moyenne sur les scénarios** (`avg` si une ligne par scénario et par point, sinon somme de `metric_value / N`) et l'annonce (usage habituel du client).
- **Table d'un graphe** : un graphe sur une seule simu utilise la table de cette simu, jamais la table combinée, même si elle est seule ouverte (une simu ouverte plus tard s'y mélangerait) ; table combinée seulement pour comparer.
- **Instructions** (21/12) : la consigne du code (`prompt.ts`) est générique ; le métier vient des instructions de l'utilisateur, ajoutées à la consigne à chaque demande : **profil** actif (`instruction-profiles.json` du dossier de l'application ; texte et codes couleur `#rrggbb`, saisis au sélecteur, en hexadécimal ou en RGB) puis instructions de **session** (`.rtedash`, prioritaires). Profil par défaut « Antares » (`defaultProfile.ts`) : ancienne partie métier de la consigne et couleurs Plotly du rapport d'exemple. L'assistant ne les modifie pas. Avertissements des outils (scénarios) laissés dans le code.
- **Codes couleur des séries** (21/12) : l'assistant donne des couleurs par **valeur** (`series_colors`), gardées dans le graphe (`seriesColors`, sessions, annulation) ; l'interface refait la palette de Perspective (couleurs par rang) après chaque dessin, d'après `view.column_paths()`, sans nouvelle agrégation. Palette changée à la main = codes désactivés sur ce graphe ; case **Use colour codes** du menu **⋯**.
- **Tables dérivées** (23/12) : jointure (même simu, une valeur par clé), monotone (toutes les heures de tous les scénarios triées ensemble ; moyenne d'abord en option), épisodes par durée. Paramètres dans l'état (`derived` : annuler, aperçu, sessions), SQL écrit par `backend/derived.ts`. Une table par définition ; sur « All simus », `simu` toujours en clé ou en série. À la création par le formulaire, monotone et épisodes ajoutent leur graphe à l'onglet actif (24/12) ; pas la jointure (pas de graphe évident). Table supprimée : ses graphes restent en « Unknown table ». Pas de table dérivée d'une autre.
- **Écriture naturelle acceptée** (24/12, `naturalSpec.ts`) : expression écrite dans un axe ou un filtre, quantiles montrés par leur nom, liste de nombres dans un filtre, `CASE` sans `ELSE` (lignes hors cas filtrées) ; réécrits par l'application, puis contrôlés comme avant.
- **Table trop courte** (24/12) : pour une table dérivée ou un nouveau graphe, si une autre table du dossier a le même filtre sur une période au moins double (même pas de temps), l'assistant est **refusé** avec la table à prendre (il ignorait l'avertissement) ; à la main, simple avertissement. Une condition sur la date vaut choix de la période.
- **Total sur une table journalière** (24/12) : si une table horaire a les mêmes lignes, l'assistant est refusé et renvoyé vers elle (une ligne journalière peut être une moyenne : 17 000 GWh au lieu de 410 000). Juste dans les deux cas, moyenne ou somme.
- **Jointure sans la clé de scénario** : colonnes de jointure proposées d'après les données (colonnes communes qui varient sous le filtre), avertissement s'il en manque une.
- **Quantiles** (23/12) : agrégats `median`, `p1`… `p99` (macros DuckDB déclarées par le handler).
- **Consigne de l'assistant** courte (règles essentielles en tête, chacune une fois ; résultats d'outils des demandes précédentes raccourcis). Une règle que Qwen ne suit pas se place plutôt près de la demande (note après le plan d'un rapport, avertissements des outils).
- **Demande longue** : pas de limite fixe de tours ; pause tous les 30 tours ou 60 appels d'outils, avec **Continue** / **Stop** dans le panneau (comme « Attendre / Fin de tâche » de Windows).
- **Fichier joint** (`assistant/attachment.ts`) : HTML, `.txt`, `.md` (30 Mo), un seul, pour le message suivant ; pas d'image. Rapport HTML → plan sans valeurs (titres, graphes Plotly, tableaux DataTables) ; paragraphes en option, nombres masqués par `#`. Après le plan d'un rapport, une note rappelle les règles de reproduction. **View** montre ce qui part ; avertissement avec Claude. Gardé dans la conversation, pas dans les sessions.
- **Préférences de l'interface** (taille du panneau de l'assistant) gardées par le backend dans `ui-prefs.json` (le `localStorage` change à chaque lancement avec le port). Taille, position et état de la fenêtre dans `window-state.json` (processus principal).
- **Compteur de tokens** : tokens seulement, **pas de prix** dans l'application (il vieillirait). Repère (10/12) : section du rapport avec Claude, 355k tokens d'entrée et 5,5k de sortie = 0,33 $ (91 % lus depuis le cache).
- Réglages du fournisseur LLM **en mémoire seulement**, à ressaisir à chaque lancement ; un seul bouton « Save and test ». Défaut Claude : `claude-opus-5-5`.
- **Profils LLM de démo** (10/12) : fichier local `DASHBOARD_LLM_PROFILES` (JSON, clés comprises, **jamais dans l'exe ni le dépôt**), liste « Preconfigured » au-dessus du formulaire habituel ; changement de fournisseur sans relancer. Démo : `C:\rte-demo\Lancer la démo.cmd` et `llm-profiles.json` (clés à saisir par l'utilisatrice). Exe lancé sans la variable = exe du client.
- **Sessions** : fichier JSON `.rtedash` (onglets, blocs, agencement, description, instructions de session, simulations ouvertes), **sans chemin local**, ni conversation, ni réglages du LLM. Enregistré par défaut dans la racine, à côté des simulations ; **à l'ouverture, le dossier du fichier devient la racine** et les simulations sont rouvertes par leur nom (absentes : graphes en « Unknown table », signalées). Ouvrir remplace le tableau de bord ; conversation remise à zéro. Pas de verrou (chacun travaille sur sa copie). L'assistant n'a pas d'outil de session.

**Architecture** (voir aussi `docs/ARCHITECTURE.md`)
- DuckDB natif dans le backend Node (processus principal d'Electron), exposé à Perspective comme **serveur virtuel** avec le handler hybride. Une vue DuckDB par fichier, `memory.<simu>__<fichier>` (noms en minuscules, `_`) ; tables combinées `memory.all__<fichier>` (`UNION ALL BY NAME`).
- Transport : HTTP + deux WebSockets (`/ws` Perspective, `/api` contrôle) sur 127.0.0.1, contrôle des `Origin` et `Host`. Même transport pour le navigateur (dev) et Electron.
- État JSON unique détenu par le backend, modifié seulement par les **actions typées** (`parseAction` pour les entrées non fiables, `applyAction` pure), les mêmes pour l'interface et l'assistant. `revision` n'augmente que pour un changement qui ne vient pas du viewer : l'interface ne refait `restore()` que dans ce cas.
- Les outils de l'assistant prennent une **spécification de graphe structurée**, contrôlée en trois niveaux : nos contrôles (plugin, colonnes, agrégats, filtres, styles d'après le catalogue des plugins), `validate("viewer")`, puis essai à blanc (`DESCRIBE`). Arguments inconnus refusés. Erreurs renvoyées au LLM avec les valeurs possibles.
- **Colonnes calculées** : seule exception au « pas de SQL libre ». Expression analysée par DuckDB (`json_serialize_sql`), arbre limité à une liste blanche, SQL **régénéré** par DuckDB stocké. Les expressions des sessions reçues passent par la même liste ; celles faites à la main dans le viewer, non.
- Requêtes LLM par `net.fetch` dans Electron (proxy et certificats Windows) ; en dev, `--use-system-ca`.
- Changer de racine = nouvelle instance DuckDB (`allowed_directories` ne peut plus changer) ; `Sources.epoch` fait recréer le client Perspective et les viewers.

## Pièges techniques (à relire avant de toucher au code concerné)
- **Une connexion DuckDB par vue Perspective** (`hybridHandler.ts`) : une connexion exécute ses requêtes une par une, et une seule connexion bloquait tous les graphes. Fermer une connexion qui a encore une requête en file provoque des `bad_weak_ptr` : les appels en cours sont suivis vue par vue.
- Le handler hybride et l'adaptateur `NodeApiConnection` s'appuient sur des **interfaces non documentées** de Perspective : à revérifier à chaque mise à jour. Vues à plat en `TEMPORARY VIEW`, `viewSize` plafonné à 100 millions (`FLAT_ROW_CAP`).
- Nos tables n'ont pas de `rowid` : le générateur SQL « unordered » sert aux vues avec fenêtre, aux vues avec `split_by` sans `group_by` et aux essais à blanc (`tableDescribe`) ; le générateur standard seulement aux vues groupées sans fenêtre.
- **Filtres de date** : le viewer envoie des millisecondes ; le handler les convertit en texte UTC.
- **Min/max des barres d'un Datagrid avec `split_by`** : calculé par le handler sur les colonnes scindées (`viewGetMinMax`).
- **Fenêtres** : Perspective les calcule avant les filtres ; le backend ajoute à `partition_by` les colonnes filtrées par `==` et celles de `group_by`/`split_by`.
- **Tri sur une colonne de `group_by` non affichée** : le générateur trie les groupes par l'agrégat de la colonne (`count` par défaut pour une date : ordre arbitraire). Le handler retire cet agrégat ; avec un `split_by`, il retire le tri (`withGroupSort`).
- **Tables dérivées** : les clés d'une jointure sont stockées (`derived__<id>__keys`) ; en sous-requête, chaque graphe relisait la seconde table (11 s au lieu de 1 s). `quantile_disc` avec 1 000 quantiles est très lent : monotone par `row_number`.
- **Barres côte à côte** : mettre la série dans `group_by` et `split_by` (avec `group_rollup_mode: "flat"`) ; `stack: false` les superpose et en cache.
- **Lectures du LLM sur une table dérivée** : passer par `Sources.readable` (table d'origine, sans les conditions sur les mesures), sinon une valeur distincte ou un comptage révélerait des mesures.
- `filter_op: "or"` est ignoré par le générateur SQL (il fait un ET) ; `group_rollup_mode: "total"` échoue avec un `group_by`. L'agrégat par défaut d'un `group_by` n'est pas une somme : toujours le préciser.
- Format de nombre : `notation: "compact"` exige `compactDisplay`, et une seule borne de décimales peut donner une paire invalide (le backend complète).
- **Viewer** : il émet sa configuration complétée par ses défauts après `restore()`. `ChartBlock` ignore les événements pendant `restore()`, puis l'envoie en `update_chart` avec `baseline: true`, qui ne compte pas comme une modification de session. Une modification venant du viewer porte sa révision : refusée si le graphe a changé depuis. Événements d'un viewer démonté ignorés.
- **Annuler** : un changement venant du viewer ne change pas `revision` ; revenir à un état ancien donne aux graphes changés une révision plus haute (`withRevisions`), sinon le viewer ne refait pas `restore()`. Une `baseline` met à jour l'historique et la base de l'aperçu (la base est retrouvée par identité).
- Un viewer est recréé quand la liste des simus de sa table combinée change (la vue DuckDB est remplacée sans qu'il le sache).
- Un viewer est aussi recréé quand son bloc est rattaché à la page (rangées réordonnées) : un graphe de `viewer-charts` détaché perd son rendu et resterait vide (`reattach-watch`).
- **Dates** : horodatages sans fuseau envoyés en millisecondes UTC ; dans Electron, la page tourne en UTC (`Emulation.setTimezoneOverride`). En dev dans un navigateur, elles restent en heure locale.
- Supprimer une vue pendant une de ses lectures fait planter le WASM du serveur virtuel ; non reproduit avec le vrai viewer.
- Qwen : raisonnement dans un champ `reasoning`, `max_tokens` = 8 192 (réponse coupée : relance une fois). Réponse parfois entière dans `reasoning`, sans contenu : reprise comme réponse (14/12). Claude : renvoyer les blocs de raisonnement tels quels (`providerData`), clé vide refusée (le SDK irait sinon chercher des identifiants dans l'environnement).
- Claude : les blocs de raisonnement sont liés à l'historique tel qu'il était ; raccourcir les résultats d'outils des demandes précédentes le change (erreur 400 « Invalid signature… bound to a different conversation » à la demande suivante). Corrigé par `block_binding: drop_block` (beta `thinking-binding-controls-2026-08-01`) : raisonnements des demandes précédentes écartés.

## Problèmes connus (ouverts)
- Colonnes calculées de l'assistant exécutées sur 100 lignes seulement : une erreur qui dépend d'une valeur plus loin dans le fichier n'est pas vue (le graphe affiche alors l'erreur, l'assistant ne la connaît pas).
- **CSV à virgule décimale** (format Excel français) : `metric_value` lue comme du texte, pour toutes les simus de la table combinée, et alors envoyable au LLM par `distinct_values`.
- **CSV dont le type est déduit d'un échantillon** : entiers au début puis décimales → BIGINT, décimales arrondies sans erreur, colonne traitée comme une dimension.
- Gros CSV : relu en entier à chaque requête (Parquet conseillé).
- Grille à plat : seulement les 100 premiers millions de lignes (plafond du backend, 11/12 : au-delà de quelques milliards, la grille restait vide) ; taille de table affichée plafonnée à 2³²−1 ; défilement lointain lent (`LIMIT/OFFSET`).
- Quantile exact sur une très grande table sans filtre : plus de 20 s et 4 Go (577 millions de lignes), interrompu si on ferme le graphe.
- Heatmap : infobulles absentes avec un axe vertical numérique (l'assistant écrit l'axe en texte ; limite notée dans le mode d'emploi pour les heatmaps faites à la main).
- Codes couleur : seulement pour les séries d'un `split_by` (pas de couleur par catégorie de `group_by`). À la main dans Perspective, une couleur se règle par colonne.
- Qwen, production par filière avec les codes couleur (21/12) : couleurs justes, mais scénarios additionnés sans filtre ni moyenne (avertissement ignoré).
- Codes couleur invisibles en facettes (`facet_mode: grid` : Perspective donne la 1re couleur à chaque petit graphe) ; avertissement de l'outil. Qwen (essai de l'utilisatrice, 21/12) a décrit une disposition qu'il n'avait pas faite et inventé une cause aux couleurs absentes.
- Codes couleur : l'assistant nomme le libellé du profil (refusé s'il n'existe pas), l'application prend la couleur ; liste « valeur → libellé → couleur » dans le menu **⋯**. Avant (21/12) : 4 graphes sur 8 avec une valeur mal associée (SMR, Belgique) ; après : 0 sur 4, mais `long_term_storage` → « Hydrogene » une fois (discutable). Langue du profil : pas d'effet net (12 demandes).
- En dev dans un navigateur, les profils d'instructions restent en mémoire (perdus au redémarrage du backend), comme `ui-prefs.json`.
- **Banc Qwen du 24/12** (18 cas, 101 essais) : 95 % de graphes justes, contre 73 % avec la 0.5.0. Restent faibles : total par an « en moyenne sur les scénarios » (1 sur 4, réflexion en boucle), quantiles demandés « heure par heure » (compris « heure de la journée », 3 sur 6 ; « au cours du temps » : 12 sur 12, formule de la visite guidée), profil comparé de deux mois sur le gros volume (1 sur 3).
- Qwen confond parfois puissance et énergie, et peut deviner une valeur de filtre (graphe vide, désormais signalé par un avertissement) ; moyenne sur les scénarios vérifiée sur deux demandes seulement.
- Graphes d'un rapport avec Qwen : 68 % justes (banc du 10/12). Défauts restants : mesure voisine (LOAD pour DEMAND_BY_TECHNOLOGY), courbes au lieu de barres, réponse vide, emballement jusqu'à la pause des 60 appels (cher avec Claude).
- Reproduction d'une section de rapport avec Qwen **variable d'un essai à l'autre** : capacités bien refusées, mais libellés parfois bruts (`{(fe_type,…)}`), tableaux choisis différemment, titres en « TWh » alors que l'unité est inconnue. **Avec Claude** (10/12, un essai) : section propre du premier coup (voir le journal) ; la limite vient surtout du modèle.
- Qwen se trompe plus souvent que Claude au premier appel, mais se corrige après le refus ; temps par tour croissant avec la longueur de la conversation (pas d'élagage).
- Une colonne calculée faite à la main avec une fonction hors liste blanche est retirée à la réouverture de la session.
- Ctrl+S (ou Ctrl+Z) dans les 300 ms qui suivent une modification dans un viewer enregistre (ou annule) l'état d'avant ; le réglage est perdu avec Ctrl+Z.
- Un texte vide s'ouvre en modification à chaque affichage.
- Exe non signé, sans icône ni version dans ses propriétés. 14 vulnérabilités « modérées » de `npm audit` dans l'outillage ESLint (développement seulement).

## Mesures de référence
**Volume** (exe, 30/11, i9 32 threads, 31,6 Go ; B = 8 threads et `memory_limit` 4 Go) : 6,75 milliards de lignes par simu (18 Go de Parquet), 13,5 milliards dans la table combinée.

| Mesure | A | B |
|---|---|---|
| Ouverture d'une simu | 0,4 s | 0,4 s |
| Affichage à plat de la table combinée | 3,4 s | 3,9 s |
| Série filtrée (`group_by view_date`) | 0,6 s | 0,6 s |
| Même série par simu, table combinée | 1,6 s | 1,9 s |
| `group_by simu, metric_id` sur 13,5 milliards de lignes | 25,5 s | 40 s |
| Pic de mémoire du processus principal | 1,85 Gio | 1,08 Gio |

Tables dérivées, « All simus », 8 threads et 4 Go (23/12) : jointure 1,5 s puis 1,4 s par graphe ; monotone 4,8 s ; épisodes 3,1 s ; pic 1,8 Gio (`scripts/check-derived.mjs`).

Depuis la connexion par vue, une série lancée pendant un gros `group_by` répond en quelques secondes. Gros CSV (1,8 Go, 30 M lignes) : 1,4 à 2,3 s par requête.

**Assistant** : démo en 30 à 56 s (Qwen, selon la charge du serveur) et 31 à 35 s (Claude), environ 0,20 $ la démo avec Claude ; suites de 4 à 30 s.

## Outils de développement et de test
- Commandes, configurations de lancement, variables de l'exe et scripts : `README.md`.
- **Tests unitaires** : `npm test` (Vitest, `tests/`, sans LLM). Les tests de bout en bout restent des scripts Node hors dépôt, décrits dans le journal ; la non-régression de l'assistant se vérifie par `scripts/check-exe-assistant.mjs` (démo et suites de demandes).
- **GitHub** (dépôt public) : CI à chaque push (`poc`, `main`) ; un tag `v<version>` construit le zip et l'attache à une Release en **brouillon**, publiée à la main (voir `README.md`).
- Session d'exemple : `data/fake/Démo sessions.rtedash` (hors dépôt). Démo (`C:\rte-demo`, avec `llm-profiles.json`) : `Lancer la démo.cmd` (données d'exemple, année complète) et `Lancer sur le gros volume.cmd` (`C:\rte-volume`).
- Git : sur ce poste, `-c http.sslBackend=schannel` pour joindre GitHub.
