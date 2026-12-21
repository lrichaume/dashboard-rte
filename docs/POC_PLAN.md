# Plan du POC

État, décisions en vigueur et reste à faire, en bref. Le détail de chaque fonctionnalité (essais, mesures, vérifications, défauts corrigés) est dans `docs/JOURNAL.md`.

## État (16/12)
- **0.4.0 livrée** au client (zip du 14/12, 18 h 05, avec le dossier `Documentation`) ; elle comprend la 0.3.0 (sessions), jamais livrée seule. Visite guidée entièrement rejouée par l'utilisatrice dans l'exe. `main` = `poc` (fusionné le 14/12).
- **Démo du 11/12 devant DIA²** (RTE, déploiement de l'IA) : bien passée, **le projet continue**. Débriefing avec la cliente le 11/12 : nouveaux points, prochaine étape à planifier. Préparation de la démo : `docs/archives/DEMO_11_12.md`.
- **Rapport d'exemple de la cliente** (HTML R Markdown, hors dépôt : `..\..\RapportHTML\RapportHTML\Rapport analyse MonEtude.html` ; 59 graphes Plotly, 11 tableaux) : environ 45 graphes faisables. Impossibles : jointure entre deux tables (3 graphes d'échanges en défaillance), monotones, épisodes par durée, quantiles (cause et piste : `ARCHITECTURE.md`, section 4.2) ; absents des sorties : capacités installées, modulation nucléaire.
- **Correspondances (cliente, 07/12)** : `FLOW_LIN` de `xx_yy_link` positif de xx vers yy. H2 : `p2g` = électrolyse, `gas` = imports bateau (d'autres imports seraient d'autres `fe_type`, clusters thermiques), `long_term_storage` = stockage long terme, `echanges` = importations (production) ou exportations (consommation), `consoelec` = consommation des centrales à H2, `load` = usages propres, `UNSP_ENRG` = énergie non distribuée, `SPIL_ENRG` = énergie non évacuée ; zones court terme traitées comme les long terme.
- **Jeu de volume** dans `C:\rte-volume` (7,05 milliards de lignes et 1 220 scénarios par simu, 18 Go par simu). Vues horaires sur un an (`view_hour_big`, `view_hour_link`, `view_hour_area_h2`) ; vues annuelles calculées depuis elles (`npm run gen:year`) ; autres vues : copies des petites données factices.
- **Serveur Qwen interne** : contexte de 100k tokens, refuse les images (« At most 0 image(s) »). Décision du 10/12 : on n'ajuste plus l'assistant à Qwen.
- Scénario de démo d'origine (réussi avec Qwen et Claude, dans l'exe) :
  > « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Fonctionnalités (versions)
- **0.1.0** : sources (racine de données, un dossier par simu, une table par fichier, tables combinées « All simus » avec une colonne `simu`) ; onglets et graphes Perspective ; agencement en rangées (1 ou 2 blocs, tailles, glisser-déposer) ; assistant par tool calling (Qwen ou Claude), avec colonnes calculées en SQL contrôlé, fenêtres, totaux, mise en forme, agencement.
- **0.2.0** : blocs de texte (Markdown restreint) ; placement au-dessus et en dessous d'un bloc par l'assistant.
- **0.2.1** : hauteur automatique des textes ; « Fit to window height » et « Fit to content » ; axe vertical des heatmaps en texte ; correction d'une fuite indirecte (avertissement de mélange).
- **0.3.0** : sessions `.rtedash` (menu Session, Ctrl+S, description modifiable), partagées avec les dossiers de simulation.
- **0.4.0** : annuler / rétablir (`↶` `↷`, Ctrl+Z, Ctrl+Y) ; aperçu des modifications de l'assistant (bandeau Validate / Reject) ; compteur de tokens ; panneau de l'assistant redimensionnable, élargi (`⤢`) ou replié (`»`) ; fichier joint (📎 ou glisser-déposer) avec plan à valider pour un rapport ; réponses en Markdown ; premières lignes d'une très grande table ; retours de la visite (14/12) : menu ⋯ fixé à la fenêtre, clic droit dans l'exe, onglets (clic molette, molette), ligne visible à l'annulation d'un rejet, espacement des barres expliqué à l'assistant, rappel de New au-delà de 40k tokens par appel.

## Reste à faire
- **Débriefing de la cliente (11/12)**, ordre décidé le 16/12 (point avec la cliente le 18/12) :
  1. CI et Release GitHub (faites le 16/12, à pousser) ;
  2. ~~comparatif Lumen AI~~ : **terminé**. Essai avec Qwen du 16 au 18/12, **arrêté par la cliente le 18/12** (questions non gérées sur les fichiers de 20 Go) ; conclusions dans `docs/COMPARATIF_LUMEN.md` (sections 8 et 9) ; Lumen reste installé dans `C:\lumen-test` (à effacer avec son cache, voir `ESSAI_LUMEN.md`, section 7) ;
  3. **document des graphes impossibles à cause du dashboard** (pas des données), sur la base du rapport d'exemple, avec contournement et coût ;
  4. **instructions** : profils nommés d'instructions générales (sur le poste, un actif) et instructions de session (`.rtedash`), lues par l'assistant (pas modifiées) ; codes couleur à respecter ;
  5. **tables croisées**, cas général (voir les évolutions), même simu seulement, par le panneau Sources et par l'assistant ;
  6. **images de graphes jointes** (PNG, JPG ; Claude seulement, Qwen refuse) : livrable « ce que Claude reproduit, où Perspective bloque », images factices ou trouvées sur Internet ; budget visé 2 $, au plus 5 $ ; à confirmer avec la cliente le 18/12.
- Vues journalières : la cliente a-t-elle des moyennes ou des sommes ? Avec nos données d'exemple (moyennes), Qwen a sommé `view_day_area` pour une énergie annuelle (24 fois trop petite, voir le journal du 14/12).
- **CSV : deux défauts non corrigés** (voir « Problèmes connus ») ; la cliente doit fournir d'autres données, peut-être d'une autre structure : attendre (à reparler le 18/12).
- Qualité des appels d'outils du modèle du client sur une vraie demande (exe et connexion déjà vérifiés par la cliente le 10/12).

### Évolutions possibles
- Session utilisée comme modèle : correspondance de dossiers à l'ouverture (« Simu 1 → Simu 3 »).
- Sauvegarde automatique de la dernière session.
- Fichier de description des données (règles de nommage) fourni au LLM.
- Tables croisées (cas général) : ajouter à une table A une colonne d'une table B de la même simu, par des colonnes de jointure (exemple : `view_date`, `scenario_id`), un filtre sur B (exemple : LOLD de `fr_node`) et la colonne de B ; B agrégée par clé (moyenne par défaut) pour ne pas dupliquer de lignes. Vue DuckDB construite par le backend à partir de paramètres validés ; à prévoir : état et sessions, panneau Sources, outil de l'assistant. Estimation : 2 jours.
- Graphes liés (`perspective-workspace` : une sélection dans un graphe filtre les autres).
- Cartes (Map Scatter, Map Line, Map Density) : points par longitude et latitude, l'assistant écrirait un `CASE` des centres des pays. Fond de carte chargé depuis Internet, à valider avec le client. Pas de carte choroplèthe dans Perspective.

## Questions ouvertes
- LLM du client : a priori son propre serveur avec **Qwen 3.8** (fournisseur « compatible OpenAI »), non testé (nos essais : Qwen 3.6 et Claude Opus 5.5).
- Exe non signé : alerte SmartScreen, sans blocage sur le poste de la cliente (10/12).
- Fichiers des « vues » : CSV, Parquet ou les deux ? Si CSV : séparateurs de colonnes et décimal, format des dates, `metric_value` toujours écrit avec des décimales ou non.

## Décisions en vigueur
**Produit**
- Pas de règle métier codée en dur. L'assistant déduit (par exemple un pays à partir d'un lieu), agit, et **annonce la correspondance retenue** (titres d'onglets « Pays (code) ») ; il ne pose une question que s'il est vraiment bloqué. Forme des graphes selon la formulation de l'utilisateur. **Exception : un rapport joint** → plan à valider d'abord (une ligne par graphe : table, mesure ou « impossible », calcul, filtres et axes), construction après la réponse (idée de l'utilisatrice, 09/12).
- Corrections de l'assistant **génériques** (avertissements des outils, principes), jamais propres à un rapport ou à un jeu de données : avertissements de mélange caché par une moyenne, de mois triés comme du texte, de moyenne sur plusieurs pas de temps ; graphe en double refusé ; période de chaque table affichée.
- Exe livré en **dossier zippé** (pas d'installateur), documents dans `Documentation`, téléchargé par la cliente sur la page Releases de GitHub. Documents pour la cliente en **français** et en Markdown. Versions `0.x` : correction = `0.x.y`, fonctionnalité = `0.(x+1).0`.
- Données factices en Parquet (`npm run gen:data`, 14 Mo par simu dans l'exe) : **année 2026 heure par heure**, 2 scénarios, 7 lieux, même modèle que le jeu de volume (`scripts/sim-model.ts`) ; vues journalière et annuelles calculées depuis les horaires ; ordre des colonnes variable, `scenario_id` BIGINT ou VARCHAR selon le fichier. Demande de l'utilisatrice (14/12) : la cliente avait pris la semaine pour une limite de l'outil.
- L'application démarre sans onglet ; un clic sur une table crée l'onglet s'il n'y en a pas. `create_tab` de l'assistant réutilise un onglet vide au titre par défaut.
- **Annuler / aperçu** : historique d'états entiers dans le backend (100 étapes, vidé par une session), une étape par tour de l'assistant et par passage dans le panneau de configuration d'un viewer (de l'ouverture à la fermeture ; hors panneau, réglages à moins de 1,5 s). `settings` (panneau ouvert) n'est jamais stocké. Aperçu ouvert par la première modification de l'assistant ; les modifications à la main en font partie ; Reject = une étape (Ctrl+Z rend tout et rouvre l'aperçu) ; Ctrl+S enregistre l'aperçu tel quel. L'assistant reçoit une note quand le tableau a changé hors de lui.
- **Scénarios** : sans indication de l'utilisateur, l'assistant fait la **moyenne sur les scénarios** (`avg` si une ligne par scénario et par point, sinon somme de `metric_value / N`) et l'annonce. Demande de l'utilisatrice (10/12) : c'est l'usage habituel du client.
- **Table d'un graphe** : un graphe sur une seule simu utilise la table de cette simu, jamais la table combinée, même si elle est seule ouverte (une simu ouverte plus tard s'y mélangerait) ; table combinée seulement pour comparer.
- **Consigne de l'assistant** réécrite le 10/12 (7 000 caractères au lieu de 12 900 ; règles essentielles en tête, chacune une fois), `update_chart` renvoie à `add_chart`, résultats d'outils des demandes précédentes raccourcis : 20 à 40 % de tokens en moins. Une règle que Qwen ne suit pas se place plutôt près de la demande (note après le plan d'un rapport, avertissements des outils).
- **Demande longue** : pas de limite fixe de tours ; pause tous les 30 tours ou 60 appels d'outils, avec **Continue** / **Stop** dans le panneau (comme « Attendre / Fin de tâche » de Windows).
- **Fichier joint** (`assistant/attachment.ts`) : HTML, `.txt`, `.md` (30 Mo), un seul, pour le message suivant ; pas d'image. Rapport HTML → plan sans valeurs (titres ; graphes Plotly : titre, axes, type, séries, catégories en texte ; tableaux DataTables : colonnes, libellés de lignes) ; paragraphes en option, nombres masqués par `#` (choix de l'utilisateur). Texte envoyé tel quel. Après le plan d'un rapport, une note de l'application rappelle les règles de reproduction (mesure absente : pas de substitution ; tableau = Datagrid lignes × colonnes ; libellés extraits des codes) : Qwen les suit mieux là que dans la consigne générale. **View** montre ce qui part ; avertissement avec Claude. Gardé dans la conversation, pas dans les sessions.
- **Préférences de l'interface** (taille du panneau de l'assistant) gardées par le backend dans `ui-prefs.json` du dossier de données d'Electron : l'origine de la page change à chaque lancement (port libre), son `localStorage` aussi. Taille, position et état de la fenêtre dans `window-state.json` (processus principal).
- **Compteur de tokens** : tokens seulement, **pas de prix** dans l'application (il vieillirait). Repère (10/12) : section du rapport avec Claude, 355k tokens d'entrée et 5,5k de sortie = 0,33 $ (91 % lus depuis le cache).
- Réglages du fournisseur LLM **en mémoire seulement**, à ressaisir à chaque lancement ; un seul bouton « Save and test ». Défaut Claude : `claude-opus-5-5`.
- **Profils LLM de démo** (10/12) : fichier local `DASHBOARD_LLM_PROFILES` (JSON, clés comprises, **jamais dans l'exe ni le dépôt**), liste « Preconfigured » au-dessus du formulaire habituel ; changement de fournisseur sans relancer. Démo : `C:\rte-demo\Lancer la démo.cmd` et `llm-profiles.json` (clés à saisir par l'utilisatrice). Exe lancé sans la variable = exe du client.
- **Sessions** : fichier JSON `.rtedash` (onglets, blocs, agencement, description, simulations ouvertes), **sans chemin local**, ni conversation, ni réglages du LLM. Enregistré par défaut dans la racine, à côté des simulations ; **à l'ouverture, le dossier du fichier devient la racine** et les simulations sont rouvertes par leur nom (absentes : graphes en « Unknown table », signalées). Ouvrir remplace le tableau de bord ; conversation remise à zéro. Pas de verrou (chacun travaille sur sa copie). L'assistant n'a pas d'outil de session.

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
- Heatmap : infobulles absentes avec un axe vertical numérique (l'assistant écrit l'axe en texte ; limite notée dans le mode d'emploi pour les heatmaps faites à la main).
- Couleur réglable par colonne, pas par série d'un `split_by` (contourné par une colonne calculée par simu).
- Qwen confond parfois puissance et énergie, et peut deviner une valeur de filtre (graphe vide, désormais signalé par un avertissement) ; moyenne sur les scénarios vérifiée sur deux demandes seulement. Monotone demandée (21/12) : courbe chronologique tracée sans dire que le tri est impossible (règle 6 de la consigne non suivie).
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

Depuis la connexion par vue, une série lancée pendant un gros `group_by` répond en quelques secondes. Gros CSV (1,8 Go, 30 M lignes) : 1,4 à 2,3 s par requête.

**Assistant** : démo en 30 à 56 s (Qwen, selon la charge du serveur) et 31 à 35 s (Claude), environ 0,20 $ la démo avec Claude ; suites de 4 à 30 s.

## Outils de développement et de test
- Commandes, configurations de lancement, variables de l'exe et scripts : `README.md`.
- **Tests unitaires** : `npm test` (Vitest, `tests/`, sans LLM). Les tests de bout en bout restent des scripts Node hors dépôt, décrits dans le journal ; la non-régression de l'assistant se vérifie par `scripts/check-exe-assistant.mjs` (démo et suites de demandes).
- **GitHub** (dépôt public) : CI à chaque push (`poc`, `main`) ; un tag `v<version>` construit le zip et l'attache à une Release en **brouillon**, publiée à la main (voir `README.md`).
- Session d'exemple : `data/fake/Démo sessions.rtedash` (hors dépôt). Démo : `C:\rte-demo\Lancer la démo.cmd` et `llm-profiles.json`.
- Git : sur ce poste, `-c http.sslBackend=schannel` pour joindre GitHub.
