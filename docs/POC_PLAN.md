# Plan du POC

État, décisions en vigueur et reste à faire, en bref. Le détail de chaque fonctionnalité (essais, mesures, vérifications, défauts corrigés) est dans `docs/JOURNAL.md`.

## État (10/12)
- **0.2.1 livrée** au client le 04/12 (zip avec le dossier `Documentation` : mode d'emploi, visite guidée, architecture, comparatif des LLM).
- **0.3.0 : sessions enregistrées**, testée et approuvée par l'utilisatrice, fusionnée dans `main`. Zip non reconstruit.
- **0.4.0 sur `poc`** : annuler / rétablir, aperçu de l'assistant, compteur de tokens et chat agrandissable, **testés et approuvés** par l'utilisatrice le 09/12, avec les corrections du jour (graphe vide après un déplacement de rangée, barre d'onglets, largeur du panneau et taille de la fenêtre gardées). Fusion dans `main` : par l'utilisatrice. **Fichier joint** (10/12) fait sur `poc`, vérifié avec Qwen, **à tester par l'utilisatrice** (visite, partie D).
- **Prochaine échéance : démo le vendredi 11/12 à 10 h 30**, devant la branche DIA² de RTE (déploiement de l'IA), qui décide de la suite du projet. Pilotée par l'utilisatrice, avec Qwen 3.6 (Claude possible : environ 15 $ de crédit), sur le **jeu de volume** (`C:\rte-volume`). Livraison ensuite en **0.4.0**.
- **Déroulé final de la démo** (répétition du 10/12) : `docs/DEMO_11_12.md`.
- **Retours de la cliente (10/12)** : exe 0.2.1 lancé sur son poste (SmartScreen sans conséquence), branché sans difficulté sur leur LLM ; surprise par les données factices sur une semaine (crues un défaut de l'outil). Démo à distance ; qui présente les slides : à décider.
- **Fil de la démo** : volume rapide ; « voici notre rapport » (HTML R Markdown d'exemple, hors dépôt : `..\..\RapportHTML\RapportHTML\Rapport analyse MonEtude.html`) joint, l'assistant en refait une section sur nos données ; aperçu, correction, validation ; annulation ; compteur de tokens ; session ; feuille de route. Arguments pour DIA² : LLM interne, garde-fous, coût mesuré, outil général.
- **Plan de la semaine** (une session par fonctionnalité, l'une après l'autre) :
  - lundi 07 : données de volume réalistes (saisons, profils, prix, défaillance rare) et régénération ; essai de graphes du rapport avec Qwen ; Qwen 3.6 et les images ;
  - mercredi 09 : fait (fonctionnalités avancées au 07/12, testées le 09/12) ;
  - jeudi 10 : fichier joint fait (pas d'image : décision de l'utilisatrice) ; exe 0.4.0 reconstruit (contrôle `/api` : démo d'origine en 22 s avec Qwen) ; **profils LLM de démo** faits ; reste la répétition complète.
  - Après la démo : bibliothèque de graphes (« skills » tirés des rapports et du Bilan prévisionnel) ; comparaison avant/après de l'aperçu.
- **Graphes du rapport refaits un par un** (09-10/12, Qwen, `C:\rte-volume`, 41 graphes faisables × 2 essais, banc hors dépôt) : **20 sur 82 avant les corrections, 56 sur 82 après** ; démo et suites de non-régression inchangées. Restent : LOAD au lieu de DEMAND_BY_TECHNOLOGY, courbes au lieu de barres pour les échanges, un emballement (57 appels refusés). **Première section entière** (essai de l'utilisatrice et 2 rejeux, 10/12) : variable avec Qwen (table d'une semaine, `view_hour_big` sans filtre ni division, ou `view_year_area` juste ; graphe vide ou en double laissé, libellés bruts, réponse vide) : décision de l'utilisatrice (10/12) : **on arrête d'ajuster l'assistant à Qwen** ; cette partie de la démo se fera avec Claude si besoin.
- **Rapport d'exemple** (59 graphes Plotly, 11 tableaux) : environ 45 graphes faisables (barres par pays ou filière, profils mois/heure, saisons, heatmaps, séries). Impossibles aujourd'hui : monotones, épisodes par durée, quantiles (fonctions de fenêtre) ; absents des sorties (non reproduits, accord de la cliente) : capacités installées, modulation nucléaire ; besoin d'une jointure entre vues : les 3 graphes d'échanges en défaillance (voir « Tables croisées »).
- **Correspondances (cliente, 07/12)** : `FLOW_LIN` de `xx_yy_link` positif de xx vers yy. H2 : `p2g` = électrolyse, `gas` = imports bateau (d'autres imports seraient d'autres `fe_type`, clusters thermiques), `long_term_storage` = stockage long terme, `echanges` = importations (production) ou exportations (consommation), `consoelec` = consommation des centrales à H2, `load` = usages propres, `UNSP_ENRG` = énergie non distribuée, `SPIL_ENRG` = énergie non évacuée ; zones court terme traitées comme les long terme.
- **Essais du 07/12** (Qwen, jeu d'essai `C:\rte-volume-test`, config de lancement `dev-volume-test`) : production mensuelle par filière et défaillance (profil mensuel, heatmap mois × heure) réussies. Qwen confond puissance et énergie (moyenne de MW au lieu de somme / nombre de scénarios) : consigne complétée le 10/12 (section « Scenarios »). **Le serveur Qwen refuse les images** (« At most 0 image(s) ») : images seulement avec Claude, sauf réglage du serveur. Contexte du serveur Qwen : **100k tokens** (collègue qui l'a installé, 10/12) ; jamais d'erreur de dépassement vue (12 à 15k tokens par appel en usage courant).
- Jeu de volume réaliste généré et vérifié, en place dans `C:\rte-volume` (7,05 milliards de lignes et 1 220 scénarios par simu, 18 Go par simu, environ 1 h par simu ; l'ancien est supprimé). Vues `view_hour_link` (4 liens) et `view_hour_area_h2` (3 zones LT) sur un an avec les mêmes scénarios ; la France importe pendant ses heures de défaillance. Vues `view_year_area`, `view_year_link` et `view_year_area_h2` **calculées depuis les vues horaires** (10/12, `npm run gen:year`) : somme sur l'année (moyenne pour MRG_PRICE et H_LEV) puis exp/std/min/max sur les scénarios. Autres vues (`view_day_area`, `view_hour_area`, `*_thermal`, `view_year_multiple_breakdown`) : copies des petites données factices, sans lien avec le volume.
- Scénario de démo d'origine (réussi avec Qwen et Claude, dans l'exe) :
  > « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Fonctionnalités (versions)
- **0.1.0** : sources (racine de données, un dossier par simu, une table par fichier, tables combinées « All simus » avec une colonne `simu`) ; onglets et graphes Perspective ; agencement en rangées (1 ou 2 blocs, tailles, glisser-déposer) ; assistant par tool calling (Qwen ou Claude), avec colonnes calculées en SQL contrôlé, fenêtres, totaux, mise en forme, agencement.
- **0.2.0** : blocs de texte (Markdown restreint) ; placement au-dessus et en dessous d'un bloc par l'assistant.
- **0.2.1** : hauteur automatique des textes ; « Fit to window height » et « Fit to content » ; axe vertical des heatmaps en texte ; correction d'une fuite indirecte (avertissement de mélange).
- **0.3.0** : sessions `.rtedash` (menu Session, Ctrl+S, description modifiable), partagées avec les dossiers de simulation.
- **0.4.0** (en cours ; ces fonctionnalités testées) : annuler / rétablir (`↶` `↷`, Ctrl+Z, Ctrl+Y) ; aperçu des modifications de l'assistant (bandeau Validate / Reject) ; compteur de tokens (par demande et par conversation) ; panneau de l'assistant redimensionnable, élargi (`⤢`) ou replié (`»`). Non encore testé par l'utilisatrice : fichier joint (📎 ou glisser-déposer), plan à valider, réponses de l'assistant en Markdown (tableaux compris, aussi dans les blocs de texte).

## Reste à faire
- **Visite guidée réordonnée** (11/12, 26 étapes) et rejouée avec Qwen dans le navigateur (parties A à D ; sessions, étapes 9, 25 et 26, non rejouées : Electron seulement) ; rapport fictif `docs/RAPPORT_EXEMPLE.html` (2 graphes) pour l'étape 24, copié dans `Documentation`. À faire par l'utilisatrice dans l'exe.
- **Tri sur une colonne de `group_by`** (exemple : tri par `view_date` resté de l'étape 3, puis `group_by view_date`) : courbe en zigzag. Contourné dans la visite (3ᵉ clic qui retire le tri) ; cause probable : ordre des groupes à égalité non garanti par le SQL du générateur standard. À corriger.
- **Exe à reconstruire** avec les premières lignes d'une grande table (11/12, essayé dans le navigateur seulement) : vérifier dans l'exe, table combinée comprise.
- Zip à livrer après la démo en 0.4.0 (sessions comprises) ; mettre sa date dans la section « Versions » du mode d'emploi.
- `docs/PLAN_TEST.md` : plan de test interne de l'exe du 03/12, non mis à jour (il dit encore que rien n'est sauvegardé). À refaire si l'exe est retesté avant la démo.
- **CSV : deux défauts non corrigés** (voir « Problèmes connus »). Il faut aussi connaître le format exact des CSV du client.
- Chez le client : exe et connexion au LLM vérifiés par la cliente (10/12) ; reste à voir la qualité des appels d'outils de leur modèle sur une vraie demande.

### Évolutions possibles
- Session utilisée comme modèle : correspondance de dossiers à l'ouverture (« Simu 1 → Simu 3 »).
- Sauvegarde automatique de la dernière session.
- Fichier de description des données (règles de nommage) fourni au LLM.
- Tables croisées : ajouter à une table une série d'une autre table, à la même heure et au même scénario (exemple : LOLD de `fr_node` sur chaque ligne de `view_hour_link`, pour les échanges en défaillance du rapport). Vue DuckDB construite par le backend à partir de paramètres validés ; à prévoir : état et sessions, panneau Sources, outil de l'assistant. Estimation : 1,5 à 2 jours.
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
- Exe livré en **dossier zippé** (pas d'installateur), documents dans `Documentation`. Versions `0.x` : correction = `0.x.y`, fonctionnalité = `0.(x+1).0`.
- Données factices en Parquet (`npm run gen:data`) : ordre des colonnes variable, `scenario_id` BIGINT ou VARCHAR selon le fichier, valeurs différentes par simu et par scénario.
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
- `filter_op: "or"` est ignoré par le générateur SQL (il fait un ET) ; `group_rollup_mode: "total"` échoue avec un `group_by`. L'agrégat par défaut d'un `group_by` n'est pas une somme : toujours le préciser.
- Format de nombre : `notation: "compact"` exige `compactDisplay`, et une seule borne de décimales peut donner une paire invalide (le backend complète).
- **Viewer** : il émet sa configuration complétée par ses défauts après `restore()`. `ChartBlock` ignore les événements pendant `restore()`, puis l'envoie en `update_chart` avec `baseline: true`, qui ne compte pas comme une modification de session. Une modification venant du viewer porte sa révision : refusée si le graphe a changé depuis. Événements d'un viewer démonté ignorés.
- **Annuler** : un changement venant du viewer ne change pas `revision` ; revenir à un état ancien donne aux graphes changés une révision plus haute (`withRevisions`), sinon le viewer ne refait pas `restore()`. Une `baseline` met à jour l'historique et la base de l'aperçu (la base est retrouvée par identité).
- Un viewer est recréé quand la liste des simus de sa table combinée change (la vue DuckDB est remplacée sans qu'il le sache).
- Un viewer est aussi recréé quand son bloc est rattaché à la page (rangées réordonnées) : un graphe de `viewer-charts` détaché perd son rendu et resterait vide (`reattach-watch`).
- **Dates** : horodatages sans fuseau envoyés en millisecondes UTC ; dans Electron, la page tourne en UTC (`Emulation.setTimezoneOverride`). En dev dans un navigateur, elles restent en heure locale.
- Supprimer une vue pendant une de ses lectures fait planter le WASM du serveur virtuel ; non reproduit avec le vrai viewer.
- Qwen : raisonnement dans un champ `reasoning`, `max_tokens` = 8 192 (réponse coupée : relance une fois). Claude : renvoyer les blocs de raisonnement tels quels (`providerData`), clé vide refusée (le SDK irait sinon chercher des identifiants dans l'environnement).
- Claude : les blocs de raisonnement sont liés à l'historique tel qu'il était ; raccourcir les résultats d'outils des demandes précédentes le change (erreur 400 « Invalid signature… bound to a different conversation » à la demande suivante). Corrigé par `block_binding: drop_block` (beta `thinking-binding-controls-2026-08-01`) : raisonnements des demandes précédentes écartés.

## Problèmes connus (ouverts)
- Colonnes calculées de l'assistant exécutées sur 100 lignes seulement : une erreur qui dépend d'une valeur plus loin dans le fichier n'est pas vue (le graphe affiche alors l'erreur, l'assistant ne la connaît pas).
- **CSV à virgule décimale** (format Excel français) : `metric_value` lue comme du texte, pour toutes les simus de la table combinée, et alors envoyable au LLM par `distinct_values`.
- **CSV dont le type est déduit d'un échantillon** : entiers au début puis décimales → BIGINT, décimales arrondies sans erreur, colonne traitée comme une dimension.
- Gros CSV : relu en entier à chaque requête (Parquet conseillé).
- Grille à plat : seulement les 100 premiers millions de lignes (plafond du backend, 11/12 : au-delà de quelques milliards, la grille restait vide) ; taille de table affichée plafonnée à 2³²−1 ; défilement lointain lent (`LIMIT/OFFSET`).
- Heatmap : infobulles absentes avec un axe vertical numérique (l'assistant écrit l'axe en texte ; limite notée dans le mode d'emploi pour les heatmaps faites à la main).
- Couleur réglable par colonne, pas par série d'un `split_by` (contourné par une colonne calculée par simu).
- Qwen confond parfois puissance et énergie, et peut deviner une valeur de filtre (graphe vide, désormais signalé par un avertissement) ; moyenne sur les scénarios vérifiée sur deux demandes seulement.
- Graphes d'un rapport avec Qwen : 68 % justes (banc du 10/12). Défauts restants : mesure voisine (LOAD pour DEMAND_BY_TECHNOLOGY), courbes au lieu de barres, réponse vide, emballement jusqu'à la pause des 60 appels (cher avec Claude).
- Reproduction d'une section de rapport avec Qwen **variable d'un essai à l'autre** : capacités bien refusées, mais libellés parfois bruts (`{(fe_type,…)}`), tableaux choisis différemment, titres en « TWh » alors que l'unité est inconnue. **Avec Claude** (10/12, un essai) : section propre du premier coup (voir le journal) ; la limite vient surtout du modèle.
- Qwen se trompe plus souvent que Claude au premier appel, mais se corrige après le refus ; temps par tour croissant avec la longueur de la conversation (pas d'élagage).
- Une colonne calculée faite à la main avec une fonction hors liste blanche est retirée à la réouverture de la session.
- Ctrl+S (ou Ctrl+Z) dans les 300 ms qui suivent une modification dans un viewer enregistre (ou annule) l'état d'avant ; le réglage est perdu avec Ctrl+Z.
- Menu ⋯ rogné pour un bloc très étroit ; un texte vide s'ouvre en modification à chaque affichage.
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
- Configurations de lancement `dev` (données factices), `dev-volume-test` (`C:\rte-volume-test`) et `dev-volume` (`C:\rte-volume`).
- `npm run dev` (navigateur, backend sans rechargement automatique : le relancer après une modification du backend), `npm run dev:electron`, `npm run package`, `npm run gen:data`, `npm run gen:volume -- --out=<racine>`, puis `npm run gen:year -- --out=<racine>`.
- Fournisseur en dev : `.env.local` (`LLM_KIND`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`) ; `.env.claude` pour Claude. Ignorés par git.
- Variables de l'exe : `DASHBOARD_DATA_ROOT`, `DASHBOARD_LLM_PROFILES` (aussi pour `cli.ts`), `DASHBOARD_DUCKDB_MEMORY`, `DASHBOARD_DUCKDB_THREADS`, `DASHBOARD_SCREENSHOT` (capture puis fermeture ; échoue parfois avec `UnknownVizError`, problème de session Windows réglé par un redémarrage), `DASHBOARD_SCREENSHOT_DELAY`. Backend de dev : `DASHBOARD_PORT=<port> node src/backend/cli.ts <racine> --static` pour un second backend.
- Scripts : `scripts/probe-llm.mjs` (sonde d'un serveur LLM), `scripts/check-exe-assistant.mjs` (pilote l'exe par `/api`, avec `--demo` et `--prompts`), `scripts/measure-volume.mjs` (test de volume), `scripts/render-diagram.mjs` (schéma d'architecture en PNG).
- Les tests Node des fonctionnalités sont des scripts **hors dépôt** (non conservés) : leur contenu est décrit dans le journal. Pas de tests automatisés dans le dépôt.
- Le client Perspective sous Node n'envoie pas d'en-tête `Origin` : les tests ajoutent `""` à `extraOrigins`.
- Session d'exemple : `data/fake/Démo sessions.rtedash` (hors dépôt).
- Git : sur ce poste, `-c http.sslBackend=schannel` pour joindre GitHub.
