# Journal du POC

> Historique détaillé du POC, du 27/11 au 07/12 (ancien `POC_PLAN.md`, tel qu'il était à cette date) : décisions, essais, mesures, vérifications. **Il n'est plus tenu à jour comme plan** : l'état, les décisions en vigueur et ce qui reste à faire sont dans `docs/POC_PLAN.md`. Les nouvelles fonctionnalités ajoutent ici leur détail, en fin de document. Certaines décisions décrites ici ont été remplacées depuis.

**Échéance : première version utilisable par le client le vendredi 4 décembre 2026**, sous forme d'exécutable Electron pour Windows, sur données factices. Livrée (0.2.1).

**Prochaine échéance : démo client le vendredi 11 décembre 2026.** Le client a demandé de nouvelles fonctionnalités : certaines sont prioritaires pour cette démo (dont les sessions enregistrées, faites le 04/12 et le 07/12), les autres viendront si le temps le permet. Organisation de la semaine à décider (session de planification du 07/12).

Scénario de démo cible :
> « Charge-moi le dossier Simu 1 (une dizaine de vues) et le dossier Simu 2 (une dizaine de vues), et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Découpage indicatif (5 jours)
Les risques techniques passent en premier : module natif DuckDB dans Electron, empaquetage, tool calling avec le serveur Qwen.

### J1. Squelette et Electron (fait le 27/11 ; test sur une machine sans Node fait le 03/12)
- Frontend Vite, React et TypeScript ; backend Node en TypeScript : DuckDB natif, serveur virtuel hybride (`reference/spike/`), WebSocket sur 127.0.0.1 (ou `MessagePort` dans Electron).
- Le même backend se lance seul (`npm run dev` : interface dans le navigateur) ou dans Electron (`npm run dev:electron`).
- **Test d'empaquetage dès J1** : un `.exe` qui démarre sur une machine sans Node, charge DuckDB et affiche un viewer sur un fichier factice.
- Script de données factices (adapter `reference/spike/gen.py`) : dossiers `Simu 1` et `Simu 2`, une dizaine de fichiers « vues » chacun, avec l'ordre de colonnes qui varie, des métriques dont `LOAD`, et des valeurs différentes entre les deux simus.

### J2. Sources, onglets et blocs (fait le 30/11)
- Ouvrir un dossier : une table (vue DuckDB) par fichier ; vue combinée par type de vue avec une colonne `simu` (`UNION ALL BY NAME`) ; liste des sources.
- Onglets React, chaque onglet étant une liste de blocs graphe, d'après l'état JSON versionné et les actions typées. Plusieurs graphes par onglet.
- **Test de volume (fin de J2)**, dans l'exe empaqueté (fait le 30/11, résultats ci-dessous). Le volume n'a été mesuré que sur le spike (étape 3), pas sur le code du POC (handler porté, DuckDB dans Electron, vues combinées).
  - Générer un gros Parquet avec `npm run gen:data -- --big-rows=N` (quelques centaines de millions de lignes, selon le disque disponible) et l'ajouter aux deux simus.
  - Mesurer le temps d'ouverture du dossier, l'affichage à plat et le défilement, un graphe groupé (`group_by`) sur la vue combinée Simu 1 + Simu 2, et plusieurs graphes dans un onglet.
  - Relever la mémoire du processus (`memory_limit` de DuckDB) et la taille du dossier temporaire.
  - Consigner les résultats dans « Fait / décisions » (J2) et les comparer à `docs/archives/etape3_resultats.md`.

### J3-J4. Assistant (fait du 30/11 au 03/12, avec Qwen et Claude)
- Panneau de discussion ; boucle de tool calling dans le backend ; écran de réglage du fournisseur (URL, modèle, clé ; jamais dans le code).
- Fournisseur principal : serveur interne Qwen. Fournisseur secondaire : Claude API.
- Outils : `list_sources`, `open_folder`, `get_schema`, `distinct_values` (colonnes de dimension seulement), `create_tab`, `add_chart`, `update_chart`, `remove_tab`, `remove_block`. L'assistant peut aussi répondre par une **question de clarification**, sans action.
- Valider chaque configuration avant de l'appliquer (`validate("viewer", …)` de Perspective, schéma de la table) et renvoyer les erreurs au LLM. Afficher les actions effectuées dans la discussion.

### J5. Démo et livraison (fait les 03 et 04/12)
- Le scénario de démo fonctionne de bout en bout ; corrections ; exécutable final ; court mode d'emploi pour le client (configuration du fournisseur LLM).
- Livré en plus : visite guidée, comparatif des LLM et document d'architecture, dans le dossier `Documentation` du zip.

## Reste à faire (état au 07/12)
- **Version 0.3.0 (sessions enregistrées)** : testée par l'utilisatrice dans Electron le 07/12, retours corrigés, fusionnée dans `main`. Zip non reconstruit (à faire avant de la livrer). Document client `docs/archives/PLAN_TEST.md` : plan de test de l'exe du 03/12, non mis à jour (historique).
- **Branches** (07/12) : on travaille sur `poc` ; `main` reçoit une fonctionnalité par avance rapide une fois testée et approuvée par l'utilisatrice ; `apprentissage` garde l'ancien `main` (apprentissage à la main).
- **Lecture des fichiers CSV** : testée le 04/12 (voir « Test des fichiers CSV » en fin de document). Les CSV au format de `public/data` fonctionnent comme le Parquet. **Deux défauts à corriger** : CSV à virgule décimale (format Excel français), et type de `metric_value` déduit d'un échantillon (décimales arrondies sans erreur). Dans les deux cas, les valeurs de `metric_value` deviennent envoyables au LLM. Il faut aussi connaître le format exact des CSV du client.
- Chez le client : vérifier son serveur Qwen 3.8 (appels d'outils, certificat), et la réaction de sa politique informatique à l'exe non signé (voir « Questions ouvertes »).
- Évolutions possibles : voir « Si le temps le permet ».

### Si le temps le permet (sinon après le 4 décembre)
- ~~Blocs de texte~~ : faits le 04/12 (voir « Blocs de texte » en fin de document).
- ~~Sauvegarde et rechargement de l'état JSON~~ : faits le 04/12, avec le partage entre collègues (voir « Sessions enregistrées » en fin de document). Prioritaire pour la démo du vendredi 11/12.
- Fichier de description des données (règles de nommage) fourni au LLM.
- Graphes liés (`perspective-workspace` : un clic ou une sélection dans un graphe filtre les autres).
- Cartes (plugins Map Scatter, Map Line, Map Density) : points placés par longitude et latitude ; l'assistant pourrait écrire un `CASE` des centres des pays à partir des noms de lieux. Le fond de carte est chargé depuis Internet (`osm` ou `versatiles-satellite`) : à valider avec le client. Pas de carte choroplèthe (remplissage des pays) dans Perspective.

## Questions ouvertes
- ~~Protocole du serveur Qwen interne~~ : résolu le 30/11, compatible OpenAI avec `tools` (voir J3).
- Quel LLM le client utilisera-t-il ? Notre serveur interne n'est probablement pas accessible depuis chez lui. **04/12** : le client dispose a priori de son propre serveur interne avec **Qwen 3.8** (fournisseur « compatible OpenAI » de l'application). À vérifier chez lui : appels d'outils (`tools`) acceptés, et certificat de son autorité interne dans le magasin Windows. Qwen 3.8 n'a pas été testé (nos essais : Qwen 3.6).
- L'exécutable n'est pas signé : alerte SmartScreen probable, et la politique informatique du client peut le bloquer.
- Fichiers des « vues » : CSV, Parquet ou les deux ? Si CSV : séparateur de colonnes, séparateur décimal, format des dates, et `metric_value` toujours écrit avec des décimales ou non (voir « Test des fichiers CSV », 04/12).

## Fait / décisions
- Pas de règle métier codée en dur pour interpréter les noms de variables ; l'assistant demande des précisions si besoin (27/11).

### J1 (27/11)
**Fait**
- Arborescence : `src/renderer` (React), `src/backend` (DuckDB, handler hybride, serveur), `src/electron/main.ts`, `src/shared` ; `tsconfig.backend.json` émet dans `dist-electron/`. En dev, le backend tourne directement en TypeScript (`node src/backend/cli.ts`, suppression native des types de Node 24).
- Backend : une vue DuckDB par fichier au démarrage (J1 : `data/fake/Simu 1`), handler hybride porté du spike, `VirtualServer` de Perspective derrière un WebSocket `/ws`.
- Transport : HTTP + WebSocket sur **127.0.0.1**, même origine que l'interface (Vite relaie `/ws` en dev ; Electron charge `http://127.0.0.1:<port aléatoire>`). Refus des `Origin` et `Host` étrangers (vérifié : page tierce, DNS rebinding, traversée de chemin).
- Sécurité DuckDB vérifiée : `allowed_directories` = dossier de données, `enable_external_access=false`, extensions non téléchargées, `lock_configuration=true`. Lecture refusée hors du dossier (chemin absolu, relatif, `..`, sous-requête dans une expression).
- Données factices : `npm run gen:data` (Node + DuckDB, sans Python) produit `data/fake/Simu 1|Simu 2`, 10 fichiers **Parquet** chacun, dérivés des CSV de `public/data/` ; ordre des colonnes différent par fichier et par simu ; `metric_value` multiplié par 1,05 à 1,25 selon le lieu dans Simu 2 ; `scenario_id` BIGINT ou VARCHAR selon le fichier. Option `-- --big-rows=N` pour un gros fichier (pas encore lancée : elle servira au test de volume de fin de J2).
- Electron 45.5.0 (Node 24.22.3, Chrome 156) : **`@duckdb/node-api` se charge sans recompilation** (N-API). `sandbox`, `contextIsolation`, pas de preload, navigation externe bloquée.
- Empaquetage : electron-builder 26.18.1, `npm run package` → `release/Dashboard RTE-0.0.0-win.zip` (185 Mo ; 444 Mo décompressé, dont 62 Mo de DuckDB). L'exe décompressé du zip démarre avec un `PATH` sans Node et affiche le viewer sur `resources/sample-data`.
- Aide de test : `DASHBOARD_SCREENSHOT=<fichier.png>` fait capturer la fenêtre puis quitter l'application.

**Décisions**
- Exécutable livré en **dossier zippé** (pas d'installateur ni d'exe portable).
- Données factices en **Parquet seulement** pour l'instant.
- Flat views du handler en `TEMPORARY VIEW` (et non `VIEW`) : sinon chaque vue de viewer apparaît dans la liste des tables.
- `MessagePort` écarté pour J1 : le même transport WebSocket sert au navigateur et à Electron.

**Problèmes connus**
- Défaut du spike corrigé : avec le générateur « vue », `viewColumnSize` retirait une colonne de trop (la dernière n'était pas affichée).
- **`allowed_directories` ne peut plus changer une fois l'accès externe coupé** (résolu en J2 : nouvelle instance DuckDB à chaque changement de racine) : pour J2 (ouverture de dossiers choisis par l'utilisateur), il faudra soit recréer l'instance DuckDB avec la nouvelle liste (les vues sont peu coûteuses à recréer, mais les viewers ouverts devront se reconnecter), soit choisir les dossiers avant d'ouvrir la base.
- `electron-builder` : un premier lancement a planté (segfault de Node) juste après le téléchargement d'Electron, puis a fonctionné ; renommage `EPERM` de `win-unpacked.tmp` (antivirus probable), contourné automatiquement par copie.
- Exe non signé, sans icône ni métadonnées (`signAndEditExecutable: false`).
- ~~Les dates s'affichent décalées d'une heure (`01:00`) : affichage en heure locale de Perspective d'horodatages sans fuseau.~~ Corrigé le 03/12 (voir J3).
- 14 vulnérabilités « modérées » signalées par `npm audit` dans l'outillage ESLint (développement uniquement), non corrigées.
- ~~Tester le zip sur une machine sans Node, réseau coupé~~ : fait le 03/12 sur un PC personnel (voir J3, « Test manuel de l'exe »).

### J2 (30/11)
**Fait**
- `npm run gen:volume -- --out=<racine>` : données du test de volume, hors dépôt (par simu : 10 petits fichiers, un Parquet de 20 Go, trois de 0,5 / 1 / 1,5 Go ; ~3,5 octets/ligne, ~6 milliards de lignes pour 20 Go). Écriture plafonnée à ~1,5 M lignes/s quel que soit le réglage (compression, taille des groupes de lignes, ordre) : ~2 h 30 pour l'ensemble.
- Canal de contrôle `/api` (JSON sur WebSocket, mêmes contrôles `Origin`/`Host` que `/ws`, routage des deux WebSockets sur l'`upgrade`).
- **Racine de données** : `allowed_directories` = racine (chemin réel) ; on ouvre un sous-dossier **par son nom** (refus de `..`, séparateurs, chemins absolus, liens sortant de la racine, dossiers sans fichier de données). Aucun dossier ouvert au démarrage. Racine : `data/fake` en dev, `resources/sample-data` (Simu 1 et Simu 2) une fois empaqueté.
- Vues DuckDB nommées `memory.<simu>__<fichier>` et vues combinées `memory.all__<fichier>` (`UNION ALL BY NAME`, colonne `simu`), recréées à chaque ouverture ou fermeture. Les opérations sur les sources sont sérialisées, sur une connexion DuckDB dédiée.
- **État et actions** (`src/shared/state.ts`, `src/shared/actions.ts`) : `AppState {version: 1, tabs, activeTabId}` ; un onglet est une pile de **rangées** `{id, height (px), blocks (1 ou 2), width (% ou null = pleine largeur, bloc seul), split (% du premier bloc, deux blocs)}` ; blocs graphe `{id, kind: "chart", table, config, revision}` (`config` = `viewer.save()` sans `table`). Actions `create_tab`, `rename_tab`, `remove_tab`, `select_tab`, `add_chart`, `add_chart {beside?}`, `update_chart {origin: "ui"|"assistant", table?}`, `remove_block`, `resize_row {height?, width?, split?}`, `move_block {beside + side | before (rangée ou null = fin) | rien = rangée propre sous la sienne}`. `parseAction` valide une action non fiable (réseau ou LLM), `applyAction` est pure et renvoie une erreur lisible (onglet ou bloc inexistant, table absente des sources ouvertes). Identifiants courts (8 caractères) renvoyés à l'appelant.
- L'état est détenu par le backend (`src/backend/appState.ts`, en mémoire, pas de persistance) : méthodes `/api` `getState` et `dispatch`, événement `state` diffusé à chaque changement. Côté interface : `useAppState()` et `dispatch()` (`src/renderer/api.ts`).
- `revision` n'augmente que pour un changement qui ne vient pas du viewer (assistant, changement de table) : l'interface ne refait `restore()` que dans ce cas.
- **Interface** : panneau Sources à gauche (Open/Close par dossier, tables par dossier et « All simus » ; un clic sur une table ajoute un graphe à l'onglet courant), barre d'onglets (+, double-clic pour renommer, ×), rangées de graphes (`TabView.tsx`, `ChartBlock.tsx`) : poignées pour la hauteur (bord bas), la largeur d'un bloc seul (bord droit) et le ratio de deux blocs (séparateur), menu ⋯ pour des valeurs précises (pleine largeur, %, px) et le placement ; déplacement par glisser-déposer (poignée ⠿ ; zones entre les rangées, moitiés gauche/droite des blocs). Les tailles sont appliquées localement pendant le glisser puis envoyées une fois (`resize_row`). Un changement fait dans le viewer remonte en `update_chart` (origine `ui`, `perspective-config-update` + anti-rebond 300 ms). Le bloc est recréé (clé React) quand sa révision change ou quand sa table apparaît ou disparaît, car `restore()` ne met à jour que les clés fournies.
- En dev, le backend ne redémarre plus sur une modification de l'interface (`--watch-path=src/backend --watch-path=src/shared`) : un redémarrage vide l'état. **Remplacé le 02/12** : `node --watch` réagissait quand même à des fichiers hors de ces dossiers ; le rechargement automatique du backend est retiré (voir J3, étape 7).
- **Changement de racine de données** (Electron) : bouton « Change... » du panneau Sources → méthode `/api` `chooseDataRoot` → dialogue natif de choix de dossier (`dialog.showOpenDialog`, fourni par `main.ts` via `pickFolder`). **Le chemin ne vient jamais de l'interface ni du LLM.** Le backend ouvre une nouvelle instance DuckDB restreinte à la nouvelle racine (l'ancienne reste si l'ouverture échoue), coupe les clients Perspective `/ws` de l'ancienne, interrompt ses requêtes et la ferme une seconde plus tard. Aucun dossier n'est ouvert sur la nouvelle racine ; les graphes restent dans l'état et affichent « Unknown table » jusqu'à l'ouverture d'un dossier qui fournit leur table. `Sources.epoch` change à chaque racine : l'interface recrée alors son client Perspective et ses viewers. En dev (navigateur), pas de bouton : racine passée à `cli.ts`. La racine choisie n'est pas mémorisée d'un lancement à l'autre.
- Exe (`npm run package`) : démarre sur `resources/sample-data` (Simu 1 et Simu 2 embarqués), bouton « Change... » présent (capture).
- **Onglet par défaut** (retour de test ; **remplacé le 03/12** : plus d'onglet au démarrage) : l'application démarre avec un onglet vide « Tab 1 » ; s'il n'y a plus d'onglet, un clic sur une table en crée un (« Tab k ») et y ajoute le graphe. Les tables sont donc toujours cliquables.
- **Testé à la main dans l'exe (30/11)** : changement de racine vers `C:\rte-volume` instantané, dossiers fermés après le changement, anciens graphes en « Unknown table », annulation sans effet ; `view_hour_big` (6,75 milliards de lignes) en vue tableau : moins d'une minute au premier affichage, puis un temps d'attente à chaque modification du graphe (attendu, à mesurer à l'étape 5).

**Vérifié (test Node, changement de racine, 14 vérifications)** : dialogue annulé sans effet ; passage de `data/fake` à `C:\rte-volume` en 25 ms ; ancien client Perspective déconnecté ; graphes conservés dans l'état ; ouverture de Simu 1 (volume) en 255 ms ; requête du nouveau client sur `view_hour_mid_1` (154 M lignes) ; `../Simu 1` toujours refusé. Le dialogue natif lui-même n'a pas été testé automatiquement.

**Vérifié (navigateur)** : deux graphes dans un onglet ; graphe en lignes LOAD (somme) par simu sur la vue combinée, conservé après un aller-retour d'onglet et après rechargement de la page ; mise à jour « assistant » envoyée par une autre connexion `/api` appliquée au viewer ; fermeture de Simu 1 : erreur « Unknown table » dans le bloc concerné, sans casser le reste, et rétablissement à la réouverture. Agencement (test Node : 45 vérifications, dont 21 sur les rangées) : hauteur, largeur et ratio à la souris, menu (350 px, pleine largeur), trois déplacements par glisser-déposer, agencement conservé au rechargement. Le glisser-déposer n'a pu être testé qu'avec des événements `DragEvent` simulés : l'outil d'automatisation fait le glisser en un seul saut, avant l'apparition des zones de dépôt.

**Test de volume (30/11, exe empaqueté)**
- Script : `node scripts/measure-volume.mjs <exe> <libellé> [memoryLimit] [threads]`. Il lance l'exe sur `C:\rte-volume` (`DASHBOARD_DATA_ROOT`), puis pilote son backend comme l'interface : canal `/api` et clients Perspective, avec l'origine du backend. Il échantillonne toutes les 0,5 s la mémoire du processus principal (où tourne DuckDB) et le dossier `%TEMP%\dashboard-rte-duckdb`. Variables de test de l'exe : `DASHBOARD_DATA_ROOT`, `DASHBOARD_DUCKDB_MEMORY`, `DASHBOARD_DUCKDB_THREADS`.
- Données : par simu, `view_hour_big` (18 Go, 6,75 milliards de lignes), trois fichiers moyens (0,5 / 1 / 1,6 Go) et les 10 petits fichiers. La vue combinée `all__view_hour_big` compte 13,5 milliards de lignes.
- Machine : i9-13980HX (24 cœurs, 32 threads), 31,6 Go de RAM, SSD. Passe **A** : réglages DuckDB par défaut (32 threads, `memory_limit` à 80 % de la RAM). Passe **B** : 8 threads et `memory_limit` à 4 Go, pour approcher le portable de 16 Go du client. Les 36 Go de gros fichiers dépassent la RAM : les lectures se font en partie depuis le disque ; le cache de fichiers de Windows a pu aider la passe B.

| Mesure (temps jusqu'au premier écran de données) | A | B |
|---|---|---|
| Ouverture de Simu 1, puis de Simu 2 (14 vues, vues combinées) | 0,4 / 0,5 s | 0,4 / 0,5 s |
| Affichage à plat de `all__view_hour_big` | 3,4 s | 3,9 s |
| Défilement à 25 % / 50 % / fin | 8,9 / 16,8 / 33 s | 9,1 / 16,6 / 34 s |
| Série LOAD `de_node` (`group_by view_date`, somme) sur un gros fichier | 0,6 s | 0,6 s |
| Même série par simu (`split_by simu`) sur la vue combinée | 1,6 s | 1,9 s |
| `group_by simu, metric_id` (somme) sur les 13,5 milliards de lignes | 25,5 s | 40 s |
| 4 graphes lancés ensemble (à plat moyen, série, groupé moyen, groupé gros) | 14,9 s pour les 4 | 19,4 s pour les 4 |
| Pic de mémoire du processus principal (privée) | 1,85 Gio | 1,08 Gio |
| Dossier temporaire de DuckDB | vide | vide |

- **Comparaison avec l'étape 3** (spike, 2 milliards de lignes, 2 cœurs, 4,7 Gio) :
  - le regroupement sur tout le fichier prenait 35 à 42 s ; ici, sur 6,75 fois plus de lignes, il prend 25 s sur 32 threads et 40 s sur 8 ;
  - la mémoire reste faible et ne dépend pas de la taille des données (spike : 370 à 480 Mio ; ici, 1,1 à 1,9 Gio en tout, client Perspective et graphes compris) ;
  - la série filtrée reste rapide (spike : 1 s) grâce au tri des données par série.
- Le temps d'affichage ressenti par l'utilisatrice (moins d'une minute pour `view_hour_big` en tableau, test manuel) est cohérent avec ces mesures, et ne tient pas compte du rendu du viewer.

**Problèmes trouvés par le test de volume**
- **Corrigé : requêtes en série.** Tout le backend passait par **une seule connexion DuckDB**, et une connexion exécute ses requêtes une par une. Une requête lourde bloquait donc tous les graphes, y compris ceux des autres onglets : une série qui prend 0,5 s seule a pris 32 s (A) et 69 s (B) pendant un gros `group_by`, et les 4 graphes lancés ensemble se terminaient au même instant. Un test a montré que le serveur virtuel de Perspective, lui, envoie bien les requêtes en parallèle : le blocage venait de la connexion.
  - **Solution : une connexion DuckDB par vue Perspective** (`hybridHandler.ts`). Une connexion est ouverte à la création de la vue et garde sa table ou vue temporaire. Les appels sur une table (liste, schéma, taille) utilisent une connexion de courte durée. Le serveur virtuel appelle aussi `tableSchema` et les autres méthodes de table avec l'identifiant d'une vue : ces appels passent alors par la connexion de cette vue. À la suppression d'une vue, sa requête en cours est interrompue (`interrupt`), puis sa connexion est fermée une fois inactive. Fermer une connexion qui a encore une requête en file provoquait des erreurs `bad_weak_ptr` : les appels en cours sont donc suivis vue par vue. Au changement de racine, les requêtes de toutes les vues sont interrompues, puis leurs connexions fermées.
  - Vérifié (test Node sur `C:\rte-volume`) :
    - une série lancée pendant le gros `group_by` répond en 1,8 s ;
    - une petite table à plat s'affiche en 0,3 s pendant ce même calcul ;
    - le `group_by` seul n'est pas plus lent qu'avec l'ancien code (58 à 70 s contre 66 à 76 s, mesurés le même jour) ;
    - sur une connexion de vue, les réglages de sécurité sont bien appliqués (`enable_external_access=false`, `lock_configuration=true`, ordre des nuls), et la lecture de `C:/Windows/win.ini` est refusée.
  - Vérifié dans l'exe (`scripts/measure-volume.mjs`, passes A2 et B2, le même jour) : la machine était ce jour-là environ deux fois plus lente que lors des passes A et B (série seule : 1,2 s au lieu de 0,6 s ; `group_by` complet : 48 s en A2, 77 s en B2), donc seuls les écarts relatifs comptent.

    | Mesure | A2 | B2 |
    |---|---|---|
    | 4 graphes lancés ensemble (à plat moyen / série / groupé moyen / groupé gros) | 0,2 / 3,6 / 0,5 / 20,6 s | 0,2 / 4,3 / 0,6 / 29 s |
    | Série rapide lancée pendant le gros `group_by` | 5,6 s | 1,6 s |
    | Pic de mémoire (privée) | 1,70 Gio | 1,21 Gio |
    | Dossier temporaire | vide | vide |

    Avant ce correctif, les 4 graphes se terminaient tous ensemble, et la série rapide attendait la fin du gros calcul.
- **Supprimer une vue pendant qu'une de ses lectures est en cours fait planter le backend** (`attempted to take ownership of Rust value while it was borrowed`, dans le WASM du serveur virtuel). C'est un défaut de Perspective, qui existait déjà avant la connexion par vue : l'ancien code plante de la même façon. Supprimer une *autre* vue pendant la lecture ne pose aucun problème, même depuis un autre client. Reproduit avec un client Node qui appelle `view.delete()` pendant un `to_columns` ; je n'ai pas vérifié si le vrai viewer peut le déclencher (fermer un graphe pendant un défilement lent, par exemple). **À tester dans l'exe avant la démo** ; parade possible : sérialiser les requêtes de chaque client WebSocket et donner un client Perspective à chaque viewer. **Testé à la main dans l'exe (30/11)** : impossible de faire planter l'application, même en fermant un graphe sur `view_hour_big` juste après avoir demandé une modification. Le viewer semble attendre ses lectures avant de supprimer sa vue. Pas de parade mise en place.
- **Grille à plat au-delà de 2³² lignes : confirmé dans l'exe (30/11).** Les tables `view_hour_big` (6,75 milliards de lignes) restent vides en vue tableau. Le viewer compte les lignes (`COUNT(*)`) mais ne demande jamais de données, avec l'ancien code comme avec le nouveau. Elles s'affichent bien en graphe, et en tableau dès qu'un filtre réduit le nombre de lignes. `view_hour_mid_1` (154 millions de lignes) s'affiche normalement. Plafonner le compte à 2 milliards n'a rien changé (essai retiré). Contournement : filtrer avant d'afficher à plat, ce qui est l'usage attendu. À creuser si le client a besoin de parcourir un fichier entier à plat.
- **Corrigé : filtres sur une date** (signalé le 30/11 : `Conversion Error: Unimplemented type for cast (BIGINT -> TIMESTAMP)`). Le viewer envoie la valeur d'un filtre de date en millisecondes (`["view_date", "==", 1767394800000]`), et le générateur SQL de Perspective l'écrit telle quelle : DuckDB refuse alors de comparer un horodatage à un entier. Le handler convertit désormais ces valeurs en texte (`2026-01-02 23:00:00.000`, ou `2026-01-02` pour une colonne de type date), en UTC comme les horodatages envoyés au viewer : le filtre correspond donc à ce qu'affiche la grille. Les valeurs déjà en texte passent sans changement. Conversion appliquée dans `tableMakeView` et `tableDescribe`. Vérifié (test Node) : `==`, `>=`, `<` et `in`, à plat et groupé, avec les bonnes lignes renvoyées (`==` ne renvoie que la date demandée) ; dans le navigateur, un graphe avec ce filtre s'affiche sans erreur. Validé à la main dans l'exe reconstruit (30/11). Le décalage d'une heure à l'affichage (problème connu de J1) reste à traiter : la date choisie dans le filtre est celle affichée, donc décalée de la même façon.
- **Taille de table plafonnée à 2³²−1** : `table.size()` renvoie 4 294 967 295 pour 13,5 milliards de lignes (compteur sur 32 bits côté Perspective), et `view.num_rows()` d'une vue à plat renvoie -1. La grille ne peut donc pas atteindre les lignes au-delà de la 4,29 milliardième. Affichage seulement : filtres et regroupements portent sur toutes les lignes.
- **Défilement lointain lent** : chaque page est lue par `LIMIT/OFFSET`, et le coût croît avec la position (33 s en fin de vue). Sans gravité si on filtre avant d'afficher à plat, ce qui est l'usage attendu.
- Corrigé avec la connexion par vue : une requête abandonnée (viewer modifié ou fermé) n'était pas interrompue. Elle est désormais interrompue à la suppression de sa vue.
- Développement : `DASHBOARD_PORT=<port> node src/backend/cli.ts <racine> --static` lance un second backend à côté de `npm run dev`, sans le toucher.

**Vérifié**
- `UNION ALL BY NAME` promeut BIGINT + VARCHAR en VARCHAR ; une vue combinée remplacée reste utilisable par un viewer déjà ouvert (les vues DuckDB sont résolues à l'exécution).

**Problèmes connus**
- **L'agrégat par défaut du serveur virtuel DuckDB n'est pas une somme** : sans `aggregates` explicite, un `group_by` renvoie une valeur quelconque du groupe (lignes de total comprises). L'assistant (J3) devra toujours préciser l'agrégat.
- Le client Perspective sous Node n'envoie pas d'en-tête `Origin` : il est refusé par le backend (voulu) ; les tests Node ajoutent `""` à `extraOrigins`.
- Corrigé : si le backend redémarrait pendant que la page était ouverte, le client Perspective (`/ws`) ne se reconnectait pas, et tout graphe ajouté ensuite affichait « Unknown table ». Désormais, chaque reconnexion du canal `/api` crée un nouveau client Perspective (`getClient(session)`) et recrée les viewers. Cela servira aussi au changement de racine de données (étape 4). En dev, un redémarrage du backend vide toujours l'état.
- Corrigé : un `<perspective-viewer>` démonté avant la fin de l'initialisation WASM (double montage de StrictMode) n'a pas de méthode `delete()` ; l'exception dans le nettoyage faisait tomber toute l'interface (page blanche).

### J3 (30/11)
**Décisions (cadrage du 30/11)**
- Réglages du fournisseur LLM (URL, modèle, clé) **en mémoire seulement**, dans le backend : à ressaisir à chaque lancement.
- « Un onglet par pays » : l'assistant **déduit et agit** (sans règle codée en dur), puis dit dans sa réponse quelle correspondance il a retenue ; il ne pose une question que s'il est vraiment bloqué.
- Forme des graphes (une courbe par simu sur la vue combinée, ou deux graphes côte à côte) : selon la formulation de l'utilisateur.
- Les outils de graphe prennent une **spécification structurée** (`plugin`, `group_by`, `split_by`, `columns`, `filter`, `aggregates`, `sort`) et non la configuration brute du viewer ; **pas d'`expressions`** venant du LLM (ce serait du SQL libre exécuté par le handler).
- `perspective.validate("viewer", …)` fonctionne dans le backend Node (`@perspective-dev/client`), mais ne contrôle que la forme : il accepte un plugin ou un agrégat inexistant (`"Nope"`, `"summ"`). Contrôles à ajouter nous-mêmes : plugins, agrégats, colonnes du schéma, opérateurs de filtre.

**Test du serveur Qwen (`scripts/probe-llm.mjs`, 30/11)**
- Lancement : `node --env-file=.env.local scripts/probe-llm.mjs` (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` dans `.env.local`, ignoré par git). Faux outils seulement, aucune donnée lue.
- **Compatible OpenAI** : `GET /models` (modèles `qwen` et `qwen-embedding`), `POST /chat/completions` avec `tools` ; identifiants d'appel `chatcmpl-tool-…` (serveur de type vLLM).
- HTTPS : **conclusion corrigée le 02/12**. Le serveur a besoin de l'autorité de certification de l'entreprise, présente dans le magasin de certificats Windows. Le test du 30/11 semblait passer sans `--use-system-ca`, mais le terminal de test avait `NODE_USE_SYSTEM_CA=1` dans son environnement. Sans cette variable, Node échoue (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) ; avec `--use-system-ca`, il aboutit.
- **Appels d'outils en parallèle** : plusieurs `tool_calls` dans une même réponse (3 onglets d'un coup, puis 5 graphes d'un coup) ; arguments toujours en JSON valide.
- Boucle complète (`role: "tool"`) : 12 appels d'outils en 5 tours, **8 s au total** (1 à 3 s par tour). Une erreur renvoyée par un outil est bien lue : le modèle a refait l'appel en échec.
- `tool_choice: "required"` accepté.
- Le raisonnement arrive dans un champ séparé **`reasoning`** (pas de `<think>` dans `content`) ; `content` commence par des sauts de ligne (à nettoyer). `chat_template_kwargs.enable_thinking: false` est ignoré (raisonnement toujours présent, sans gêne : ~1 s par tour).
- **À travailler dans le prompt système** : avec la consigne « un onglet par pays trouvé dans `metric_location` », le modèle a créé un onglet par valeur brute (`fr_node`, `it`, `v_me_h2_long_fr_node`…), sans regrouper par pays ni titrer les onglets avec le pays. Il faudra lui demander de raisonner sur les noms et d'annoncer la correspondance retenue (sans règle codée en dur), voire lui fournir le fichier de description des données.

**Fait : couche fournisseurs LLM (étape 2)**
- Interface commune `LlmProvider` (`src/backend/llm/types.ts`) : `chat({system, messages, tools, signal})` → `{text, toolCalls, finishReason, usage}`, et `check()` (liste des modèles). Messages neutres (`user`, `assistant` avec `toolCalls`, `tool`) convertis par chaque fournisseur ; arguments d'outil analysés (`input`, `undefined` si JSON invalide) et conservés bruts (`raw`) pour renvoyer la conversation telle quelle.
- Fournisseur compatible OpenAI (`openai.ts`, `fetch`, sans dépendance) : URL normalisée (`…/v1`, `/chat/completions` retiré), `temperature: 0`, champ `reasoning` ignoré, texte nettoyé, délai de 180 s (15 s pour `check`), annulation par `AbortSignal`. Erreurs lisibles, sans la clé : serveur injoignable, clé refusée (401/403), 404 ou réponse non JSON (« vérifier l'URL »), délai dépassé, annulation.
- Réglages **en mémoire** (`settings.ts`, `ProviderStore`) : URL http(s) sans identifiants, modèle, clé. Méthodes `/api` `getProvider` (renvoie `hasKey`, jamais la clé), `setProvider`, `testProvider`. Clé omise : conservée si l'URL ne change pas, **effacée si l'URL change** (une clé n'est jamais envoyée à un autre serveur que celui pour lequel elle a été saisie).
- Electron : requêtes LLM par **`net.fetch`** (pile réseau de Chromium : proxy système et magasin de certificats Windows), le `fetch` de Node n'utilisant ni l'un ni l'autre. Aucun fournisseur au démarrage de l'exe.
- Développement : `npm run dev` lit `.env.local` s'il existe (`--env-file-if-exists`, variables `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`), pour qu'un redémarrage du backend garde le fournisseur.

**Vérifié (30/11)** : test Node par le canal `/api` contre le serveur Qwen, 22 vérifications (refus des réglages invalides, clé jamais renvoyée ni présente dans les erreurs, clé gardée ou effacée selon l'URL, modèle inconnu signalé, hôte injoignable, mauvaise clé, mauvais chemin, deux appels d'outils puis réponse finale, annulation) ; même fournisseur par `net.fetch` dans Electron : liste des modèles, appel d'outil, clé refusée, annulation.

**Fait : outils de lecture de l'assistant (étape 3)**
- `src/backend/assistant/tools.ts` : outils `list_sources`, `open_folder`, `get_schema`, `distinct_values`, `get_dashboard`, avec leur schéma JSON pour le LLM, et `runTool` qui transforme **toute** erreur (entrée invalide, table inconnue, délai dépassé) en résultat d'erreur lisible renvoyé au LLM, sans interrompre la conversation.
- Les outils passent par `ApiServer.toolHost` : même registre de sources et même état que l'interface ; `open_folder` prévient l'interface comme le bouton Open, et n'accepte qu'un nom de `available_folders`.
- `get_schema` marque chaque colonne `measure` (virgule flottante ou décimal, ex. `metric_value`) ou `dimension`. `distinct_values` **refuse les colonnes de mesure** (en colonne listée comme en condition), accepte jusqu'à 5 conditions d'égalité (`where`, par exemple `metric_id = LOAD`), trie, plafonne à 200 valeurs (100 par défaut, indicateur `truncated`), coupe les valeurs de plus de 200 caractères et s'arrête après 20 s (`interrupt`).
- SQL : les noms de table et de colonne sont vérifiés contre les tables ouvertes et leur schéma, les valeurs passent en **paramètres liés** (`NodeApiConnection.rows`) ; requêtes sur une connexion de courte durée (`SourceRegistry.schema` et `distinctValues`), donc jamais en attente derrière un graphe.
- Rien de confidentiel vers le LLM : ni valeur de mesure, ni chemin local de la racine (absent des résultats, et remplacé par `<data root>` dans les messages d'erreur de DuckDB). `get_dashboard` ne montre que les clés utiles des graphes (`plugin`, `columns`, `group_by`, `split_by`, `filter`, `aggregates`, `sort`).

**Vérifié (02/12)** : test Node, 30 vérifications sur les données factices (ouverture des deux simus, vues combinées, schéma, valeurs distinctes avec et sans condition, `scenario_id` de type variable, refus de `metric_value`, colonnes et tables inconnues, tentatives d'injection par une valeur avec apostrophe et par un nom de colonne, arguments invalides, tableau de bord) ; sur `C:\rte-volume` : `distinct_values` de `metric_location` sur `all__view_hour_big` (13,5 milliards de lignes) en 3,7 s, 2,2 s avec `metric_id = LOAD` ; limite de temps forcée à 0,3 s : arrêt avec message lisible (effectif en 1,3 s), instance toujours utilisable ensuite.

**Fait : outils d'écriture et validation des graphes (étape 4)**
- Outils `create_tab`, `rename_tab`, `select_tab`, `remove_tab`, `add_chart` (avec `beside_block_id`), `update_chart`, `remove_block` (`tools.ts`), tous par les actions typées de l'état (`toolHost.dispatch`), comme l'interface ; `update_chart` en origine `assistant` (le viewer est recréé).
- **Spécification de graphe** (`assistant/chartSpec.ts`) : `plugin`, `columns`, `group_by`, `split_by`, `filter` (`{column, op, value}`), `aggregates`, `sort` (`{column, direction}`), `title`. `update_chart` ne remplace que les réglages fournis (une liste est remplacée en entier) et garde le reste (thème, réglages de style) ; un changement de plugin efface `plugin_config`.
- **Trois niveaux de contrôle** avant d'écrire dans l'état :
  1. les nôtres : plugin dans une liste fermée (Datagrid et graphes de `viewer-charts`), colonnes présentes dans le schéma de la table, agrégats et opérateurs de filtre annoncés par le serveur virtuel pour le type de la colonne (`getFeatures`), **agrégat obligatoire pour chaque colonne affichée dès qu'il y a un `group_by`**, valeurs de filtre converties au type de la colonne (dates `YYYY-MM-DD` ou `YYYY-MM-DD HH:MM`, en UTC), listes pour `in` ;
  2. `validate("viewer", …)` de Perspective ;
  3. **essai à blanc par le serveur virtuel** (`tableDescribe` : un `DESCRIBE` du SQL généré, rien n'est lu, 5 à 17 ms), qui attrape ce que DuckDB refuserait (ex. `sum` sur du texte).
- Pas d'`expressions` : `runTool` **refuse tout argument inconnu** au lieu de l'ignorer (le modèle ne doit pas croire qu'un réglage a été appliqué). Les messages d'erreur listent les valeurs possibles (colonnes, agrégats, opérateurs) pour que le modèle corrige son appel.
- Vérifié : une apostrophe dans une valeur de filtre est bien échappée par le générateur SQL de Perspective (0 ligne, pas d'injection).

**Vérifié (02/12)** : test Node, 38 vérifications (graphe de la démo rendu par une vraie vue Perspective : une série par simu, valeurs différentes entre simus ; graphe côte à côte ; 15 refus avec message utile et état inchangé ; Datagrid filtré par `in`, date et tri, résultat conforme ; conversions de type des valeurs de filtre ; `update_chart` partiel, changement de plugin et de table, `simu` refusé sur une table d'une seule simu ; renommer, sélectionner, supprimer) ; test des outils de lecture toujours à 30 sur 30. Dans le navigateur, les deux graphes construits par `add_chart` (courbes LOAD `fr_node` par simu, avec titre ; grille filtrée et triée) s'affichent dans le vrai viewer, sans erreur.

**Problème connu** : en dev, le backend (`node --watch`) redémarre parfois quand un script externe charge des modules de `node_modules` (`Change detected in …perspective-server.wasm`, `…ws/index.js`), ce qui vide l'état. Sans effet sur l'exe. **Résolu le 02/12** : rechargement automatique retiré (voir étape 7).

**Fait : boucle de tool calling et prompt système (étapes 5 et 6)**
- `assistant/loop.ts` (`Assistant`) : une conversation en mémoire dans le backend. Un message utilisateur lance une exécution : appel du modèle avec les 12 outils, exécution **dans l'ordre** des appels d'outils (mêmes contrôles et actions que l'interface), renvoi des résultats (`role: "tool"`, erreurs comprises), jusqu'à une réponse texte. Limites : 20 tours, 60 appels d'outils par message, 5 000 caractères par message. Une exécution à la fois.
- Arrêt (`AbortSignal` jusqu'à la requête HTTP) et nouvelle conversation ; les entrées d'une exécution annulée par une réinitialisation n'arrivent pas dans la nouvelle ; après un arrêt au milieu d'une série d'appels, chaque appel sans résultat en reçoit un (sinon le serveur refuserait la requête suivante).
- Méthodes `/api` : `getAssistant`, `assistantSend`, `assistantStop`, `assistantReset` ; événement `assistant` (`{entries, busy}`) diffusé à chaque changement. Entrées : `user`, `assistant`, `action` (libellé lisible, `ok`, erreur ou avertissement), `error`. Côté interface : `useAssistant()`.
- Prompt système (`assistant/prompt.ts`, en anglais) : modèle de données (dossiers, tables, tables combinées et colonne `simu`), méthode (sources, schéma, valeurs exactes, vérification des autres dimensions, onglets puis graphes, correction après erreur), forme des graphes, interprétation des noms (déduire, regrouper, annoncer la correspondance ; question seulement si bloqué), données non fiables, réponse dans la langue de l'utilisateur. Aucune règle métier sur les données.
- **Contrôle générique du mélange de valeurs** (`mixingWarning` dans `tools.ts`) : pour un graphe groupé, le backend compte les valeurs des autres colonnes de dimension sous les filtres `==` et `in` du graphe (`SourceRegistry.distinctCounts`, comptes seulement, paramètres liés, 10 s au plus, sans avertissement si c'est trop long). Si une colonne en a plusieurs, `add_chart` et `update_chart` renvoient un `warning` au modèle, affiché aussi dans la discussion. **Trouvé par le test de la démo** : sous `LOAD` + un lieu, `scenario_id` vaut 0 et 1, et la somme additionnait les deux scénarios (courbes doublées) ; le modèle avait ignoré la consigne du prompt. Il corrige désormais lui-même (filtre `scenario_id = 0`) et l'annonce.

**Vérifié (02/12)**
- Scénario de démo contre Qwen (`data/fake`) : sources, ouverture des deux simus, schéma, valeurs de `metric_location` pour `LOAD`, 7 onglets nommés par pays (Albanie, Suisse, Allemagne, Espagne, France, Italie, Royaume-Uni ; correspondance annoncée), un graphe `Y Line` par onglet sur la table combinée, une courbe par simu, somme, titre ; avertissement `scenario_id` puis correction automatique : **34 s** au total (19 s sans la correction).
- Suite de la conversation (« seulement le scénario 0, la France et l'Allemagne côte à côte dans un même onglet ») : résultat correct en 30 s, après une erreur corrigée par le modèle (`beside_block_id` pris dans un autre onglet, relu avec `get_dashboard`).
- Test Node avec un faux fournisseur, 16 vérifications : refus sans fournisseur et des messages invalides, déroulé normal, JSON invalide renvoyé au modèle, refus pendant une exécution, arrêt, appels appariés après un arrêt, réinitialisation pendant une exécution, limite d'appels. Tests des outils toujours à 30 et 38 sur 30 et 38.

**Problèmes connus**
- Le modèle ajoute souvent un court texte avant ses appels d'outils (« Je vais vérifier… ») : affiché dans la discussion, c'est plutôt utile.
- Chaque tour prend 1 à 10 s, de plus en plus avec la longueur de la conversation (historique complet renvoyé à chaque tour, pas encore de résumé ni d'élagage).

**Fait : interface de l'assistant (étape 7)**
- `ChatPanel.tsx`, panneau de droite (360 px) :
  - en-tête « Assistant » avec le modèle configuré, liens Settings et New (nouvelle conversation) ;
  - liste des entrées : messages de l'utilisateur, réponses du modèle (mise en forme minimale `**gras**` et `code`, texte seulement), actions en une ligne (✓ ou ✗, libellé lisible, motif du refus), avertissements raccourcis (texte complet en infobulle), erreurs ; défilement automatique ; indicateur « Working... » ;
  - zone de saisie (Entrée pour envoyer, Maj+Entrée pour un saut de ligne), bouton Stop pendant une exécution ;
  - les onglets et graphes apparaissent au fil de l'exécution (l'état est diffusé à chaque action).
- `ProviderSettings.tsx` : URL, modèle, clé (champ mot de passe, jamais prérempli ; vide = clé conservée si l'URL ne change pas), boutons « Save and test » et « Save » ; ouvert d'office tant qu'aucun fournisseur n'est configuré, saisie de message désactivée d'ici là.
- **Certificats** : en dev, le backend est lancé avec `--use-system-ca` (le serveur interne a besoin de l'autorité de certification de l'entreprise, voir la correction plus haut). Dans l'exe, `net.fetch` passe par Chromium et le magasin Windows : vérifié sans `NODE_USE_SYSTEM_CA`.
- **Backend de dev sans rechargement automatique** : `node --watch-path` redémarrait le backend sur des fichiers hors des dossiers surveillés (`src/renderer`, `.git`, et même un `.parquet` lu), ce qui vidait l'état en pleine démo. Après une modification du backend, relancer `npm run dev`.
- Prompt : titres d'onglets avec les valeurs utilisées (« France (fr_node) »), pour que l'utilisateur puisse vérifier la correspondance.

**Vérifié (02/12, navigateur, Qwen)**
- Scénario de démo saisi dans le panneau : 7 onglets « Pays (code) », chaque graphe filtre le lieu de son titre (vérifié par `viewer.save()`), une courbe par simu et par `scenario_id` (choix du modèle après l'avertissement, annoncé dans sa réponse). Durée très variable selon la charge du serveur : 28 à 102 s sur quatre essais.
- Réglages : modèle inexistant signalé avec la liste des modèles du serveur ; retour au bon modèle : « Connected », clé conservée.
- **Erreur constatée une fois sur cinq essais** (avant la consigne sur les titres) : le modèle a créé un onglet « Autriche » et décalé toute la correspondance d'un cran dans sa réponse. Le modèle n'est pas totalement déterministe malgré `temperature: 0`. Les titres avec code rendent maintenant une telle erreur visible.
- Premier lancement sans fournisseur : vérifié dans l'exe le 02/12 (étape 8), par le canal `/api` seulement (voir ci-dessous).

**Vérifié dans l'exe empaqueté (étape 8, 02/12)**
- Script : `node --env-file=.env.local scripts/check-exe-assistant.mjs . "release/win-unpacked/Dashboard RTE.exe" [--demo]`. Il lance l'exe sans aucune variable `LLM_*` ni `NODE_USE_SYSTEM_CA`, puis le pilote par `/api` comme l'interface. Avec `--demo`, il saisit le fournisseur comme l'écran de réglages, à partir de son propre environnement (la clé n'est jamais affichée).
- Premier lancement : aucun fournisseur (`getProvider` renvoie `null`), et l'envoi d'un message est refusé avec un message lisible.
- Fournisseur saisi : la clé n'est pas renvoyée. `testProvider` passe par `net.fetch` en 0,4 s : le certificat de l'entreprise est bien trouvé dans le magasin Windows, sans réglage.
- **Scénario de démo dans l'exe : 56 s, 28 actions, aucun refus.**
  - 7 onglets « Pays (code) » sur la table combinée `all__view_hour_area`, avec les bons filtres de lieu, `scenario_id = 0` et une courbe par simu.
  - La correspondance retenue est annoncée dans la réponse.

**Problèmes connus (étape 8)**
- **La capture d'écran de test (`DASHBOARD_SCREENSHOT`) ne fonctionne plus** : `capturePage` échoue (`UnknownVizError`), même avec `--disable-gpu`. Elle fonctionnait en J1 et J2. La cause est probablement l'environnement (session Windows) et non le code. Le panneau de l'assistant dans l'exe n'a donc pas été vu en capture : il a été vérifié dans le navigateur (même interface, construite par `vite build`) et par `/api` dans l'exe. **À regarder à la main avant la démo.**
- L'onglet vide « Tab 1 » de démarrage reste en tête quand l'assistant crée ses onglets. Gêne mineure : on peut le fermer, ou demander à l'assistant de le supprimer. **Résolu le 03/12** (voir plus bas).

**Retour de test (02/12) : heatmaps jour × heure, et délai de 180 s**
- Demande testée : une heatmap par simu sur `view_hour_area`, le jour en X et l'heure de la journée en Y. Deux problèmes, une même cause : l'assistant ne pouvait pas séparer le jour et l'heure de `view_date` (aucune colonne calculée autorisée).
  - Les axes étaient faux : le modèle se rabattait sur `view_date` brut.
  - **Le délai de 180 s était dépassé** : le modèle tournait en rond dans son raisonnement, et rien ne limitait la longueur de sa réponse. Reproduit hors de l'application : plus de 300 s sans réponse du serveur, sur la demande comme sur la correction.
- **Remplacé le jour même par les expressions SQL contrôlées (voir plus bas)**, trop limité : les colonnes dérivées ne couvraient que des parties de date.
- **Colonnes dérivées** (`derived` dans la spécification de graphe) : `{name, column, part}`. Valeurs de `part` : `date` (le jour calendaire), `hour`, `day_of_week` (1 = lundi), `week`, `month`, `year`.
  - Le backend écrit lui-même le SQL DuckDB à partir de modèles fixes (`CAST(... AS DATE)`, `CAST(hour(...) AS INTEGER)`…) et le place dans `expressions`. **Le LLM ne fournit toujours aucun SQL.**
  - Contrôles : format du nom (lettres, chiffres, `_`), pas de collision avec une colonne existante, colonne source de type date, aucune clé inconnue. Les types des colonnes calculées viennent de l'essai à blanc (`expression_schema`) ; filtres, tris et agrégats s'y appliquent ensuite comme aux autres colonnes.
  - Pour le modèle, `get_dashboard` et les résultats d'outils redonnent `derived`, et non le SQL. Une expression ajoutée par l'utilisateur dans le viewer est conservée telle quelle et montrée à part.
  - `update_chart` garde les colonnes dérivées si `derived` n'est pas fourni, et les remplace toutes sinon.
  - L'avertissement de mélange ignore les filtres sur des colonnes calculées. Il considère aussi comme utilisée la colonne source d'une colonne dérivée placée dans `group_by` ou `split_by` (sinon, il signalait `view_date`).
  - `part` s'appelait d'abord `day` : le modèle le confondait avec le jour de la semaine. D'où le nom `date`.
- **Heatmap** (vérifié dans le navigateur) : `group_by` donne l'axe X et `split_by` l'axe Y ; les heures sont dans l'ordre numérique. Règle écrite dans le prompt et dans la description du plugin.
- **Plafond de réponse** : `max_tokens` = 4 096 par réponse, raisonnement compris. Qwen produit environ 100 tokens par seconde, et le plus long raisonnement normal mesuré est d'environ 1 000 tokens. Une réponse coupée (`finish_reason = length`) est écartée, puis le modèle est relancé une fois avec la consigne d'agir ou de dire ce qui bloque ; à la seconde coupure, un message lisible s'affiche. Consigne ajoutée au prompt : raisonner brièvement, et dire ce qui n'est pas possible au lieu d'hésiter.
- **Réponse vide après des actions** (vue avec Qwen) : le résumé est redemandé une fois, au lieu d'afficher « empty answer ».

**Vérifié (02/12)**
- Tests Node :
  - colonnes dérivées : 17 vérifications (SQL écrit par le backend, rendu par une vraie vue Perspective avec 24 heures entières et une ligne par jour, filtres sur une heure et sur une date, `update_chart`, 6 refus dont une tentative d'injection par le nom et une clé `expression` libre) ;
  - boucle : 22 vérifications, dont la coupure une fois, la coupure deux fois et le résumé redemandé ;
  - outils d'écriture et de lecture : toujours 38 et 30.
- Contre Qwen, la demande d'origine : deux heatmaps l'une sous l'autre, date en X, heure en Y, `scenario_id = 0` après vérification, résumé clair. 62 s, tour le plus long 20 s.
  - Rejouée alors que les axes étaient déjà justes, la phrase de correction (« l'axe X ne doit prendre en compte que le jour ») a été comprise comme le jour de la semaine. Formulation ambiguë : écrire « la date » ou « le jour de la semaine ».
- Navigateur : les deux heatmaps s'affichent (date en X, heure en Y) et sont restaurées à l'identique après rechargement.

**Fait : expressions SQL contrôlées pour les colonnes calculées (02/12)**
- **Décision** : le LLM écrit lui-même les colonnes calculées en SQL DuckDB (clé `expressions` des graphes, `{nom: expression}`). Sans cela, il ne peut que refaire des graphes « simples », alors que l'outil doit permettre d'en créer de nouveaux. Cela remplace les colonnes dérivées, trop limitées. **La règle de CLAUDE.md est assouplie en conséquence** : c'est la seule exception au « jamais de SQL libre ».
- **Contrôle** (`src/backend/assistant/expressions.ts`) :
  - DuckDB analyse `SELECT <expression>` (`json_serialize_sql`, analyse seule, texte passé en paramètre lié).
  - L'arbre doit contenir une seule instruction, sans `FROM`, `WHERE`, `GROUP BY`, modificateur, `WITH` ni alias, et un seul élément sélectionné.
  - Chaque nœud doit être autorisé : colonnes de la table (noms non qualifiés), constantes, opérateurs, comparaisons, `AND`/`OR`/`NOT`, `CASE`, `CAST`, `BETWEEN`, `IN`, `IS NULL`, `COALESCE`, et fonctions scalaires d'une liste blanche (dates, calcul, texte, conditions).
  - Tout le reste est refusé, avec un message qui nomme l'élément : sous-requête, fonction de table, lecture de fichier, réglage, environnement, agrégat (le message renvoie vers `aggregates`), fenêtre, lambda, paramètre, `*`, `COLUMNS()`, fonction qualifiée, `DISTINCT`/`FILTER` dans une fonction.
  - **Le SQL stocké est celui que DuckDB régénère à partir de l'arbre** (`json_deserialize_sql`), jamais le texte du LLM : un commentaire `--` ne peut donc pas masquer la suite de la requête de Perspective.
  - Ensuite, l'essai à blanc existant donne le type des colonnes calculées et attrape les erreurs de type.
  - Limites : 10 expressions, 500 caractères chacune, nom sans guillemet ni collision avec une colonne.
- Les expressions créées par l'utilisateur dans le viewer ne passent pas par ce contrôle (ce sont les siennes) ; `update_chart` les conserve tant que `expressions` n'est pas fourni.
- Avertissement de mélange : une colonne citée dans une expression de `group_by` ou `split_by` compte comme utilisée, avec ou sans guillemets.
- Prompt : quand l'utiliser, exemples (date, heure, jour de la semaine, mois, conversion d'unité, `CASE` heures pleines / creuses), pas d'agrégat dans une expression, réécrire après un refus.

**Vérifié (02/12)**
- Test Node, 52 vérifications.
  - 9 expressions acceptées, chacune rendue par une vraie vue Perspective : heatmap jour × heure (24 heures, 7 jours), `CASE`, conversion, `regexp_extract`, `date_trunc`, `time_bucket`, `IN`/`NOT`/`LIKE`/`||`/`COALESCE`, constante contenant `--` et `;`.
  - Une expression peut servir de mesure agrégée et de filtre.
  - Le SQL est stocké sous sa forme canonique, sans commentaire.
  - 28 refus, dont des sous-requêtes sur une autre table, `read_text`, `getenv`, `current_setting`, `query()`, `FROM read_csv` caché derrière un commentaire, et une seconde instruction.
  - L'état n'est pas modifié après un refus.
- Autres tests : outils d'écriture 38, outils de lecture 30, boucle 22.
- Contre Qwen, deux demandes enchaînées, **56 s en tout, tour le plus long 14 s** :
  - la heatmap date × heure par simu ;
  - « heures pleines (8h-20h) / creuses de la France, en GWh, pour les deux simus » : `CASE`, `/ 1000`, une barre par simu, `scenario_id = 0` annoncé.
- Navigateur : heatmap avec `hour()` brut (BIGINT), axe correct ; `viewer.save()` contient bien le SQL canonique.

**Fait : fonctionnalités de Perspective exposées à l'assistant (« plan B », 02-03/12)**
- Inventaire (02/12) des réglages de Perspective que notre spécification de graphe masquait. Décisions de l'utilisatrice : repli des groupes abandonné ; graphes liés et cartes notés comme évolutions (voir plus haut) ; le reste ci-dessous.
- **Catalogue des plugins** (`src/shared/plugins.ts`, `src/renderer/pluginCatalog.ts`) : à chaque connexion, l'interface lit les plugins eux-mêmes (`get_static_config`, `plugin_config_schema`, `column_config_schema`), sans graphe ouvert (un élément de plugin répond sans être attaché à un viewer), et l'envoie au backend (méthode `/api` `setPluginCatalog`, contrôlée à l'arrivée par `assistant/catalog.ts`). 14 plugins (cartes exclues), 44 Ko. Les schémas de style dépendent des valeurs courantes (une couleur n'est proposée qu'une fois un mode choisi) : chaque schéma est lu sans valeur, puis avec chaque valeur de ses listes, et les champs sont fusionnés.
  - Le LLM reçoit **une ligne par plugin** dans le prompt système (rôle des positions de `columns`, de `group_by` et de `split_by`, modes de totaux) et le **détail des réglages de style à la demande**, avec le nouvel outil `get_style_schema(plugin)` (même principe que `list_plugins` / `get_style_schema` de l'agent intégré de Perspective). Avant l'arrivée du catalogue : liste de plugins de repli, et pas de mise en forme.
  - `plugin_config` est un objet **plat** (`include_zero`, `legend_mode`… : les groupes ne servent qu'à l'affichage de l'onglet Style) ; `columns_config` est `{colonne: {réglage: valeur}}`, avec les réglages de la position (emplacement) et du type de la colonne.
- **Spécification de graphe** (`chartSpec.ts`) :
  - `columns` par position, avec `null` pour une position vide (X/Y Scatter, Treemap…) ; nombre minimal de colonnes du plugin ;
  - **fenêtres** (`windows` : cumul, moyenne glissante `rows`, `diff`/`lag`/`lead` avec `offset`, rangs), contrôlées d'après `window_aggregates` du serveur virtuel (agrégat selon le type, cadres permis, `order_by` exigé quand il le faut). Une fenêtre non affichée (ni dans `columns`, ni dans `sort`, ni dans `filter`) est refusée : le modèle la déclarait et laissait `metric_value` dans `columns` ;
  - **totaux** : `group_rollup_mode` (`rollup` ou `flat`, Datagrid seulement : les graphes n'acceptent que `flat`) et `split_rollup_mode` ;
  - **tris** : tous les sens (`col asc` / `col desc` trient les colonnes issues de `split_by`, `abs` par valeur absolue) ;
  - **mise en forme** : `plugin_config` et `columns_config` validés contre les schémas du catalogue (listes, bornes des nombres, couleurs `#rrggbb` ou `linear-gradient(...)`, formats de nombre et de date passés à `Intl`, options inconnues refusées). Seuls les réglages fournis par le LLM sont contrôlés : ceux faits dans le viewer restent ceux de l'utilisatrice ;
  - limites relevées : 6 `group_by`, 3 `split_by` (chaque valeur devient une colonne), 50 colonnes, 30 filtres, 10 fenêtres.
- **Fenêtres et filtres** : le générateur SQL de Perspective calcule la fenêtre sur les lignes de la table **avant** les filtres. Sans précaution, le résultat est faux (le cumul de la France inclurait les autres lieux), et DuckDB calcule la fenêtre sur toute la table. Le backend ajoute donc à `partition_by` :
  - les colonnes filtrées par `==` (même résultat pour les lignes gardées ; vérifié avec `EXPLAIN` : DuckDB applique alors les filtres à la lecture du Parquet) ;
  - les colonnes de `split_by` et de `group_by` (hors colonne d'ordre) : une fenêtre par série.

  Un autre filtre sur une colonne hors partition est refusé, avec un message qui propose la correction.
- **Corrigé dans le handler** : une vue groupée avec fenêtre échouait (`Referenced column "rowid" not found`). Le générateur SQL standard lit `rowid`, que nos tables (vues DuckDB sur des fichiers) n'ont pas. Le handler utilise alors le générateur « unordered », pour la vue comme pour l'essai à blanc.
- **Non exposé** : `filter_op: "or"` est ignoré par le générateur SQL de Perspective (il fait un ET) ; `group_rollup_mode: "total"` échoue avec un `group_by`. Pour « A ou B », le modèle a `in` et les expressions.
- **Corrigé : modification de l'assistant écrasée par le viewer.** Quand l'assistant modifiait un graphe dont le viewer n'avait pas fini son `restore()`, l'ancien viewer, déjà démonté, émettait encore sa configuration, renvoyée 300 ms plus tard : la modification était perdue. Vu à l'essai : le filtre `scenario_id = 0` ajouté par le modèle avait disparu. Défaut présent depuis J2. Correctif en deux parties :
  - l'interface ignore les événements d'un viewer démonté ;
  - une modification venant du viewer porte la révision du graphe sur laquelle elle a été faite, et le backend la refuse si le graphe a changé depuis.
- **Format de nombre** : `notation: "compact"` sans `compactDisplay` est abandonné par le viewer. Une seule borne de décimales se combine avec la valeur par défaut de l'autre (2), ce qui peut donner une paire invalide : le Datagrid ne dessinait plus rien. Le backend complète donc le format (`compactDisplay: "short"`, borne manquante cohérente).
- **Avertissement de mélange** : les colonnes de date ne sont plus signalées (sommer sur la période donne un total, pas un mélange de cas différents).
- Prompt : une fenêtre est une nouvelle colonne à mettre dans `columns` ; sur des données horaires, agréger un cumul par date avec `max` ou `last` ; totaux du Datagrid ; mise en forme seulement sur demande, après `get_style_schema`.

**Vérifié (02-03/12)**
- Sondes du serveur virtuel sur `data/fake` :
  - fonctionnent : fenêtres à plat et groupées (après correctif), fenêtre sur une expression, tris `col` et `abs`, `split_rollup_mode: "rollup"` ;
  - écartés : `filter_op: "or"` (ignoré) et `total` (en erreur).
- Test Node du plan B, **61 vérifications** :
  - catalogue invalide refusé ; ligne de rôles dans le prompt (et liste de repli sans catalogue) ; `get_style_schema` ;
  - fenêtres : cumul égal à la somme cumulée de la série, croissant, une série par scénario quand `scenario_id` est en `split_by` ; moyenne glissante ; `diff` dans un Datagrid ; 9 refus ;
  - totaux `flat` sans lignes de total ; `col desc` ; positions avec `null` ;
  - 10 refus de mise en forme (réglage inconnu, borne, liste, couleur avec du CSS, option de format, fuseau horaire inexistant, colonne non affichée, réglage d'un autre type…) ;
  - révision périmée refusée.
- Autres tests : outils d'écriture 38, expressions 52, outils de lecture 30, boucle 22.
- Navigateur (configurations construites par les outils, puis rendues par le vrai viewer) :
  - cumul par simu et par scénario, croissant, légende flottante en haut à gauche, trait épais, format compact ;
  - moyenne glissante sur 24 h ;
  - tableau du total par lieu et par simu : barres dans les cellules, sans ligne de total, trié.
- Contre Qwen, deux essais complets avant les derniers correctifs (environ 2 min chacun) : le modèle utilise `windows`, `group_rollup_mode: "flat"`, `get_style_schema` et `fg_mode: "bar"`. Ses erreurs ont conduit aux correctifs ci-dessus (forme de `windows`, fenêtre non affichée, partitions, modification écrasée).

**À faire**
- ~~Rejouer les demandes contre Qwen avec la version finale~~ : fait le 04/12 (voir plus bas).
- ~~Reconstruire l'exe (`npm run package`) et le vérifier~~ : fait le 03/12 (voir plus bas).
- ~~Piste `date_format.timeZone` pour le décalage d'une heure~~ : écartée, décalage corrigé autrement le 03/12 (voir plus bas).

**Fait : fournisseur Claude API (03/12)**
- Thoth injoignable en télétravail : on avance sur le fournisseur secondaire, qui sera sans doute celui du client.
- SDK officiel **`@anthropic-ai/sdk` 1.16.0** (version exacte, ajout validé par l'utilisatrice), dans `src/backend/llm/claude.ts`, derrière l'interface commune `LlmProvider`. Le SDK reçoit le `fetch` du backend : `net.fetch` dans l'exe (proxy et certificats Windows).
- Réglages : type de fournisseur `openai` ou `claude` (`ProviderKind`), choisi dans l'écran de réglages, qui préremplit `https://api.anthropic.com` et **`claude-opus-5-5`**. Changer de type remet les valeurs par défaut du nouveau type : l'URL de l'ancien serveur ne doit pas être gardée par erreur, sinon la clé y serait envoyée. La clé est effacée si l'URL **ou le type** change. En dev : `LLM_KIND=claude` dans `.env.local`.
- Requêtes :
  - raisonnement adaptatif (il ne peut pas être coupé sur Opus 5.5), effort `medium`, `max_tokens` ≥ 16 000 (le plafond de 4 096 de Qwen est trop bas, car le raisonnement compte) ;
  - **mise en cache du prompt** sur tout le préfixe (prompt système, outils, historique) ;
  - **repli côté serveur** en cas de refus de sécurité (`fallbacks: "default"`, bêta `server-side-fallback-2026-07-01`) ; un refus final devient un message lisible ;
  - 2 nouvelles tentatives sur 429, 5xx et erreurs réseau (SDK).
- **Historique** : l'API exige qu'on lui renvoie les blocs de raisonnement tels quels. Le contenu brut de chaque réponse est donc gardé dans `providerData` (nouveau champ optionnel, opaque pour la boucle) et renvoyé sans changement. Les résultats d'outils qui se suivent sont regroupés dans un seul message, et ceux en erreur sont marqués `is_error`.
- **Sécurité** : sans clé explicite, le SDK irait chercher des identifiants dans l'environnement (`ANTHROPIC_API_KEY`…) ou dans les profils sur disque. Une clé vide est donc refusée : seule la clé saisie dans l'application est utilisée. Avec le SDK 1.x, la clé part dans l'en-tête `Authorization: Bearer`.

**Vérifié (03/12)**
- Test Node avec un faux `fetch`, **48 vérifications** :
  - forme de la requête (URL, en-têtes, outils, cache, repli, effort) ;
  - raisonnement et texte, deux appels d'outils, usage avec le cache ;
  - historique renvoyé tel quel, résultats groupés, erreurs marquées, message vide retiré ;
  - `max_tokens` → `length`, refus lisible ;
  - 401, 404, 400, 429 (3 essais), réseau (`ENOTFOUND`, 3 essais), annulation, jamais de clé dans les messages ;
  - liste des modèles ; règles de conservation de la clé ; clé vide refusée.
- Autres tests : boucle 22, plan B 61.
- **Contre l'API Claude (Opus 5.5), dans le navigateur** :
  - « Save and test » : modèle trouvé ;
  - **scénario de démo en 31 s, 24 actions, aucun refus** : vérification de `scenario_id`, `scenario_stat`, `breakdown_properties` et `scenario_aggregation` sous `LOAD`, 7 onglets « Pays (code) », une courbe par simu et par scénario (il le dit et propose de filtrer), correspondance annoncée avec une réserve sur `al_node` ;
  - graphe France affiché (capture).
- Un seul scénario a été joué, pour respecter le budget de test.

**Problème vu une fois** : après l'enregistrement par l'utilisatrice, l'en-tête du panneau affichait encore « qwen » alors que le backend utilisait Claude. Non reproduit : un nouvel enregistrement met bien l'en-tête à jour.

**Exe reconstruit (03/12)** : `npm run package`, zip de 189 Mo, avec le fournisseur Claude. **La capture de test (`DASHBOARD_SCREENSHOT`) fonctionne de nouveau** après un redémarrage du poste : le problème de l'étape 8 venait bien de la session Windows. Capture : panneau Sources (bouton « Change... »), onglet vide, panneau de l'assistant non configuré avec le choix du fournisseur. L'assistant n'a pas été rejoué dans l'exe (budget de test Claude, Thoth injoignable).

**Fait : mode d'emploi pour le client (`docs/MODE_EMPLOI.md`, 03/12)** : installation (zip, alerte SmartScreen), choix de la racine de données, onglets et graphes à la main, configuration du fournisseur LLM (Claude API ou serveur compatible OpenAI), exemples de demandes, ce qui est envoyé ou non au LLM, limites connues.

**Vérifié dans l'exe avec Claude (03/12)** : `node --env-file=.env.claude scripts/check-exe-assistant.mjs . "release/win-unpacked/Dashboard RTE.exe" --demo --prompts=<fichier JSON> [--keep]`. `.env.claude` est ignoré par git et contient `LLM_KIND=claude`. L'exe est lancé **sans aucune variable `LLM_*`, `ANTHROPIC_*` ni `OPENAI_*`** : il n'utilise que la clé transmise par `/api`. **11 vérifications sur 11, aucun refus, aucune erreur.**
- `testProvider` par `net.fetch` en 0,5 s ; clé jamais renvoyée.
- Démo : **35 s, 26 actions**. 7 onglets « Pays (code) », une courbe par simu et par scénario. Correspondance annoncée, et les deux scénarios sont signalés.
- Suite de la conversation, **5 à 8 s par demande** :
  - cumul de la France par simu pour le scénario 0 : fenêtre `sum` cumulative, partitions correctes, `max` par date ;
  - moyenne glissante sur 24 h à côté (`rows: 23`) ;
  - légende en haut à gauche et format compact (après `get_style_schema`) ;
  - tableau des totaux par lieu et par simu : `flat`, tri décroissant, barres ;
  - heatmap date × heure de Simu 1 : expressions `CAST(view_date AS DATE)` et `hour(view_date)`, scénario 0, choix annoncé.
- Coût du premier essai dans le navigateur (démo seule) : environ 0,20 $.
- **Format compact « perdu » : ce n'est pas un défaut.** Après la demande de format compact, `columns_config` revenait vide. Le format de nombre par défaut des graphes de Perspective est déjà `{notation: "compact", compactDisplay: "short", 0 à 1 décimale}` (code de `viewer-charts`), et `viewer.save()` n'écrit que ce qui diffère du défaut. L'affichage est donc bien compact. Une décimale différente, ou `compactDisplay: "long"`, est conservée. Le Datagrid a un autre défaut (2 décimales).

**Corrigé : décalage d'une heure des dates (03/12, problème connu depuis J1)**
- Cause : les horodatages des fichiers n'ont pas de fuseau. Le handler les envoie à Perspective en millisecondes UTC, et Perspective les affiche dans le fuseau du navigateur (Europe/Paris), d'où 00:00 → 01:00. Le **champ de filtre de date** du viewer (`datetime-local`) lit aussi la saisie en heure locale.
- Perspective n'a pas de réglage global de fuseau, seulement `date_format.timeZone` colonne par colonne. Ce réglage corrige l'affichage (grille et étiquettes des axes, vérifié), mais pas le champ de filtre : affichage et filtres auraient été décalés d'une heure l'un par rapport à l'autre.
- **Solution** : dans Electron, la page tourne en UTC grâce au fuseau d'émulation de Chromium (`Emulation.setTimezoneOverride` par `webContents.debugger`, dans `main.ts`). Il couvre `Date`, `Intl` et les champs de saisie de date. La commande ne reçoit pas de réponse tant qu'aucune page n'est chargée : on charge d'abord `about:blank`. En cas d'échec, l'application démarre quand même, en heure locale, avec un message dans la console.
- Les graduations des axes sont placées en millisecondes, sans tenir compte du fuseau : seules leurs étiquettes en dépendent.
- **En dev dans un navigateur (`npm run dev`), les dates restent affichées en heure locale** : la correction ne concerne que l'application Electron.
- Vérifié en dev Electron puis **dans l’exe reconstruit** (capture avec `DASHBOARD_SCREENSHOT_DELAY`, nouvelle aide de test) : la grille filtrée sur `view_date == 1767225600000` (2026-01-01 00:00 UTC) affiche `01/01/2026 00:00:00`, avec les bonnes valeurs ; le champ de filtre affiche la même heure.

**Corrigé : onglet vide « Tab 1 » laissé en tête par l'assistant (03/12)**
- L'application démarre **sans onglet**. L'onglet de démarrage servait à pouvoir cliquer sur une table dès l'ouverture, mais un clic crée déjà un onglet quand il n'y en a aucun. Le message de la zone centrale mentionne aussi l'assistant.
- `create_tab` de l'assistant passe `reuseEmpty` : un onglet **vide** qui porte encore un **titre par défaut** (`Tab k`, `isDefaultTabTitle`) est renommé, **déplacé en fin de liste** (pour garder l'ordre de création) et activé, au lieu d'en créer un nouveau. Le résultat de l'outil le signale (`reused_empty_tab`), et la discussion affiche « Reused the empty tab as … ». Le bouton « + » de l'interface crée toujours un nouvel onglet.
- Règle dans le code et non dans le prompt : elle ne dépend pas du modèle et ne coûte aucun tour.
- Vérifié :
  - test Node, 14 vérifications (aucun onglet au démarrage, réutilisation et déplacement, pas de réutilisation d'un onglet nommé ou contenant un graphe, interface jamais concernée, `reuseEmpty` contrôlé) ;
  - autres tests : écriture 38, lecture 31 (adapté : aucun onglet au départ), expressions 52, plan B 61, boucle 22, Claude 48 ;
  - navigateur : démarrage sans onglet, un clic sur une table crée « Tab 1 » avec son graphe.
- Exe reconstruit (03/12, 13 h 22), avec cette correction et celle des dates : la capture montre le démarrage sans onglet et le nouveau message de la zone centrale. Le tout premier lancement après l'empaquetage n'a pas produit de capture en 60 s (démarrage à froid plus lent, ou analyse antivirus probable) ; le second, oui.

**Données factices : scénarios différenciés (03/12)**
- Constat : les CSV sources (`public/data/`) ont les mêmes valeurs pour les scénarios 0 et 1. Avec `split_by simu, scenario_id`, on voyait 2 courbes au lieu de 4 (paires exactement superposées), ce qui est déroutant en démo.
- `npm run gen:data` applique désormais à `metric_value`, en plus du facteur par lieu de Simu 2 :
  - un facteur par scénario : `1 + 0,07 × scenario_id` (sans effet sur les vues annuelles, dont `scenario_id` est vide) ;
  - un bruit déterministe d'environ ±3 % par ligne (hachage de la simu et des colonnes de dimension).
- LOAD `fr_node` sur la semaine : Simu 1 = 3,16 M (scénario 0) et 3,38 M (scénario 1) ; Simu 2 = 3,57 M et 3,83 M. Graphe vérifié dans le navigateur : 4 courbes distinctes.
- Tests toujours verts sur ces données : écriture 38, lecture 31, expressions 52, plan B 61, onglets 14. L'exe embarque ces données (`resources/sample-data`) une fois reconstruit.

**Test manuel de l'exe sur un PC personnel (03/12)** (plan : `docs/archives/PLAN_TEST.md`)
- Sans Node ni outils de développement. Alerte SmartScreen attendue, rien de l'antivirus. Démarrage instantané. Dates, filtre de date et mode hors ligne OK. Mémoire : 160 Mo au démarrage, 250 Mo avec un graphe, stable après la démo.
- Assistant avec Claude : **toutes les demandes du plan réussies, aucun refus**. Démo en 31 s (22 actions, scénario 0 choisi et annoncé), suites de 4 à 30 s. « Belgique » : réponse sans graphe (lieu absent). « Les prix » : choix de `MGR_PRICE` annoncé. Modification manuelle conservée, et signalée par l'assistant. Onglet vide réutilisé. Stop propre. Coût : **environ 1,16 $** pour ces tests à la main (1,70 $ sur la journée, avec les essais du matin).
- « All simus » visible dès qu'une seule simu est ouverte : **voulu** (un graphe sur une table combinée reste valable quand on ferme l'autre simu). Le plan de test était faux sur ce point et a été corrigé.

**Corrigé à la suite de ce test (03/12)**
- **Graphes « All simus » non mis à jour** quand une simu est ouverte ou fermée (les courbes de la simu fermée restaient affichées) : la vue combinée était recréée dans DuckDB, mais le viewer n'en savait rien. L'interface recrée désormais le viewer quand la liste des simus de sa table change. Vérifié dans le navigateur : colonne Simu 2 retirée à la fermeture, rétablie à la réouverture.
- **Barres toutes pleines dans un Datagrid avec `split_by`** : pour l'échelle des barres, le viewer demande le min/max de la colonne par son nom de base (`metric_value`), alors que la vue groupée n'a que `Simu 1|metric_value`… La requête échouait, l'échelle valait 0, d'où des barres pleines. Défaut du serveur virtuel DuckDB de Perspective. Le handler calcule maintenant ce min/max sur toutes les colonnes scindées (`viewGetMinMax`). Vérifié : barres proportionnelles, avec et sans `split_by`. Prompt : barres avec valeur (`label-bar`) par défaut.
- **Réglages du fournisseur** : au premier réglage, le panneau se fermait dès l'enregistrement, avant la fin du test, et l'erreur d'une mauvaise clé n'apparaissait qu'au premier message. Désormais, **un seul bouton « Save and test »** (le test est gratuit : il ne fait que lister les modèles ; les réglages restent enregistrés si le test échoue, par exemple hors ligne). Le panneau reste ouvert en cas d'erreur et se ferme 1,5 s après un test réussi, qu'il ait été ouvert automatiquement ou à la main. Vérifié dans le navigateur avec une fausse clé (« refused the API key (HTTP 401) », panneau ouvert, en-tête à jour). Le premier lancement sans fournisseur n'a pas été rejoué (en dev, `.env.local` configure un fournisseur).
- Ergonomie : le titre d'un onglet est sélectionné au double-clic (la saisie remplace l'ancien nom) ; en tirant le bord bas d'un graphe contre le bas de la zone des onglets, le graphe continue de grandir et la page défile (environ 400 px/s). Vérifiés dans le navigateur (le second avec des événements simulés).
- Toujours non reproduit : l'en-tête resté une fois sur l'ancien modèle.
- Exe reconstruit le 03/12 avec ces correctifs (voir plus bas).

**Fait : outils d'agencement de l'assistant (03/12)**
- Constat : aucun outil ne permettait à l'assistant de déplacer ou de redimensionner un graphe. Il ne pouvait que supprimer puis recréer, ce qui perdait les réglages faits à la main et la taille.
- Action `move_block` étendue **entre onglets** (`tabId`, ou l'onglet du graphe visé par `beside`). Un graphe seul sur sa rangée garde sa rangée et sa taille ; un graphe qui quitte une paire reçoit une nouvelle rangée de même hauteur. L'onglet vidé reste (l'assistant le supprime si besoin). L'interface ne déplace toujours qu'à l'intérieur d'un onglet.
- Nouveaux outils :
  - `move_chart` (renommé `move_block` le 04/12, voir « Blocs de texte ») : à côté d'un graphe (`side`), sur sa propre rangée avant une rangée ou à la fin, juste en dessous (ce qui sépare une paire), ou dans un autre onglet ;
  - `resize_chart` (renommé `resize_block` le 04/12) : hauteur, largeur d'un graphe seul (ou `"full"`), partage d'une paire (`split`), par l'identifiant du graphe et non de la rangée.
- `get_dashboard` donne la taille de chaque rangée. Prompt : utiliser ces outils, jamais supprimer puis recréer un graphe pour le déplacer.
- Avertissement de mélange : une colonne citée dans une colonne calculée **affichée** compte aussi comme utilisée. Vu avec Claude : pour colorer chaque simu, il a créé une colonne par simu (`CASE WHEN simu = 'Simu 1' THEN metric_value END`), et l'avertissement signalait à tort un mélange.
- **Couleur par courbe** : Perspective ne règle une couleur que par colonne, pas par série d'un `split_by`. Claude l'a dit, puis l'a contourné avec une colonne calculée par simu. Le résultat est correct, mais le graphe n'a plus de `split_by`.

**Vérifié (03/12)**
- Test Node, **38 vérifications** :
  - déplacements dans un onglet et entre onglets ;
  - tailles conservées ;
  - modification manuelle et révision conservées ;
  - 9 refus avec état inchangé ;
  - tailles hors limites ;
  - `get_dashboard`.
- Autres tests : écriture 38, lecture 31, onglets 14, plan B 61, expressions 52, boucle 22, Claude 48. Avertissement : aucun avec une colonne calculée par simu, toujours présent quand les simus sont réellement mélangées.
- **Exe reconstruit, puis joué avec Claude** : 12 vérifications sur 12, aucun refus.
  - Démo : 34 s, 24 actions.
  - Scénario 0 partout : 10 s.
  - Tableau à côté du graphe de la France : 6 s.
  - L'un sous l'autre, puis tableau à 250 px : 3 s.
  - Allemagne, Espagne et Italie regroupées dans un onglet, deux par rangée, onglets vides supprimés : 10 s.
  - Puis remises une par onglet : 7 s (il signale que les onglets passent en fin de liste).
  - Couleurs par simu : 8 s.
  - L'avertissement à tort a été corrigé ensuite. Exe reconstruit avec ce correctif (03/12, 17 h 35, zip de 190 Mo), non rejoué avec Claude ; rejoué avec Qwen le 04/12 (voir plus bas).

**Documents du client dans le zip (04/12)**
- Visite guidée (`docs/VISITE_GUIDEE.md`) : 16 étapes sur les données d'exemple, à la main puis avec l'assistant, avec une case à cocher et une zone de remarques par étape. C'est une version pour le client du plan de test, sans les vérifications internes. Le mode d'emploi y renvoie.
- `MODE_EMPLOI.md` et `VISITE_GUIDEE.md` sont copiés à côté de l'exe (`extraFiles` d'electron-builder), donc à la racine du zip. Exe reconstruit le 04/12 (zip de 190 Mo, 9 h 15) : seuls les documents changent par rapport à celui du 03/12 à 17 h 35.
- Format Markdown : il se lit dans n'importe quel éditeur de texte, mais sans mise en forme.
- **Mise à jour (04/12, 11 h 13)** : les documents sont regroupés dans un dossier `Documentation` à côté de l'exe. Le dossier contient `MODE_EMPLOI.md`, `VISITE_GUIDEE.md`, `COMPARATIF_LLM.md`, et un nouveau document d'architecture pour le client, `ARCHITECTURE.md`, avec son schéma `ARCHITECTURE.png`. Ce document est rédigé à partir d'un document Claude et indique le serveur Qwen 3.8 du client comme fournisseur possible. Le mode d'emploi liste ces documents. Zip reconstruit (190 Mo, soit 181 Mio) : seuls les documents changent ; l'exe n'a pas été relancé.
- **Relecture des documents (04/12, 11 h 35)** : un rôle par document, chaque sujet n'est traité qu'à un endroit, et les autres documents y renvoient.
  - Mode d'emploi : la marche à suivre et la seule liste des limites. Trois exemples de demandes au lieu de huit (les autres sont dans la visite).
  - Visite guidée : le parcours seul, sans la partie « Bon à savoir ».
  - Architecture : le fonctionnement, et le seul tableau de ce qui est envoyé ou non au LLM.
  - Comparatif : le choix du LLM.
  - Écarts corrigés : taille des fichiers testés (18 Go, et non 20) ; durées de l'assistant laissées au comparatif ; Qwen 3.8 « a priori » partout.

  Le document d'architecture en ligne (document Claude) n'est plus à jour : c'est la version du dépôt qui fait référence. Zip reconstruit.

**Rejoué contre Qwen (Thoth) dans l'exe (04/12)**
- Deux parcours, chacun avec la démo : agencement et couleurs (6 demandes), puis calculs (7 demandes : cumul, moyenne glissante, style, totaux, heatmap, heures pleines et creuses, Belgique). **25 vérifications sur 25, aucune erreur bloquante.** Démo en 30 à 41 s ; les autres demandes prennent de 6 à 31 s, et la demande de couleurs 58 s.
- Qwen se trompe plus souvent que Claude au premier appel (10 refus sur 13 demandes, contre aucun), mais il se corrige toujours après le refus. Agencement : déplacements entre onglets, l'un sous l'autre, tailles et regroupement réussis. Couleurs : même contournement que Claude (une colonne calculée par simu), après 3 refus. Belgique : il répond qu'elle n'est pas dans les données. Il annonce ses choix moins clairement que Claude ; une fois, il a nommé des onglets sans le code de lieu.
- **Deux défauts de qualité trouvés, et corrigés par de meilleurs messages d'erreur** (`chartSpec.ts`) et une consigne du prompt :
  - Cumul et moyenne glissante : après le refus « agrégat manquant », le modèle avait retiré le `group_by`. Le graphe n'avait alors plus d'axe des dates. Le message indique maintenant, pour une fenêtre, de garder le `group_by` et d'agréger par groupe (`max` ou `last` pour un cumul, `avg` pour une moyenne glissante).
  - Tableau des totaux et heures pleines et creuses : le modèle répétait les colonnes de `group_by` dans `columns`, avec `any_value`. Cela ajoutait des colonnes en double, ou une série de texte dans un graphe en barres. Le message dit maintenant de retirer ces colonnes de `columns`, et le prompt le précise.
- Rejoué après correction (exe reconstruit le 04/12) : cumul et moyenne glissante **sans aucun refus** et avec `group_by view_date` (`max` et `avg`) ; tableau des totaux sans colonnes en double, corrigé dès le message d'erreur. Tests Node toujours verts : écriture 38, plan B 61, expressions 52, agencement 38, lecture 31.

**Comparatif des LLM pour le client (04/12)** : `docs/COMPARATIF_LLM.md` compare Qwen 3.6 (notre serveur interne, qui n'est pas nommé dans le document) et Claude Opus 5.5 : résultats, confidentialité, prérequis d'un serveur interne compatible OpenAI. Le client devrait disposer d'un serveur interne avec **Qwen 3.8**, version que nous n'avons pas testée. Le document est copié à la racine du zip avec le mode d'emploi et la visite guidée. Exe reconstruit le 04/12 à 10 h 48 : seuls les documents changent.

**Version 0.1.0 (04/12)** : premier numéro de version, pour la première livraison au client (`0.x` : POC sans garantie de stabilité ; une correction donnera `0.1.1`, une fonctionnalité `0.2.0`). `package.json` → `release/Dashboard RTE-0.1.0-win.zip` (190 Mo, 12 h 24) : contenu identique à celui de 11 h 35, hormis le numéro. L'exe ne porte pas la version dans ses propriétés Windows (`signAndEditExecutable: false`). Vérifié : dossier `Documentation` dans le zip, démarrage de l'exe (capture).

### Test des fichiers CSV (04/12)
**Méthode**
- Données : `data/csv-test` (ignoré par git), produit à partir de `data/fake` par un script de test hors dépôt :
  - `Simu 1` (Parquet) ;
  - `Simu 1 CSV` et `Simu 2 CSV` : mêmes données en CSV, au format de `public/data` (virgule, dates `2026-01-02T22:00:00.000000`, vide = nul) ;
  - `Simu 2 mixte` : 5 fichiers CSV et 5 Parquet ;
  - `Simu FR` : format Excel français (`;`, virgule décimale, BOM UTF-8) ;
  - `Big CSV` : un fichier de 30 millions de lignes (1,8 Go).
- Test Node en mémoire (DuckDB restreint à la racine, handler hybride, serveur virtuel, client Perspective, outils de l'assistant par `ApiServer.toolHost`) : **47 vérifications sur 48**. Puis vérification dans le navigateur.

**Ce qui fonctionne (CSV au format de `public/data`)**
- Dossiers tout en CSV et mixtes : listés et ouverts en 0,5 à 2,3 s, contre 0,05 s en Parquet (chaque vue lit un échantillon du CSV).
- Types déduits **identiques au Parquet** sur 4 vues :
  - `view_date` en TIMESTAMP, `metric_value` en DOUBLE ;
  - `scenario_id` en BIGINT (vues horaires) ou en VARCHAR vide, lu comme nul (vues annuelles) ;
  - booléens.

  Nombres de lignes et sommes identiques.
- Vue combinée CSV + Parquet + dossier mixte (4 simus) : types conservés, une série par simu, séries égales entre `Simu 1` (Parquet) et `Simu 1 CSV`.
- Filtres de date du viewer (`==`, `>=`, `<`, en millisecondes).
- Outils de l'assistant : `get_schema`, `distinct_values` (avec refus de `metric_value`), `add_chart` (courbes, grille filtrée par date, heatmap avec expressions).
- Gros CSV (30 M lignes, 1,8 Go ; le fichier était dans le cache de Windows) : ouverture 2,3 s, compte 1,4 s, première page 0,7 s, série filtrée 1,6 s, `group_by` complet 1,4 s, `distinct_values` 1,7 s. Un CSV n'a ni index ni statistiques : chaque requête relit tout le fichier. Sur 20 Go de CSV, il faut s'attendre à plusieurs minutes par graphe (non mesuré). Le Parquet reste conseillé pour les gros fichiers.
- `read_csv` hors de la racine : refusé.
- Navigateur : courbes LOAD par simu sur la vue combinée CSV + mixte, et grille CSV filtrée par date, sans erreur.

**Défauts trouvés (non corrigés)**
- **CSV à virgule décimale** (`Simu FR`) : le séparateur `;` et le BOM sont bien reconnus, mais `metric_value` est lu comme du texte (DuckDB ne devine pas le séparateur décimal). Conséquences :
  - pas de somme possible sur cette simu ;
  - la vue combinée passe `metric_value` en texte **pour toutes les simus** ;
  - **`metric_value` devient une « dimension »** : `distinct_values` accepte d'en envoyer les valeurs au LLM, ce qui est contraire à la règle de confidentialité.
- **Type déduit d'un échantillon** : un CSV dont les premières lignes ne contiennent que des entiers (`0`), puis des décimales (`1.5`), donne `metric_value` en BIGINT. Conséquences :
  - les décimales sont **arrondies sans erreur** (somme de 100 000 au lieu de 75 000 dans le test) ;
  - la colonne est, elle aussi, traitée comme une dimension.

  Nos CSV factices écrivent `0.0`, d'où l'absence du problème ailleurs.

### Blocs de texte (04/12)
**Décisions (validées par l'utilisatrice)**
- Contenu en **Markdown restreint** : titres `#` à `###`, paragraphes (ligne vide), sauts de ligne, listes `-` / `*` et `1.`, `**gras**`, `*italique*` et `` `code` ``. Le texte n'est jamais interprété comme du HTML : il ne passe que par des nœuds texte de React. Le HTML, les liens et les images restent affichés tels quels, en texte : rien ne s'ouvre depuis un contenu qui peut venir du LLM.
- Pas de titre séparé : l'en-tête du bloc affiche la première ligne du texte, sans marques (« Text » si le texte est vide).
- **Nommage** : un outil ou une action qui vaut pour tout bloc porte « block », un outil propre aux graphes porte « chart ». `move_chart` et `resize_chart` deviennent **`move_block`** et **`resize_block`** (descriptions, messages d'erreur et libellés de la discussion adaptés). `add_chart` et `update_chart` ne changent pas ; `remove_block` existait déjà. Dans l'interface, le menu ⋯ dit « block » (« Place beside the previous block », « Width of this block »).
- Pas d'essai contre Qwen ou Claude (budget) : outils vérifiés par le test Node.

**Fait**
- État (`state.ts`) : `TextBlock = {id, kind: "text", text}`, `Block = ChartBlock | TextBlock` ; `MAX_TEXT` = 10 000 caractères ; une rangée créée pour un texte mesure 200 px (`LAYOUT.defaultTextHeight`). Numéro de version de l'état inchangé : rien n'est enregistré, donc rien à migrer.
- Actions (`actions.ts`) : `add_text {tabId, text, beside?}` (texte vide permis : bloc qui vient d'être créé dans l'interface) et `update_text {blockId, text}`. `update_chart` sur un texte, ou `update_text` sur un graphe, est refusé avec un message lisible. `remove_block`, `resize_row` et `move_block` ne dépendent pas du type de bloc. L'ajout d'un graphe ou d'un texte passe par une même fonction (`addBlock`).
- Interface :
  - `TextBlock.tsx` : même en-tête que les graphes (poignée ⠿, menu ⋯, ×) et un bouton ✎. Édition au double-clic ou par ✎ ; Ctrl+Entrée ou un clic hors du champ enregistre, Échap annule. Un texte vide s'ouvre directement en édition.
  - `markdown.tsx` : rendu du Markdown restreint ; la mise en forme en ligne de `ChatPanel.tsx` y est déplacée (composant `Inline`), avec l'italique en plus.
  - Bouton **« + Text »** à droite de la barre d'onglets : ajoute un texte vide à l'onglet courant (crée un onglet s'il n'y en a aucun). Messages de la zone centrale mis à jour.
  - `TabView.tsx` : un graphe ou un texte selon `kind`, avec les mêmes poignées, le même menu et le même glisser-déposer.
- Assistant :
  - nouveaux outils `add_text {tab_id, text, beside_block_id?}` et `update_text {block_id, text}` (texte non vide, 10 000 caractères au plus, remplacé en entier) ;
  - `get_dashboard` donne `kind` pour chaque bloc ; pour un texte, sa longueur et ses 300 premiers caractères (pour ne pas renvoyer tout le texte à chaque appel) ;
  - `update_chart` sur un texte renvoie vers `update_text`, et inversement ;
  - prompt : n'ajouter un texte que si l'utilisatrice le demande, décrire ce que montrent les graphes et non leurs valeurs ; agencement des blocs avec `move_block` et `resize_block` ;
  - libellés : « Added a text to "…" », « Changed a text », « Removed a block », « Moved a block… », « Resized a block… ».

**Vérifié (04/12)**
- `npm run typecheck` et `npm run lint` sans erreur.
- Test Node des actions et des outils (hôte d'outils minimal, sans DuckDB), **40 vérifications** : ajout (rangée de 200 px, texte vide, à côté d'un graphe, graphe à côté d'un texte, rangée pleine refusée), contrôles de `parseAction` (longueur, type), `update_text`, refus croisés `update_text` / `update_chart` avec état inchangé, déplacements dans un onglet et entre onglets, taille, suppression ; outils `add_text`, `update_text`, `get_dashboard` (texte coupé à 300 caractères), `move_block`, `resize_block`, `remove_block` ; anciens noms absents ; libellés.
- Anciens tests relancés avec les nouveaux noms : agencement 38 (libellés « block » adaptés), écriture 38, lecture 31, onglets 14, plan B 61, expressions 52, boucle 22.
- Navigateur (captures) : « + Text » sans onglet (onglet créé, éditeur ouvert) ; rendu des titres, listes, gras, italique et code ; `<b>` et lien affichés en texte (aucun élément `b` ni `a` dans la page) ; Échap n'enregistre pas ; modification enregistrée en quittant le champ ; texte glissé à droite d'un graphe (événements `DragEvent` simulés) ; agencement et texte conservés après rechargement de la page ; « Move to its own row » du menu ⋯.

**Problèmes connus**
- Le menu ⋯ d'un bloc très étroit (fenêtre de 800 px, deux blocs côte à côte) est rogné à gauche par le cadre du bloc. Déjà le cas pour les graphes.
- ~~Un texte qui quitte une paire garde la hauteur de la rangée (500 px à côté d'un graphe)~~ : corrigé en 0.2.1 (hauteur automatique, voir plus bas).
- Un texte vide s'ouvre en édition à chaque affichage (par exemple après un rechargement).

**Rejoué contre Qwen (Thoth), dans le backend de dev en mémoire (04/12)**
- Script hors dépôt : il lance le backend (`ApiServer`) sur `data/fake` avec le fournisseur de `.env.local`, envoie les demandes l'une après l'autre, puis affiche les actions, les réponses et le tableau de bord (graphes et textes). Avec `LOG_ACTIONS=1`, il affiche aussi les arguments de chaque action.
- 8 demandes enchaînées : la démo, un titre et une phrase au-dessus du graphe de la France, ce texte à gauche du graphe avec 30 % de la largeur, une liste des filtres ajoutée au texte, le graphe de l'Allemagne à 350 px, un onglet « Notes » avec un texte puis le texte de la France déplacé dessous, suppression de ce texte, le graphe de l'Espagne en barres. **133 s en tout, 1 appel refusé (corrigé par le modèle), aucune erreur bloquante.**
- Qwen utilise bien `add_text`, `update_text` (texte complet, Markdown correct : titre, gras, liste, code), `move_block`, `resize_block` (`split` 30, hauteur 350) et `remove_block`. Démo en 39 s ; les demandes simples de texte et d'agencement prennent de 4 à 15 s.
- **Deux défauts de placement :**
  - « Au-dessus du graphe » : `add_text` ajoute toujours en bas, et il faut un `move_block` de plus. Au premier essai, le modèle a enchaîné 13 `move_block` (48 s) avant d'arriver au bon résultat ; au second essai, 2 appels suffisaient (10 s).
  - « Sous le premier texte » : le modèle passe `before_row_id` = la rangée de ce texte, ce qui place le bloc **au-dessus**, puis il annonce l'avoir mis dessous. Reproduit aux deux essais.

**Corrigé : placement au-dessus / en dessous (04/12)**
- Actions : `move_block` accepte `after` (rangée) en plus de `before` ; `add_chart` et `add_text` acceptent `before` ou `after` pour créer leur rangée juste au-dessus ou juste en dessous d'une rangée de l'onglet (type `Placement` : au plus un de `beside`, `before`, `after`). Un bloc déplacé `after` sa propre rangée reste en place ; un bloc qui quitte une paire avec `after` = sa rangée passe juste en dessous.
- Outils : `after_row_id` pour `move_block`, et `before_row_id` / `after_row_id` pour `add_chart` et `add_text`. Descriptions et prompt : « au-dessus de X » = `before_row_id` de la rangée de X, « sous X » = `after_row_id` ; un titre au-dessus d'un graphe se crée en un appel. Libellé : « Moved a block to its own row (below a row) ».
- L'interface ne change pas (elle utilise toujours `before`).
- Vérifié :
  - test Node des blocs de texte : **57 vérifications** (17 de plus : ajout au-dessus, en dessous et après la dernière rangée, refus de deux placements et d'une rangée d'un autre onglet, déplacement `after` dans l'onglet, sur sa propre rangée, depuis une paire, vers un autre onglet ; outils et libellé) ;
  - anciens tests : agencement 38 (message de refus attendu adapté), écriture 38, lecture 31, onglets 14, plan B 61, expressions 52, boucle 22 ;
  - **contre Qwen, deux passes** des demandes « titre au-dessus du graphe », « texte sous le graphe » et « déplacer le texte sous le premier texte de Notes » : bon placement à chaque fois, **en un seul appel** (`add_text` avec `before` ou `after`, `move_block` avec `after`), 32 s par passe, démo réduite comprise. Un appel refusé dans la première passe (`row_id` inventé), corrigé aussitôt par le modèle.

**Version 0.2.0 (04/12, 13 h 32)** : blocs de texte et placement au-dessus / en dessous. `package.json` → `release/Dashboard RTE-0.2.0-win.zip` (190 Mo), à tester à la main par l'utilisatrice.
- Documents du client mis à jour :
  - mode d'emploi : blocs de texte (bouton « + Text », édition, mise en forme possible), agencement commun aux graphes et aux textes, exemple de demande, début des textes envoyé au LLM, limites, et nouvelle section « Versions » ;
  - visite guidée : étape 7 « Textes » (à la main) et étape 14 « Textes par l'assistant », soit 18 étapes ;
  - architecture : blocs de texte, une quinzaine d'outils, et le début des textes (300 caractères par bloc) ajouté au tableau de ce qui est envoyé au LLM ;
  - comparatif : textes testés avec Qwen seulement.
- Vérifié : dossier `Documentation` du zip avec les documents du jour, démarrage de l'exe (capture : bouton « + Text » et nouveau message de la zone centrale). L'assistant n'a pas été rejoué dans l'exe : il l'a été contre Qwen dans le backend de dev (voir plus haut).
- CSV (04/12, après l'empaquetage) : le mode d'emploi décrit le format de CSV testé et conseille le Parquet pour les gros fichiers. Ses limites disent seulement qu'un CSV d'une autre structure peut être mal lu, et que l'assistant peut alors lire `metric_value`, sans détailler les défauts observés (liste non exhaustive, décision de l'utilisatrice). Une phrase dans la section sécurité de l'architecture y renvoie. **Le zip n'est pas encore reconstruit avec ces changements** : il le sera après la visite guidée de l'utilisatrice.

### Retours de la visite guidée de la 0.2.0 (04/12)
**Retours de l'utilisatrice et décisions**
- Étape 3 : « Les dates sont affichées telles qu'elles sont dans le fichier » n'est pas vérifiable par le client, qui ne connaît pas les fichiers. La visite demande maintenant de trier par `view_date` en cliquant sur l'en-tête : le premier clic trie du plus récent au plus ancien (première ligne **07/01/2026 23:00:00**), le second dans l'autre sens (**01/01/2026 00:00:00**). Ordre des clics vérifié dans le navigateur.
- Étape 6 : un bloc plus haut que la fenêtre était difficile à réduire (il fallait faire défiler jusqu'à son bord bas, puis tirer par petits bouts).
- Étape 12 : sur la heatmap date × heure, l'infobulle ne s'affiche pas sur les cases de 10 h à 23 h. **Défaut de Perspective, contourné dans le prompt** (voir ci-dessous). D'abord laissé tel quel (petit défaut d'affichage pour un POC), puis contourné : le client suit la visite, où la heatmap figure, et sur une heatmap l'infobulle est le seul moyen de lire une valeur. Reproduit dans le navigateur : les données sont correctes et toutes les cases sont dessinées. Avec l'heure en texte sur deux chiffres (`lpad(CAST(hour(view_date) AS VARCHAR), 2, '0')`), l'infobulle fonctionne à toutes les heures. Le défaut tient donc à l'axe vertical numérique du plugin Heatmap de `viewer-charts`. Noté dans les limites du mode d'emploi.
- Étape 14 : « un court texte » gardait la hauteur par défaut (200 px), et la rangée ne descendait pas sous 150 px à la main. Décision : un texte prend automatiquement la hauteur de son contenu, sauf s'il a été redimensionné.
- Question de l'utilisatrice : les colonnes calculées donnent-elles à l'assistant un accès indirect à `metric_value` ? **Non** : aucun outil ne renvoie les valeurs d'une colonne calculée. `distinct_values` ne prend que les colonnes de la table et refuse les mesures, l'essai à blanc ne lit aucune donnée, et `get_dashboard` ne renvoie que la configuration. **Mais une fuite indirecte, faible, a été trouvée en cherchant** (voir ci-dessous).

**Corrigé : fuite par l'avertissement de mélange**
- L'avertissement compte les valeurs des autres colonnes de dimension sous les filtres `==` et `in` du graphe. Un filtre sur `metric_value` (`==` est permis sur un nombre) était pris en compte. L'avertissement apparaissait donc ou non selon qu'il existe des lignes avec cette valeur : une réponse oui ou non sur les mesures, à chaque appel.
- Correction : les filtres sur une colonne de mesure sont ignorés par ce contrôle.
- Vérifié (test Node, 3 vérifications) : avertissement identique avec un filtre sur une valeur existante et sur une valeur absente. Sans le correctif, le même test échoue (l'avertissement disparaît avec la valeur absente).

**Fait : hauteur automatique des textes**
- État : `Row.height` vaut `number | null` ; `null` = la rangée prend la hauteur de son contenu, **seulement pour une rangée de textes**. Numéro de version de l'état inchangé (rien n'est enregistré).
- Actions :
  - `add_text` crée une rangée automatique ; un texte qui quitte une paire (dans l'onglet ou vers un autre) aussi ;
  - `resize_row` accepte `height: null` pour une rangée de textes, et refuse sinon. Hauteur minimale de 50 px pour une rangée de textes (`LAYOUT.minTextHeight`), 150 px dès qu'il y a un graphe ;
  - après chaque action, une passe (`fixHeights`) garde les hauteurs cohérentes : un graphe qui rejoint une rangée automatique lui donne 500 px (ou au moins 150 px), et une rangée qui perd son graphe et ne contient plus que des textes redevient automatique. Une hauteur réglée à la main pendant que le graphe était là est alors perdue (choix assumé).
- Assistant : `resize_block` accepte `height: "auto"` ; `get_dashboard` affiche `"auto"`. Prompt : ne pas redimensionner un texte sans demande.
- Interface :
  - rangée automatique sans hauteur fixe ; l'éditeur s'agrandit avec le texte (8 lignes au moins) ;
  - le bord bas part de la hauteur affichée ;
  - menu ⋯ : **Fit to content** (rangée de textes à hauteur fixe), et champ de hauteur vide (« auto ») pour une rangée automatique.

**Fait : réduire un bloc très haut**
- En tirant le bord bas contre le haut de la zone des onglets, le bloc continue de rétrécir et la page remonte (comme elle descend déjà quand on agrandit contre le bas).
- Menu ⋯ : **Fit to window height**, qui donne au bloc la hauteur visible de la zone des onglets et fait défiler jusqu'à lui.

**Vérifié (04/12)**
- `npm run typecheck` et `npm run lint` sans erreur.
- Test Node de la hauteur automatique, **22 vérifications** : texte créé en automatique ; graphe à côté (500 px), puis départ du graphe (le texte redevient automatique) ; départ d'un texte d'une paire, dans l'onglet et vers un autre onglet ; suppression du graphe d'une paire ; hauteur fixe de 60 px pour un texte, relevée à 150 px quand un graphe arrive ; refus de 60 px et de l'automatique pour une rangée avec graphe ; outils `resize_block` (`80`, `"auto"`, refus), `get_dashboard` et libellé.
- Anciens tests : blocs de texte 57 (deux vérifications adaptées : un texte est créé en automatique), agencement 38, écriture 38, lecture 31, onglets 14, plan B 61, expressions 52, boucle 22.
- Navigateur :
  - un texte d'une ligne mesure 78 px, en-tête compris, et un texte avec titre et liste 153 px ;
  - l'éditeur s'agrandit en modification, et Échap revient au texte ;
  - réduction d'un graphe de 2 000 px en un seul glisser vers le haut (événements simulés) : la page remonte, et la hauteur finale est enregistrée ;
  - **Fit to window height** : le graphe remplit la zone des onglets et s'y place en haut ;
  - **Fit to content** : un texte de 300 px revient à 78 px.
- Non rejoué contre Qwen ou Claude (outils vérifiés par le test Node).

**Contournement : axe vertical d'une heatmap en texte**
- Consigne du prompt (règle générique, pas une règle métier) : l'axe Y d'une heatmap (`split_by`) porte des valeurs en texte de même longueur, jamais des nombres. Exemple donné : `lpad(CAST(hour("view_date") AS VARCHAR), 2, '0')` (« 00 » à « 23 », dans l'ordre).
- Les heatmaps faites à la main dans le viewer ne sont pas couvertes : la limite reste dans le mode d'emploi, avec l'expression à utiliser.
- Vérifié contre Qwen (deux passes, sans refus) :
  - date × heure de la France : l'expression enregistrée est `lpad(CAST("hour"(view_date) AS VARCHAR), 2, '0')`, en 15 s ;
  - jour de la semaine × heure de l'Allemagne : heures « 00 à 23 » annoncées dans la réponse.
  - Le modèle signale l'avertissement `scenario_id` et propose de filtrer, sans le faire lui-même (scénario 0 appliqué quand la demande le précise).
- Vérifié dans le navigateur, sur la même heatmap (avant la consigne) : avec l'heure en texte, l'infobulle s'affiche à toutes les heures.

**Version 0.2.1** : `package.json` (0.2.1) et section « Versions » du mode d'emploi. Documents du client mis à jour : étapes 3, 6 et 7 de la visite, agencement et limites du mode d'emploi, sécurité de l'architecture. `release/Dashboard RTE-0.2.1-win.zip` (190 Mo, 04/12, 15 h 25), avec ces documents et les changements CSV du mode d'emploi. Vérifié : dossier `Documentation` à jour dans le zip, démarrage de l'exe décompressé (capture : bouton « + Text », assistant non configuré). L'assistant n'a pas été rejoué dans l'exe : il l'a été contre Qwen dans le backend de dev.

### Document d'architecture refait (04/12)
- Retour du client : le document ne montrait pas les technologies. `docs/ARCHITECTURE.md` est réécrit pour un public technique (développeurs compris) : pile technique avec versions, deux processus et deux canaux WebSocket, **justification de chaque choix** d'après les mesures (DuckDB natif, Perspective en serveur virtuel et handler hybride, Electron, React/TypeScript/Vite, WebSocket sur 127.0.0.1, boucle de tool calling maison, état JSON et actions typées) avec les alternatives écartées et les contreparties, organisation du code, parcours d'un graphe et d'une demande, 17 outils et contrôles, sécurité (le tableau de ce qui est envoyé au LLM est conservé), points d'attention techniques.
- Schéma refait avec les technologies et versions : source `docs/ARCHITECTURE.svg`, rendu en PNG (2 800 × 2 500) par `npx electron scripts/render-diagram.mjs docs/ARCHITECTURE.svg docs/ARCHITECTURE.png`.
- Le titre de section « Sécurité et confidentialité », cité par le mode d'emploi et le comparatif, est conservé.
- Question du client : « utilisez-vous un serveur MCP ? ». Non : paragraphe « Pourquoi pas de serveur MCP » ajouté en section 4.6 (tool calling direct, outils dans la même application ; MCP utile pour piloter les tableaux de bord depuis un autre assistant ou accéder à d'autres sources).
- `release/Dashboard RTE-0.2.1-win.zip` reconstruit (190 Mo, 04/12, 16 h 55) : seuls les documents d'architecture changent. Vérifié : `Documentation/ARCHITECTURE.md` (avec le paragraphe MCP) et le nouveau PNG dans le zip, démarrage de l'exe décompressé (capture).

### Sessions enregistrées (04/12, version 0.3.0)
**Besoin et décisions (questions-réponses avec l'utilisatrice)**
- Demande du client, prioritaire pour la démo du **vendredi 11/12** : enregistrer des sessions et les partager entre plusieurs personnes.
- Contenu d'une session : onglets et blocs (graphes, textes, agencement) et simulations ouvertes. **Pas** la conversation de l'assistant, ni les réglages du fournisseur LLM.
- Partage par **fichier** (`.rtedash`, JSON lisible), échangé comme n'importe quel fichier. Pas de bibliothèque partagée ni de serveur. Chacun travaille sur sa copie locale : pas de modification concurrente à gérer.
- Chacun a sa propre copie des données, et c'est aux utilisateurs de transmettre les dossiers de simulation avec la session. La session est enregistrée par défaut dans la racine de données, à côté des simulations ; **à l'ouverture, le dossier du fichier devient la racine**, et les simulations sont rouvertes par leur nom. Aucun chemin local dans le fichier.
- Simulation absente à l'ouverture : on ouvre quand même, et ses graphes affichent « Unknown table ». La correspondance « Simu 1 → Simu 3 » (session utilisée comme modèle) est une évolution possible.
- Métadonnées : nom (= nom du fichier), description facultative, date. Pas d'auteur.
- Sécurité : une session reçue est une donnée non fiable ; les colonnes calculées passent par la liste blanche de l'assistant.
- Menu « Session » (New, Open..., Save, Save as...), dialogues natifs (le chemin ne vient jamais de l'interface). Ouvrir **remplace** le tableau de bord, avec une alerte s'il n'est pas enregistré. L'assistant ne peut ni enregistrer ni ouvrir de session.
- La visite guidée et le mode d'emploi sont mis à jour à chaque fonctionnalité ; le zip n'est reconstruit que sur demande.

**Fait**
- `src/shared/session.ts` : format `{format: "dashboard-rte-session", version: 1, name, description, savedAt, appVersion, folders, state: {tabs, activeTabId}}`. `parseSessionFile` contrôle tout le fichier :
  - 5 Mo au plus, format et version ;
  - noms de dossiers avec les règles de `openFolder` ;
  - 100 onglets, 200 rangées par onglet, 1 ou 2 blocs par rangée ;
  - hauteurs, largeurs et partages dans les limites de `LAYOUT`, hauteur automatique réservée aux rangées de textes ;
  - textes de 10 000 caractères au plus ; configuration de graphe contrôlée comme dans `parseAction`.

  Il **reconstruit l'état** à partir des seules valeurs contrôlées, avec de **nouveaux identifiants**. Sinon, une session rouverte garderait les identifiants et la révision du graphe affiché, et le viewer ne serait pas reconstruit.
- `src/backend/session.ts` (`SessionManager`) :
  - **Save** :
    - dialogue ouvert dans la racine (ou dans le dossier de la session) ;
    - nom de fichier nettoyé des caractères refusés par Windows, extension ajoutée si besoin ;
    - écriture dans un fichier temporaire, puis renommage ;
    - le résultat signale un enregistrement **hors de la racine** : l'interface prévient alors qu'à l'ouverture, ce dossier deviendra la racine.
  - **Open** :
    - alerte s'il y a des modifications non enregistrées ;
    - lecture et contrôle complets **avant tout changement** : un fichier refusé ne change ni la racine ni l'état ;
    - nouvelle racine = dossier du fichier (même mécanisme que « Change... », nouvelle instance DuckDB) ;
    - dossiers rouverts par leur nom, dossiers absents signalés ;
    - colonnes calculées contrôlées (`checkSessionExpressions`) avec le schéma de la table si elle est ouverte, sans contrôle des noms de colonnes sinon (une référence de colonne est sans danger : ce sont les fonctions et les sous-requêtes qui comptent). Une expression refusée est retirée, ainsi que ses mentions dans `columns`, `group_by`, `split_by`, `filter`, `sort`, `aggregates` et `columns_config`. Le nom d'une expression ne peut contenir ni guillemet, ni barre oblique inverse, ni caractère de contrôle ;
    - conversation de l'assistant remise à zéro.
  - **New** : alerte s'il y a des modifications non enregistrées ; tableau de bord vide, racine et dossiers inchangés.
  - **Modifications non enregistrées** : comparaison des onglets avec ceux du dernier enregistrement, sans les révisions. Changer d'onglet n'est pas une modification, la reconstruction d'un viewer non plus.
- `server.ts` : `changeDataRoot` est découpé en un dialogue et `switchRoot(root)`, que l'ouverture de session réutilise. Nouvelles options `sessionDialogs` et `appVersion` ; nouvelle méthode `Backend.sessionDirty()`.
- `/api` : méthodes `getSession`, `saveSession`, `openSession`, `newSession`, et événement `session` (`{name, description, file, dirty, available}`). `file` est le nom du fichier seul, jamais son chemin.
- Electron (`main.ts`) : `showSaveDialog` et `showOpenDialog` filtrés sur `.rtedash`. Alerte (`showMessageBox`) avant Open et New, et **à la fermeture de la fenêtre**, si le tableau de bord n'est pas enregistré.
- Interface (`SessionBar.tsx`, en haut du panneau Sources) :
  - menu **Session ▾** ;
  - formulaire nom et description pour **Save as...** ;
  - nom de la session, suivi de `•` s'il y a des modifications ;
  - message après une ouverture (simulations introuvables, colonnes calculées retirées) ou après un enregistrement hors de la racine.

  Le menu est absent quand les sessions ne sont pas disponibles (dev dans un navigateur).
- Version **0.3.0** (`package.json`). Documents :
  - mode d'emploi : « Enregistrer et partager une session », limites, versions ;
  - visite guidée : partie C, étape 19 ;
  - architecture : état JSON, organisation du code, sécurité.

  Zip non reconstruit.

**Vérifié (04/12)**
- `npm run typecheck` et `npm run lint` sans erreur.
- Test Node (backend complet avec dialogues simulés, piloté par `/api` comme l'interface), **58 vérifications** :
  - **enregistrement** :
    - annulation ;
    - dialogue ouvert dans la racine, avec un nom nettoyé ;
    - extension ajoutée ; nom de session = nom du fichier ; description ;
    - contenu du fichier : format, dossiers dans l'ordre, **aucun chemin local**, ni fournisseur ni conversation ;
    - pas de fichier temporaire restant ;
    - **Save** sans dialogue, dans le même fichier ;
  - **modifications** : changer d'onglet ne compte pas, renommer compte, une révision seule ne compte pas ;
  - **New** : refus de l'alerte sans effet ; puis tableau de bord vide, dossiers toujours ouverts ; pas d'alerte sans modification ;
  - **ouverture chez un « collègue »** qui n'a que `Simu 1` :
    - alerte refusée sans effet ;
    - racine = dossier du fichier (nouvelle instance) ;
    - `Simu 2` signalée absente ;
    - onglets, titres, onglet actif, graphe, expression et texte restaurés, avec de nouveaux identifiants ;
    - table combinée recréée avec une seule simu ;
    - expression interdite retirée même quand sa table manque, et retirée des colonnes ;
    - conversation vide ;
  - **13 fichiers refusés** sans rien changer : pas du JSON, autre format, version future, dossier avec `..`, avec un séparateur ou en chemin absolu, hauteur hors limites, trois blocs par rangée, type de bloc inconnu, texte trop long, configuration invalide, hauteur automatique avec un graphe, fichier de plus de 5 Mo ;
  - **expressions hostiles** (`read_text`, `getenv`, sous-requête, commentaire `--` suivi d'un `UNION`, colonne inexistante avec la table ouverte, nom avec guillemet) : retirées, et leurs mentions nettoyées. Les expressions acceptées, dont un nom avec parenthèses et apostrophe, sont stockées sous leur forme canonique et **fonctionnent dans une vraie vue Perspective** ;
  - enregistrement hors de la racine signalé ;
  - sans dialogues (dev dans un navigateur) : sessions indisponibles et ouverture refusée.
- Non-régression : « Change... » (choix et annulation), et refus d'une expression de l'assistant.
- Navigateur (backend de test avec dialogues simulés, interface construite) :
  - graphe sur « All simus », **Save** → formulaire, nom affiché ;
  - rechargement de la page sans `•` ;
  - modification dans le viewer → `•` ;
  - **Save** sans dialogue → plus de `•` ;
  - ouverture chez le « collègue » : racine changée, graphe affiché avec `Simu 1` seule, message « Simu 2 introuvable », pas de `•`, aucune erreur dans la console.
- Electron : l'application démarre, mais la capture de test échoue de nouveau (`UnknownVizError`, problème de session Windows déjà vu à l'étape 8). **Les dialogues natifs (enregistrer, ouvrir, alertes, fermeture) n'ont pas été vus : à essayer à la main avec `npm run dev:electron`.**
- Assistant non rejoué : il n'a pas d'outil de session, et il voit le tableau de bord ouvert par `get_dashboard`, comme avant.

**Problèmes connus**
- Une colonne calculée faite à la main avec une fonction hors de la liste blanche est retirée à la réouverture, même dans sa propre session (le message le signale).
- ~~La description ne se modifie qu'avec **Save as...**~~ : modifiable sous le nom de la session depuis le 07/12 (voir plus bas).

**Retours du test de l'utilisatrice (07/12) et corrections**
- Chargement d'une session incomplète : conforme. Enregistrement : le `•` disparaît bien.
- **Corrigé : `•` affiché dès l'ouverture d'une session, sans modification.** Après `restore()`, le viewer complète la configuration enregistrée avec ses valeurs par défaut (16 clés au lieu de 7 à 9 dans le fichier d'exemple) et l'émet par `perspective-config-update`. L'interface la renvoyait comme une modification. Désormais :
  - `ChartBlock` ignore les événements tant que `restore()` n'est pas fini, puis lit `viewer.save()` et l'envoie une fois en `update_chart` avec **`baseline: true`** (accepté seulement avec `origin: "ui"` et sans changement de table) ;
  - le backend (`ApiServer.dispatch`) met alors à jour la **référence enregistrée** du graphe (`SessionManager.rebase`), mais seulement si elle a encore la configuration qu'avait le graphe : une normalisation après une vraie modification ne l'efface pas. Si l'action est refusée (révision périmée), la référence est rétablie.
  - Effet de bord utile : un onglet affiché pour la première fois après l'ouverture (ses viewers se créent à ce moment-là) ne crée pas de `•` non plus.
- **Description** accessible et modifiable : lien **▸ Description** sous le nom de la session et sous le message de chargement, qui affiche ou cache un champ (première ligne visible quand il est caché). Validation en quittant le champ, Échap annule. Nouvelle méthode `/api` `setSessionDescription`. La description fait partie de la session : la modifier allume le `•`, revenir au texte enregistré l'éteint.
- **Save as en une étape** : plus de formulaire, la fenêtre de Windows s'ouvre directement (nom proposé : celui de la session, ou « Session »). `saveSession` ne prend plus que `saveAs`.
- **Ctrl+S** (Save) et **Ctrl+Maj+S** (Save as), écoutés en phase de capture sur la fenêtre (avant les viewers et les éditeurs) ; raccourcis affichés dans le menu. Le champ en cours de modification (texte, description) perd d'abord le focus : sa validation part avant l'enregistrement, sur le même canal.
- Vérifié :
  - `npm run typecheck` et `npm run lint` sans erreur ;
  - test Node des sessions : **69 vérifications** (11 de plus : description, refus d'une description trop longue, `•` allumé puis éteint, description dans le fichier ; `baseline` sans `•`, vraie modification puis `baseline` toujours avec `•`, retour à la configuration enregistrée, `baseline` refusée sans effet sur la référence) ;
  - navigateur, avec le vrai viewer (`Démo sessions.rtedash`) : pas de `•` après l'ouverture ni après l'affichage de l'onglet Allemagne, les 4 configurations étant bien normalisées dans l'état ; description modifiée puis Ctrl+S pendant la saisie : enregistrée dans le fichier, `•` éteint ; Ctrl+S pendant la modification d'un bloc de texte : texte validé et enregistré ; Ctrl+Maj+S : fenêtre d'enregistrement proposée avec `Démo sessions.rtedash` dans le dossier de la session ;
  - Electron : la capture de test (`DASHBOARD_SCREENSHOT`) **fonctionne de nouveau** (menu Session et lien Description visibles). Les fenêtres natives (enregistrer, ouvrir, alertes) ont été essayées à la main par l'utilisatrice avant ces corrections ; la version corrigée est approuvée et fusionnée dans `main` (07/12, `b7d9523`).
- Fichier d'exemple pour les tests : `data/fake/Démo sessions.rtedash` (hors dépôt, `data/` est ignoré) : deux onglets, un texte, deux graphes côte à côte, une heatmap avec colonnes calculées.
- Limite : Ctrl+S dans les 300 ms qui suivent une modification dans un viewer (délai d'envoi de sa configuration) enregistre l'état d'avant cette modification ; le `•` reste alors affiché.


### Préparation de la démo du 11/12 : données de volume réalistes, essais du rapport, colonnes calculées exécutées (07/12)
- **Besoin** : démo devant la branche DIA² de RTE, sur le jeu de volume ; la cliente veut voir si l'assistant refait les graphes d'un rapport HTML d'étude (R Markdown sur des sorties Antares, 59 graphes Plotly et 11 tableaux, hors dépôt).
- **Analyse du rapport** (script Node hors dépôt qui lit les widgets `htmlwidgets` : titres, axes, types de traces, empilement) : environ 45 graphes faisables avec nos outils (barres empilées par pays ou filière, profils par mois ou heure, saisons par `CASE`, heatmaps mois × heure, séries, aires empilées) ; impossibles sans fonctions de fenêtre : monotones, épisodes par durée, quantiles ; absents de nos données : capacités installées, H2, modulation nucléaire. Les échanges existent (`FLOW_LIN`, `xx_fr_link`) mais seulement dans les petites vues d'une semaine.
- **Générateur de volume** (`scripts/gen-volume-data.ts`) réécrit : avant, du bruit (hash) avec un profil journalier, prix jusqu'à 500 000, 15 % de séries nulles, sans saisons. Désormais des valeurs en MW d'allure plausible : paramètres par pays (consommation moyenne, parts des filières, probabilités de défaillance et d'écrêtement, prix de base), saisons, week-ends, pointes de 9 h et 19 h, solaire selon la durée du jour, vent sur plusieurs jours, défaillance quelques soirs d'hiver (épisodes de 1 à 9 h), écrêtement les midis de printemps, prix à 3 000 €/MWh en défaillance et sous 1 €/MWh en écrêtement. Les scénarios sont des années climatiques communes aux deux simus ; la Simu 2 est plus renouvelable (`SIMU_2` : nucléaire × 0,85, solaire × 1,4, éolien × 1,3, défaillance × 1,6). Filières nommées comme dans les petites vues (17 de production, 8 de consommation).
  - Vérifié sur 46 M lignes (8 scénarios) : consommation France de 37 GW (juillet) à 57 GW (janvier), défaillance de décembre à mars seulement (France : 17 h par an en Simu 1, 32 h en Simu 2), prix moyen France 69 €/MWh, solaire nul la nuit, nucléaire France 269 TWh (229 en Simu 2).
  - 2,24 octets par ligne (meilleure compression qu'avant) : `--big-gb=14.7` donne 7,05 milliards de lignes par simu, proche des 6,75 milliards d'avant. Environ 1,1 M lignes/s. Généré dans `C:\rte-volume-v2`, l'ancien `C:\rte-volume` est gardé jusqu'à vérification.
- **Essais avec Qwen 3.6** (jeu d'essai `C:\rte-volume-test`, configuration de lancement `dev-volume-test`) :
  - production mensuelle France par filière : bonne forme, mais **moyenne de MW** appelée TWh ; corrigé après une consigne (somme / 10⁶ / nombre de scénarios). Règle à donner au LLM (description des données ou bibliothèque de graphes) ;
  - profil LOLD mensuel et heatmap UNSP_ENRG mois × heure : réussis au premier essai ;
  - **images refusées par notre serveur Qwen** (`At most 0 image(s) may be provided in one prompt`) : vision désactivée dans sa configuration.
- **Défaut corrigé : erreur d'exécution d'une colonne calculée non détectée.** Qwen a écrit `regexp_extract(breakdown_properties, '(?<=fe_type,)[^)]+')` : RE2 (DuckDB) ne gère pas `(?<=`. La liste blanche, `validate` et l'essai à blanc (`tableDescribe` = `DESCRIBE`, rien n'est lu) l'acceptaient ; l'assistant annonçait un succès et le graphe affichait l'erreur. Désormais `check()` (`chartSpec.ts`) exécute chaque colonne calculée sur les 100 premières lignes de la table (`SourceRegistry.runExpressions`, connexion courte, valeurs jetées, 10 s au plus ; au-delà, contrôle non concluant, accepté). Limite : une erreur qui dépend d'une valeur plus loin dans le fichier n'est pas vue.
  - Vérifié : typecheck et lint sans erreur ; navigateur avec Qwen, en imposant l'expression fautive : refus « computed column "technology" fails when DuckDB reads the data: Invalid Input Error: invalid perl operator: (?< », puis Qwen se corrige seul (`regexp_extract(breakdown_properties, 'fe_type,([^)]+)')`, sans le groupe 1 : légende « fe_type,nuclear ») et le graphe s'affiche, en TWh corrects (environ 40 TWh par mois).

### 0.4.0 : annuler / rétablir, aperçu des modifications de l'assistant (07/12)
- **Besoin** (démo du 11/12) : annuler et rétablir toutes les modifications, y compris celles faites à la main dans un viewer ; montrer les modifications de l'assistant comme un aperçu à valider ou rejeter, les demandes suivantes affinant cet aperçu.
- **Conception** (proposée puis approuvée par l'utilisatrice, avec les choix recommandés) :
  - historique dans `AppStateStore` : des **états entiers** (les actions sont pures et partagent les parties inchangées, donc une étape coûte peu), 100 étapes au plus. Pas d'étape pour `select_tab` ni pour une `baseline` (normalisation du viewer), qui ne vident pas non plus la pile de rétablissement ;
  - regroupements : les changements d'un même viewer à moins de 1,5 s d'écart font une étape ; toutes les modifications d'un tour de l'assistant (`ChangeSource` avec le numéro du tour) aussi, sauf si une modification à la main s'intercale ;
  - **révisions** : un changement venant du viewer n'augmente pas `revision`, donc revenir à un état ancien ne referait pas `restore()`. `withRevisions` donne aux graphes dont la table ou la configuration change une révision plus haute que l'actuelle et que celle de l'état visé : le viewer est remonté, et un envoi en attente de l'ancien viewer est refusé comme périmé. Un graphe inchangé garde sa révision (pas de remontage) ;
  - une `baseline` met aussi à jour la configuration du graphe dans l'historique et dans la base de l'aperçu, avec un cache (même état → même objet) pour que la base reste retrouvable par identité ;
  - **aperçu** : la première modification de l'assistant mémorise l'état d'avant (« base ») ; les tours suivants continuent dessus. **Validate** ferme l'aperçu (les étapes restent annulables). **Reject** dépile les étapes jusqu'à la base en les mettant dans la pile de rétablissement (Ctrl+Y les rend, sans aperçu) ; si la base est sortie de l'historique, retour direct en une étape. Revenir à la base par Ctrl+Z ferme aussi l'aperçu. Les modifications à la main pendant l'aperçu en font partie : Reject les annule aussi (le bandeau le dit). Ctrl+S pendant l'aperçu enregistre ce qu'on voit ;
  - `history()` renvoie les libellés de la prochaine annulation et du prochain rétablissement, et pour l'aperçu les onglets et blocs ajoutés ou modifiés (par identifiant, révisions ignorées) et le nombre de supprimés ; diffusé par un événement `/api` `history` à chaque changement. Méthodes `getHistory`, `undo`, `redo`, `validatePreview`, `rejectPreview`, refusées pendant un tour de l'assistant ;
  - **l'assistant est prévenu** : un compteur des modifications qui ne viennent pas de lui (interface, annulation, rejet, session) ; s'il a changé depuis le message précédent, une note est ajoutée au message de l'utilisateur envoyé au modèle (« appelle get_dashboard »). Validation et rejet ajoutent une ligne à la discussion (entrée `notice`, non envoyée au modèle).
- **Interface** : boutons `↶` `↷` à droite de la barre d'onglets (infobulle : ce qui sera annulé), Ctrl+Z, Ctrl+Y et Ctrl+Maj+Z en phase de capture, ignorés dans un champ de saisie (`composedPath()[0]`, donc aussi dans l'éditeur d'expressions du viewer) ; bandeau orange `PreviewBanner` (résumé, Validate, Reject, désactivés pendant un tour) ; blocs ajoutés entourés en orange, modifiés en pointillés ; point orange après le titre des onglets concernés.
- **Vérifié** :
  - typecheck et lint sans erreur ;
  - test Node de `AppStateStore` (hors dépôt) : annuler / rétablir, `baseline` et `select_tab` sans étape, deux changements de viewer fusionnés, révision augmentée et envoi périmé refusé, un tour de l'assistant en une étape, aperçu (onglets et blocs ajoutés ou modifiés), second tour et modification à la main dans l'aperçu, rejet puis trois Ctrl+Y, retour à la base par Ctrl+Z, validation, `baseline` pendant l'aperçu puis rejet, `replace` qui vide tout : tout passe ;
  - navigateur avec Qwen (données factices) : ajout d'un graphe, Ctrl+Z puis Ctrl+Y ; demande à l'assistant → bandeau « 1 block added », bloc entouré, boutons grisés pendant le tour ; seconde demande (barres horizontales et titre) → « 2 blocks added » ; Reject → onglet d'avant, Ctrl+Y ×2 → modifications rendues sans bandeau ; changement du viewer (`restore` en Y Bar) puis Ctrl+Z → viewer reconstruit en Datagrid ; Ctrl+Z dans la zone de message → seule la saisie est annulée ; Validate → « Changes validated. » ; après un Ctrl+Z, Qwen a d'abord essayé de renommer un onglet disparu, a reçu le refus, relu le tableau de bord et s'est corrigé.
  - Electron (`npm run dev:electron`) : Ctrl+Z et Ctrl+Y fonctionnent, malgré le menu par défaut d'Electron (essai de l'utilisatrice, 07/12).
- **Retour de l'utilisatrice (07/12) et correction : trop d'étapes pour les réglages d'un viewer.** Chaque réglage à plus de 1,5 s du précédent faisait une étape, et même ouvrir ou fermer le panneau de configuration, car `viewer.save()` contient `settings` (panneau ouvert ou non). On enregistrait ainsi des états sans intérêt (un filtre en cours de saisie). Désormais :
  - `settings` n'est jamais stocké : retiré par `chartConfig` dans `ChartBlock` et par `viewerConfig` (actions et sessions reçues, donc aussi les anciennes sessions) ; un viewer reconstruit (annulation, assistant) garde son panneau ouvert (`openPanels`, mémoire de l'interface) ;
  - un **passage dans le panneau** (de l'ouverture à la fermeture) porte un identifiant (`group`, paramètre de `dispatch` à côté de l'action) : toutes ses modifications font une seule étape, sans limite de temps. Hors panneau, la règle des 1,5 s reste. Une autre action ou une annulation coupe l'étape ; annuler panneau ouvert revient à l'état d'avant son ouverture, panneau toujours ouvert ;
  - vérifié : typecheck et lint sans erreur (ESLint lancé depuis PowerShell : le lanceur `npm` de Git Bash plante parfois en fin de commande) ; test Node complété (un passage d'une minute = une étape, deux passages = deux étapes, `settings` non stocké) ; navigateur avec de vrais clics : ouvrir le panneau ne crée pas d'étape, trois clics à 2,5 s d'intervalle (dont l'ouverture d'un éditeur de colonne calculée laissé vide) puis fermeture → une seule étape, défaite par un Ctrl+Z (8 colonnes de retour, annulation suivante « add chart ») ; annulation panneau ouvert → configuration d'avant, panneau toujours ouvert.
- **Vues link et H2 sur un an** (07/12, après les réponses de la cliente) : `scripts/gen-volume-data.ts` restructuré en trois familles de séries (zones électriques, liens, zones H2) qui partagent les mêmes formules (`blocks()` : tirages aléatoires par scénario, jour et pays, soleil, défaillance, écrêtement). `view_hour_link.parquet` et `view_hour_area_h2.parquet` ne sont plus copiés des petites vues (une semaine) mais générés sur un an, avec autant de scénarios que `view_hour_big` (lu dans les métadonnées Parquet de son fichier, ou `--year-scenarios`). Calibration seulement pour un fichier manquant.
  - Liens (`ch_fr_link`, `de_fr_link`, `es_fr_link`, `fr_uk_link`, capacités de 2 800 à 4 000 MW) : `FLOW_LIN` positif du premier pays vers le second (confirmé par la cliente). La France importe à 95 % de la capacité pendant ses heures de défaillance (mêmes tirages que la vue area), exporte pendant celles du voisin, et sinon exporte surtout l'été, la nuit et à midi.
  - H2 (zones `v_me_h2_long_{euest,fr,iber}_node`, liées à de, fr et es pour la météo et la défaillance), correspondances de la cliente : électrolyse (`p2g`) qui suit le soleil, imports bateau (`gas`) un peu plus forts l'hiver, stockage long terme rempli d'avril à octobre (`H_LEV` de 9 à 91 %), centrales à H2 (`consoelec`) pendant la défaillance, prix de 59 à 109 €/MWh.
  - Vérifié : typecheck et lint ; sur un petit jeu (10 scénarios), vue area identique ligne par ligne à l'ancienne version (46 M lignes, 0 différence) ; signes (`xx_fr_link` négatif en moyenne = exports français) ; dans `C:\rte-volume`, export français moyen 1 662 MW hors défaillance, import de 3 088 MW pendant (79 512 heures-liens en Simu 1, 128 608 en Simu 2). Génération : 43 M lignes de liens et 577 M lignes H2 par simu, environ 7 min.
  - Un `Segmentation fault` de l'enveloppe `npm` est apparu une fois à la fin d'un essai, sans effet (fichiers complets, renommés après écriture) ; non reproduit en lançant `node` directement (code de sortie 0).
- **Retour de l'utilisatrice (07/12) : annuler peut prendre jusqu'à 20 s** sur le jeu de volume (graphe de tous les scénarios de `all__view_hour_big`, Allemagne seule) : le viewer est reconstruit et relance sa requête. Jugé acceptable ; noté dans les limites du mode d'emploi.
- **Retour de l'utilisatrice (07/12) et correction : l'assistant ne savait pas compter au-delà de 200 valeurs.** À la question « Combien y a-t-il de scenarii dans chacune de ces simu ? » (table combinée `all__view_hour_big`), Qwen listait `scenario_id` avec `distinct_values`, plafonné à 200 valeurs et seulement marqué « tronqué ». Désormais `distinct_values` renvoie toujours `count`, le nombre exact de valeurs distinctes, calculé dans la même requête (`count(*) OVER ()` sur le `SELECT DISTINCT`, donc une seule lecture) ; description de l'outil complétée (« use count for how many questions »). Rien de plus n'est envoyé au LLM qu'un nombre, et les colonnes de mesure restent refusées.
  - Mesuré sur `C:\rte-volume` (vrai `SourceRegistry`, table combinée, 7 milliards de lignes par simu) : `scenario_id` filtré par simu 3,3 et 3,4 s (1 220 chacune), table combinée entière 6,2 s, `simu` 1,8 s ; loin de la limite de 20 s de l'outil.
  - Vérifié : typecheck et lint sans erreur ; navigateur avec Qwen sur `C:\rte-volume` (nouvelle configuration de lancement `dev-volume`) : « Ouvre Simu 1 et Simu 2. Combien y a-t-il de scenarii dans chacune de ces simus, dans la table combinée view_hour_big ? » → deux appels filtrés par simu, réponse « 1220 » pour chacune, en une trentaine de secondes.
- **Retours de l'utilisatrice (07/12) et corrections** :
  - **Reject en une seule étape** : il fallait autant de Ctrl+Y que d'étapes dans l'aperçu (Reject les dépilait une à une). Désormais Reject ajoute une étape « reject assistant changes » ; une étape porte au besoin la base de l'aperçu (`Step.preview`) : l'annuler rend tout d'un coup et rouvre l'aperçu, la refaire rejette de nouveau. Une `baseline` met aussi à jour cette base. Textes de l'interface : « Ctrl+Z brings them back ».
  - **Janvier 2024 au lieu de 2026** (deux fois de suite) : l'assistant ne voyait aucune valeur de `view_date` et prenait l'année « actuelle » de ses données d'entraînement. `get_schema` donne maintenant la période (`range` : première et dernière valeur) de chaque colonne de date ; calculée par fichier (statistiques Parquet) et gardée tant que le dossier est ouvert, une table combinée fusionne celles de ses fichiers. Mesuré sur `C:\rte-volume` : 0,47 s pour `all__view_hour_big`, puis immédiat. Consigne ajoutée au prompt (« Dates ») : ne jamais supposer une année ; un mois, une saison, un jour ou une heure sans année est un filtre sur cette partie de la date (`month("view_date")`). Essai avec Qwen : « …uniquement pour le mois de janvier » → filtre du 1er au 31 janvier **2026** (plage de dates plutôt que `month()`, juste ici puisque les données couvrent une seule année).
  - **Erreur `Referenced column "rowid" not found`** sur le graphe de l'étape 21 de la visite (Y Bar avec `split_by: ["simu"]` sans `group_by`). Le générateur SQL standard numérote les lignes par `rowid` dans ce cas (vérifié par un script hors dépôt qui génère le SQL des trois générateurs pour plusieurs configurations : `rowid` seulement avec le générateur standard, pour une vue à plat ou un `split_by` sans `group_by`). Le handler envoyait ce cas au générateur standard. Désormais : générateur « unordered » pour un `split_by` sans `group_by`, pour les fenêtres, et pour les appels de niveau table (dont l'essai à blanc des graphes de l'assistant, qui n'utilisait le bon générateur que pour les fenêtres). Vérifié dans le navigateur sur le jeu de volume : ce graphe s'affiche (2 séries, sans erreur).
  - Visite guidée : étape 20 sans attente ni clic dans une zone vide, avec un exemple de filtre (`scenario_id` dans **Where**, valeur `0`) ; étape 21 : Ctrl+Z après Reject.
  - Vérifié : typecheck et lint sans erreur ; test Node de `AppStateStore` complété (Reject en une étape, annulation qui rouvre l'aperçu, rétablissement qui rejette de nouveau, `baseline` pendant le rejet) ; navigateur sur le jeu de volume avec Qwen : Reject puis Ctrl+Z → onglet et graphe revenus d'un coup, bandeau « 1 tab added, 1 block added » de retour.

### 0.4.0 : compteur de tokens (07/12)

- **Besoin** : montrer pendant la démo ce que consomme chaque demande (argument « coût mesuré » pour DIA²).
- **Décision de l'utilisatrice** : afficher **seulement des tokens**, pas de coût en dollars. Une table de prix codée en dur vieillirait sans le dire, le client utilisera son propre serveur Qwen, et vérifier une estimation de coût demanderait des essais payants. À la place : lors des prochains essais avec Claude, relever les tokens affichés et le coût réel (console Anthropic) pour bâtir une table de conversion. Ordre de grandeur déjà mesuré : environ 0,20 $ la démo avec Claude.
- **Backend** :
  - `ChatResponse.usage` gagne `cachedTokens` (part des tokens d'entrée relue depuis le cache du serveur) : Claude `cache_read_input_tokens` (le total d'entrée comprend toujours les lectures et écritures de cache), serveur compatible OpenAI `prompt_tokens_details.cached_tokens` quand il le donne ;
  - `Assistant` additionne, pour chaque tour et pour la conversation, les appels au modèle, les tokens d'entrée, de sortie, en cache, et les appels sans comptage (`missing`, affichés « n/a » plutôt que 0). Une réponse ensuite écartée (coupée par `max_tokens`, tour arrêté) est comptée : elle a été consommée. Un tour annulé par **New** ne compte plus dans la nouvelle conversation ;
  - fin de tour : entrée `usage` dans la discussion (après la réponse ou l'erreur) ; `AssistantInfo.usage` : total de la conversation, remis à zéro par `reset`.
- **Interface** : ligne grise sous chaque tour (« 2 calls · 18k in · 158 out »), total « Σ 36k tokens » dans l'en-tête ; infobulles avec les nombres exacts, la part en cache, les appels sans comptage.
- **Vérifié** : typecheck et lint sans erreur ; navigateur avec Qwen (données factices) : « Quelles simulations sont disponibles ? » → 2 appels, 17 573 tokens d'entrée, 158 de sortie (la consigne et la description des outils pèsent environ 8 700 tokens par appel) ; seconde demande → Σ 36k ; **New** → ligne et total retirés. Qwen ne renvoie pas de tokens en cache.

### 0.4.0 : panneau de l'assistant agrandissable (07/12)

- **Besoin** : lire de longues réponses et la suite des actions pendant la démo, coller de longues demandes (et bientôt une pièce jointe), ou au contraire donner toute la largeur au tableau de bord.
- **Fait** (dans `ChatPanel` et `index.css` seulement) :
  - bord gauche à tirer (`pointer capture`, largeur = distance au bord droit de la fenêtre), double-clic : 360 px ; pendant le glisser, les viewers ne reçoivent pas le pointeur et le texte n'est pas sélectionné (classe `resizing-chat` sur `body`) ;
  - `⤢` : moitié de la fenêtre, puis largeur d'avant ; `»` : bande de 28 px (« Assistant (working...) » pendant un tour), un clic la rouvre ;
  - limites : 280 px au moins, au plus 70 % de la fenêtre **et** de quoi laisser 600 px au panneau Sources et au tableau de bord (sur 1 024 px, 70 % ne laissait que 57 px au tableau de bord : vu au premier essai) ; recalculées quand la fenêtre change de taille ;
  - champ de saisie à hauteur automatique, au plus un tiers de la hauteur de la fenêtre, puis défilement (poignée de redimensionnement retirée) ;
  - largeur et état replié dans `localStorage` : préférences du poste, ni dans l'état, ni dans les sessions, ni annulables.
- **Vérifié** : typecheck et lint sans erreur ; navigateur (données factices, un graphe ouvert) : glisser de 360 à 525 px → viewer resserré (358 → 193 px), valeur gardée après rechargement mais ramenée à 424 px sur une fenêtre de 1 024 px ; `»` → bande de 29 px et viewer sur toute la largeur, réouverture ; champ de saisie de 81 à 263 px avec 12 lignes puis défilement, 81 px une fois vidé ; fenêtre de 1 600 px : `⤢` → 800 px (viewer 494 px), double-clic → 360 px.

### Correction : tour de l'assistant arrêté par « Cannot read properties of undefined (reading 'replace') » (09/12)

- **Retour de l'utilisatrice** (étape 21 de la visite, avec Qwen, de temps en temps) : après « Read the dashboard » et l'annonce du graphe à ajouter, le tour s'arrête sur cette erreur, sans rien modifier.
- **Cause** : le libellé affiché pour un appel d'outil (`labels.ts`) convertissait les arguments avec `JSON.stringify`, qui renvoie `undefined` pour un argument absent ; `table(...)` appelait alors `.replace` dessus. Quand le modèle oubliait `table` dans `add_chart`, l'outil refusait bien l'appel, mais le calcul du libellé levait une exception hors de `runTool`, ce qui arrêtait tout le tour au lieu de renvoyer le refus au modèle.
- **Correction** : un argument absent s'affiche « ? » ; `actionLabel` ne lève plus jamais d'exception (libellé « Called <outil> » en dernier recours). Le refus repart au modèle, qui peut se corriger comme pour les autres erreurs.
- **Vérifié** : typecheck et lint sans erreur ; script hors dépôt : libellés de `add_chart` sans `table`, `get_schema`, `distinct_values` et `open_folder` sans argument, et arguments `null`, sans exception. Pas reproduit avec Qwen (l'oubli est aléatoire).
- **Session de test** `data/fake/Visite avant D.rtedash` (hors dépôt, générée par un script hors dépôt) : état de la fin des parties A à C de la visite (8 onglets), pour tester la partie D ; ouverte et vérifiée dans l'application (tous les graphes s'affichent).

### Correction : graphe vide après le déplacement d'une rangée (09/12)

- **Retour de l'utilisatrice** (étape 21.2 de la visite, Electron, Qwen) : après « Mets plutôt des barres horizontales, et ajoute un titre au-dessus », les barres s'affichent, puis le graphe disparaît quand le titre est placé au-dessus ; cadre du bloc visible, sans erreur ni flèches de configuration ; changer d'onglet et revenir le fait réapparaître. Actions du tour : changement du graphe, ajout du texte, deux « Moved a block to its own row (above a row) ».
- **Cause** : quand les rangées changent d'ordre, React déplace dans la page la rangée qui contient le graphe (détachée puis rattachée). Un plugin de graphe de Perspective (`viewer-charts`) détruit son moteur de rendu et ses canevas dans son `disconnectedCallback` ; au rattachement il recrée des canevas vides (300 × 150) mais ne redessine qu'à la prochaine requête. `viewer.resize()` et un `restore()` sans changement le laissent vide ; le Datagrid n'est pas touché.
- **Recherche** : dans le navigateur de dev, suites `update_chart` / `add_text` / `move_block` à délais variés sans reproduction nette (un faux positif venait d'une fenêtre de test trop étroite). Reproduit dans Electron, piloté par `/api` et le port de débogage (scripts hors dépôt) : graphe en barres d'une rangée déplacée vide, canevas de 300 × 150.
- **Correction** (`ChartBlock`) : un petit élément `reattach-watch` placé à côté du viewer signale tout rattachement (son `connectedCallback` s'exécute de nouveau) ; le bloc reconstruit alors son viewer avec la configuration courante du bloc, comme lors d'un changement d'onglet.
- **Vérifié** : typecheck et lint sans erreur ; Electron, suite à la main (passage en X Bar, titre ajouté puis placé au-dessus, graphe déplacé sous le titre) trois fois : graphe redessiné à chaque fois (capture) ; trois tours réels avec Qwen (étapes 21.1 et 21.2, avec déplacements de blocs) : tous les graphes affichés (captures).

### Corrections : barre d'onglets et largeur du panneau de l'assistant (09/12)

- **Retours de l'utilisatrice** (visite, partie E, dans `npm run dev:electron`) :
  - avec beaucoup d'onglets, toute la barre défilait : **+ Text**, `↶` et `↷` sortaient de la vue ;
  - étape 23.5 : après une relance, le panneau de l'assistant revenait à sa largeur par défaut.
- **Barre d'onglets** : seuls les onglets défilent (`.tab-list`) ; `+`, **+ Text**, `↶` et `↷` restent à droite. L'onglet actif est ramené dans la vue quand il change (onglet créé ou choisi hors de vue, par exemple par l'assistant).
- **Largeur du panneau** : la cause n'est pas `dev:electron`, l'exe aurait fait pareil. Le backend écoute sur un port libre, différent à chaque lancement : l'origine de la page change, et avec elle son `localStorage`, vide à chaque fois. Les préférences (largeur, état replié) sont maintenant aussi gardées par le backend (`uiPrefs.ts`, méthodes `getUiPrefs` / `setUiPrefs`, valeurs contrôlées), dans `ui-prefs.json` du dossier de données d'Electron (`%APPDATA%Dashboard RTE`), en mémoire dans le navigateur de dev. Le panneau lit d'abord le `localStorage`, puis prend les valeurs du backend ; il les envoie 0,5 s après le dernier changement (pas à chaque pas d'un glisser).
- **Vérifié** : typecheck et lint sans erreur ; Electron : 14 onglets, boutons visibles et onglet actif affiché (captures), y compris avec le panneau élargi ; `⤢` (693 px), relance (port 52451 puis 62458) → 693 px. Fichier de préférences de l'essai supprimé ensuite.

### Taille et état de la fenêtre gardés d'un lancement à l'autre (09/12)

- **Besoin** (utilisatrice) : retrouver la taille de la fenêtre, ou le plein écran, à chaque lancement.
- **Fait** (`src/electron/windowState.ts`, processus principal seulement) : à la fermeture de la fenêtre, sa taille normale (`getNormalBounds`, même si elle est agrandie ou en plein écran), sa position et son état (agrandie, plein écran) sont écrits dans `window-state.json` du dossier de données d'Electron. Au lancement, la fenêtre est créée cachée avec cette taille, agrandie ou mise en plein écran si besoin, puis affichée. Valeurs contrôlées (entiers, 400 px au moins) ; une position qui ne tombe plus sur aucun écran est oubliée (fenêtre centrée). Défaut : 1 400 × 900, centrée.
- **Vérifié** : typecheck et lint sans erreur ; Electron piloté par l'inspecteur du processus principal (`--inspect`) : 1 100 × 720 en (150, 90) → retrouvée à la relance ; agrandie → relancée agrandie, puis rendue à 1 100 × 720 ; plein écran → relancée en plein écran (1 920 × 1 080), puis rendue à 1 100 × 720 ; fichier avec une position hors écran (5 000, 3 000) → fenêtre centrée en 1 100 × 720. Fichier de l'essai supprimé ensuite.

### 0.4.0 : fichier joint à un message de l'assistant (10/12)

- **Besoin** (démo du 11/12) : « voici notre rapport » ; l'assistant refait une section d'un rapport HTML d'étude sur nos données, sans que les valeurs du rapport partent au LLM.
- **Choix de l'utilisatrice** : pas d'image (le serveur Qwen les refuse) ; paragraphes du rapport au choix de l'utilisateur (case à cocher), nombres masqués.
- **Extraction** (`src/backend/assistant/attachment.ts`, sans dépendance, expressions régulières sur le HTML, dans l'ordre du document) :
  - titres h1 à h6 ; widgets `htmlwidgets` (`<script type="application/json" data-for=...>`) : **Plotly** → titre, titres des axes, type de trace (barres empilées ou groupées selon `barmode`, horizontales, lignes, aires, points, heatmap, camembert), noms des séries ; **DataTables** → légende, en-têtes de colonnes (`container`), libellés de lignes (colonnes entièrement en texte) ;
  - axes : catégories en texte listées (40 au plus) ; dates : première et dernière (non confidentielles) ; entiers à 400 valeurs distinctes au plus (heures, mois, rangs) : étendue ; autres nombres : seulement leur nombre. Jamais de valeur Y, de Z de heatmap, de nombre de cellule, d'infobulle ;
  - autre HTML : titres, en-têtes des `<table>`, `<figcaption>` ; paragraphes `<p>` en option, chaque nombre remplacé par `#` ;
  - `.txt` et `.md` tels quels ; 100 000 caractères envoyés au plus ; autres extensions refusées.
  - Rapport d'exemple (8 Mo) : 68 ms, 59 graphes et 11 tableaux, environ 6 900 tokens (7 600 avec les paragraphes).
- **API** : `assistantAttach` (nom et contenu ; le fichier n'est lu qu'une fois, le plan est gardé par le backend), `assistantDetach`, `assistantAttachmentText` (texte exact envoyé), `assistantSend` reçoit `paragraphs`. `AssistantInfo.attachment` donne le fichier en attente ; l'entrée `user` porte le nom du fichier. Le plan est ajouté au message de l'utilisateur, encadré et présenté comme une donnée non fiable ; il disparaît avec **New**.
- **Consigne** : section « Attached files » (faire correspondre les noms du rapport aux valeurs des données et l'annoncer, un graphe par graphe du rapport, même forme, dire ce qui est impossible) ; règle générale : les catégories en texte sont triées par ordre alphabétique, donc préfixe numéroté (`strftime(view_date, '%m-%b')`).
- **Interface** (`ChatPanel`) : bouton 📎, glisser-déposer d'un fichier sur le panneau (contour en pointillés) ; étiquette au-dessus du champ (nom, graphes et tableaux, tokens estimés, case des paragraphes, **View**, **✕**, avertissement orange avec Claude) ; fenêtre **View** (Échap pour fermer).
- **Défauts trouvés pendant l'essai avec Qwen et corrigés** :
  - les mois du rapport (JUL, AUG...) : Qwen écrivait un `CASE` sur 12 mois, refusé par la limite de **500 caractères** des colonnes calculées. Limite portée à 2 000 (la sécurité vient de la liste blanche de l'arbre, pas de la longueur) ;
  - la limite de **20 tours** par demande arrêtait la reproduction d'une section (Qwen ajoute un graphe par appel) : portée à 40 (60 appels d'outils au plus, inchangé).
- **Vérifié** :
  - typecheck et lint sans erreur ; script hors dépôt sur le rapport d'exemple (plan relu : aucune valeur, paragraphes masqués) ;
  - navigateur (second backend sur le port 3101 avec `dist/`, configuration de lancement `static-3101-volume-test`, jeu `C:\rte-volume-test` ; rapport servi par un petit serveur local temporaire et déposé par un glisser-déposer simulé) : étiquette « 59 charts, 11 tables, ~6.9k tokens », case et **View** corrects ; `.csv` refusé avec un message clair ; `.md` « Text sent as is » ; **✕** retire le fichier ;
  - Qwen, « Refais la partie Synthèse France de l'analyse du paysage de défaillance, sur la Simu 1 » : ouverture de la Simu 1, recherche de LOLD, NPCAP_HOURS, UNSP_ENRG pour `fr_node`, puis 7 graphes (profils par mois et par heure, heatmap mois × heure), mois et heures dans l'ordre ; arrêt à 20 tours avant la correction (422k tokens d'entrée, 20 appels). Qwen a filtré `scenario_id == 0` au lieu de faire une moyenne sur les scénarios (voir « Problèmes connus »).
  - Non vérifié : l'avertissement Claude dans le navigateur (simple condition sur le type de fournisseur) ; une section entière avec la limite de 40 tours.

## 0.4.0 : moyenne sur les scénarios par défaut (10/12)
- **Besoin** (utilisatrice) : le client travaille le plus souvent sur des moyennes sur les scénarios ; sans indication claire, l'assistant doit faire une moyenne. Lors de l'essai du fichier joint, Qwen avait filtré `scenario_id == 0`.
- **Consigne** (`prompt.ts`, nouvelle section « Scenarios ») : une colonne de scénarios (par exemple `scenario_id`) contient plusieurs issues possibles d'une même simulation ; sans indication, moyenne sur les scénarios, ni filtre sur un scénario, ni `split_by`. Une colonne de statistiques (`scenario_stat`) n'est pas une colonne de scénarios. Calcul : `avg` quand chaque point contient une ligne par scénario ; sinon somme d'une colonne calculée `"metric_value" / N` (N = `count` de `distinct_values` avec les mêmes filtres ; par simu dans une table combinée, avec un `CASE "simu"`). Une somme simple n'est jamais une moyenne. Puissance moyenne = `avg` ; énergie = somme sur les heures, moyennée sur les scénarios. L'étape 3 de « How to work » renvoie à cette section.
- **Avertissement de mélange** (`tools.ts`) : il donne maintenant les agrégats du graphe (« sum of metric_value ; a sum adds them up: it is not an average ») et la marche à suivre pour des scénarios. Premier essai : Qwen avait gardé une somme en annonçant une moyenne ; le nouveau texte le fait corriger.
- **Graphe vide** : Qwen avait inventé `metric_id = PRODUCTION` (la valeur est `GENERATION_BY_TECHNOLOGY`) : graphe vide, et aucun avertissement (pas de ligne, donc pas de mélange). `Sources.distinctCounts` renvoie aussi le nombre de lignes sous les filtres `==` et `in` des colonnes de dimension (jamais un filtre sur une mesure) ; zéro ligne donne un avertissement « no row of the table matches this chart's filters » qui demande de vérifier les valeurs avec `distinct_values`.
- **Vérifications** : typecheck et lint sans erreur ; script hors dépôt (backend de dev sur le port 3101, `C:\rte-volume-test`, Qwen) avec deux demandes sans mention des scénarios :
  - « la consommation (load) de la France heure par heure » : `avg`, réponse « moyenne sur ces 2 scénarios », propose un scénario ou une courbe par scénario ;
  - « la production mensuelle de la France par filière, en barres empilées » : après l'avertissement, colonne `metric_value / 2` en somme, par mois et par filière.
  - Non vérifié : le jeu de volume (1 220 scénarios), une table combinée de simus au nombre de scénarios différent, Claude.

## 0.4.0 : table de la simu plutôt que table combinée (10/12)
- **Constat** (utilisatrice) : « refais le contenu du rapport avec les données de la Simu 1 » donnait des graphes sur `all__…`. C'est juste tant que la Simu 1 est seule ouverte, mais la Simu 2, une fois ouverte, s'ajoutait à ces graphes.
- **Consigne** (`prompt.ts`, section « Data ») : un graphe sur une seule simulation utilise la table de cette simu (`memory.<dossier>__<fichier>`), jamais la table combinée, même si ce dossier est seul ouvert ; la table combinée seulement pour plusieurs simus. Descriptions des outils (`tools.ts`) alignées : `list_sources` (« combined table only to compare simulations ») et l'exemple du paramètre `table` (une table de simu et une table combinée).
- **Avertissement de mélange** : il ne part plus quand le graphe fait déjà une moyenne (`avg`, ou somme d'une colonne divisée par un nombre, par exemple `"metric_value" / 2`). Sans cela, Qwen prenait sa bonne correction pour une erreur et revenait à `avg` sur la production mensuelle (puissance moyenne au lieu d'énergie), deux fois sur deux. Risque accepté : un `avg` sur une colonne de statistiques n'est plus signalé.
- **Vérifications** : typecheck et lint sans erreur ; script hors dépôt (Qwen, `C:\rte-volume-test`, mêmes deux demandes que pour les scénarios), deux fois : les deux graphes sur `simu_1__view_hour_area` ; consommation horaire en `avg` ; production mensuelle par filière en somme de `metric_value / 2` (après une ou deux erreurs de nom de colonne corrigées par Qwen).

## 0.4.0 : pause « Continue / Stop » au lieu d'une limite de tours (10/12)
- **Besoin** (utilisatrice) : au premier essai de reconstitution du rapport, l'assistant s'est arrêté à la limite de tours avant la fin. Proposition : une question comme la fenêtre « Attendre / Fin de tâche » de Windows plutôt qu'un arrêt.
- **Backend** (`loop.ts`) : plus de `MAX_TURNS` ni de `MAX_TOOL_CALLS`. Tous les `ROUNDS_PER_PAUSE` = 30 tours ou `CALLS_PER_PAUSE` = 60 appels d'outils depuis le début de la demande (ou depuis le dernier Continue), la boucle attend la réponse de l'utilisateur (`askToContinue`, promesse résolue par `resume()`, par Stop, par New ou par l'annulation). La pause a lieu en haut de la boucle, après les résultats des outils : aucun appel d'outil sans réponse. `AssistantInfo.paused` : tours, actions et tokens de la demande ; nouvelle méthode `assistantContinue`.
- **Interface** (`ChatPanel.tsx`) : encadré orange à la place de « Working... » : « The assistant is still working on this request: N exchanges with the model and M actions so far (X tokens). Let it continue? », boutons **Continue** et **Stop** ; panneau replié : « Assistant (waiting for you) ».
- **Vérifications** : typecheck et lint sans erreur ; navigateur (port 3101, `C:\rte-volume-test`, Qwen) avec un seuil abaissé à 2 tours pour l'essai puis remis à 30 : question après 2 tours (19k tokens), **Continue** relance, nouvelle question après 4 tours, **Stop** affiche « Stopped. » et le décompte des tokens, **Send** revient.

## 0.4.0 : reproduction des tableaux d'un rapport (10/12)
- **Constat** (utilisatrice, deux essais identiques) : « Voici notre rapport. Refais la première section sur les données de simu 1 » donnait pour la table « Analyse des capacités installées » un Datagrid illisible : `group_by` filière puis lieu (liste imbriquée), codes bruts `{(fe_type,…)}` tronqués, total de 31 millions. Les données n'ont **aucune mesure de capacité** (non reproduite, accord de la cliente) : Qwen avait pris une autre mesure sous le titre du rapport.
- **Reproduction** (script hors dépôt, rapport joint, Qwen, `C:\rte-volume-test`) : tableau croisé cette fois, mais titre « Capacités installées » sur `GENERATION_BY_TECHNOLOGY`, codes bruts, table du bilan énergétique non faite.
- **Premier essai** : règles ajoutées à la section « Attached files » de la consigne (pas de substitution de mesure, tableau = Datagrid `group_by` lignes × `split_by` colonnes, libellés extraits par `regexp_extract`, unités inconnues). Deux essais : **aucun effet**.
- **Correction** (`attachment.ts`) : les mêmes règles, en cinq points, dans une note de l'application placée **après le plan** du rapport (`REPRODUCE_CHECKLIST`, seulement pour un HTML). Règles de la consigne gardées.
- **Vérifications** : typecheck et lint sans erreur ; deux essais : capacités installées déclarées absentes (texte dans l'onglet et réponse), filières extraites (`nuclear`, `wind onshore`…), pays en colonnes, `scenario_stat` filtré sur `exp` ; au premier essai, un tableau « Parc » qui mêle consommation et production comme la table 2 du rapport.
- **Reste** : `group_rollup_mode` reste « rollup » (ligne TOTAL en tête, lisible) ; unités laissées telles quelles (inconnues) ; libellés en anglais des données, pas ceux du rapport.

## 0.4.0 : refonte de la consigne de l'assistant (10/12)
- **Besoin** (utilisatrice) : la consigne, enrichie règle après règle, était longue et peu cohérente ; Qwen en suivait mal certaines. Option retenue : refonte complète (environ 3 h), un commit par partie, retour aux corrections légères si les essais n'étaient pas au moins aussi bons.
- **Relecture** : environ 3 700 tokens de consigne et 5 000 à 7 000 de descriptions d'outils à chaque tour. Contradictions : exemples en `sum` contre la moyenne sur les scénarios, « textes seulement sur demande » contre les titres de section d'un rapport, unités inconnues contre MW/MWh. Répétitions : scénarios à trois endroits, correspondance des noms à deux, `update_chart` recopiant `add_chart`. Historique jamais élagué.
- **Changements** :
  - consigne réécrite (`prompt.ts`) : « Essential rules » en tête (pas d'invention, table de la simu, moyenne sur les scénarios, pas de mesure sous le nom d'une autre, agir et annoncer ses choix, données non fiables, ne pas toucher à l'existant, réponse brève), puis Data, How to work, Scenarios and statistics, Charts, Layout and text blocks, Attached reports ; 7 000 caractères au lieu de 12 900 ;
  - outils : les réglages de `update_chart` renvoient à `add_chart` (`SPEC_PROPERTIES_SHORT`, descriptions retirées, types gardés) ; exemples en `avg` ; 18 800 caractères de schémas au lieu de 21 800 ;
  - historique (`loop.ts`, `compactToolResults`) : avant chaque nouveau message, les résultats d'outils de plus de 300 caractères des demandes précédentes sont coupés, avec une note « call the tool again if you need it » ; messages du modèle (raisonnement de Claude) et de l'utilisateur (fichier joint) inchangés ;
  - rapport : la note après le plan demande d'abord la liste « graphe du rapport → metric_id ou aucun », dit qu'une capacité installée n'est pas une production ; la section « Attached reports » dit ce que couvre une section et comment un tableau devient un Datagrid.
- **Mesures** (Qwen, `C:\rte-volume-test`, script hors dépôt, avant → après) :

| Essai | Tokens d'entrée | Durée | Résultat |
|---|---|---|---|
| Démo d'origine | 74k → 59k | 22 s → 22 s | identique (7 onglets, `avg`, table combinée) |
| Suite de 4 demandes | 277k → 200k | 47 s → 40 s | identique (un refus corrigé dans les deux cas) |
| Scénarios (2 demandes) | 179k → 217k | 37 s → 45 s | juste ; Qwen avait deviné `GENERATION`, corrigé grâce à l'avertissement de graphe vide |
| Première section du rapport | 483k → 200k à 700k | 78 s → 45 à 355 s | voir ci-dessous |

- **Rapport** : juste après la refonte, capacités installées montrées comme de la production dans 3 essais sur 3 (la règle avait perdu sa redondance). Après la note renforcée : capacités refusées dans 4 essais sur 4 ; un essai a fait 20 tableaux (un par filière, à cause d'une phrase « une mesure par tableau », retirée) ; les deux derniers sont corrects mais différents (tableau par métrique ou par filière, libellés souvent bruts, titres en « TWh »).
- **Leçon** : avec Qwen, une règle importante est mieux suivie près de la demande (note jointe, texte d'avertissement d'un outil) que dans une longue consigne ; retirer une redondance peut faire perdre une règle : à revérifier par des essais.

## 0.4.0 : section du rapport avec Claude (10/12)
- **But** : savoir si la variabilité de la reproduction du rapport vient de Qwen ou de la consigne et des outils. Même script, même consigne (après la refonte), fournisseur Claude (`.env.claude`, `claude-opus-5-5`), un seul essai.
- **Résultat** : 48 s, 13 appels au modèle, 355k tokens d'entrée, 5,5k de sortie, aucun refus. Coût réel (console Anthropic, relevé par l'utilisatrice le 10/12) : **0,33 $**, avec 91 % des tokens d'entrée lus depuis le cache, 9 % écrits en cache et 28 tokens hors cache : environ 0,9 $ par million de tokens d'entrée affichés pour une demande longue (le cache rend le coût bien inférieur au tarif plein).
  - capacités installées (tableau 1, graphiques 1 et 2) non faites, avec la raison (production et consommation ne sont pas des capacités) ;
  - tableau 2 « Synthèse de simulation » : un Datagrid, une ligne par filière (préfixes « 1 Conso - » et « 2 Prod - » pour garder les deux blocs dans l'ordre), une colonne par pays (suffixe `_node` retiré), `DEMAND_BY_TECHNOLOGY` et `GENERATION_BY_TECHNOLOGY`, `group_rollup_mode` « flat » ;
  - graphiques 3 à 6 : barres par pays et par filière, côte à côte deux à deux, filières extraites par `regexp_extract` ;
  - titres de section en blocs de texte ; `scenario_stat` filtré sur `exp`, et la remarque que ces données n'ont pas de colonne de scénarios ; écart signalé entre les 7 pays des données et les 35 du rapport.
- **Conclusion** : la consigne et les outils permettent la section entière ; la variabilité vient surtout de Qwen 3.6. Argument pour DIA² : l'outil est le même, la qualité suit le modèle choisi.

## 0.4.0 : graphes d'un rapport refaits un par un, état des lieux et corrections (09-10/12)
- **Besoin** (utilisatrice) : savoir quels graphes du rapport d'exemple Qwen refait correctement, puis corriger de façon **générique** (un autre rapport ou un autre jeu de données poserait d'autres problèmes : pas de directive propre à ce rapport).
- **Banc** (scripts hors dépôt `charts-cases.mjs`, `charts-run.mjs`, `charts-check.mjs`) : 41 graphes faisables du rapport, 2 essais chacun, sur `C:\rte-volumeSimu 1` (Qwen, un backend neuf par essai, ports 3101 et 3102). Message : « Voici notre rapport. Refais le graphe « titre » (Chart N) sur les données de Simu 1. » ; si l'assistant n'a rien créé, réponse automatique « Ok, fais ce qui est faisable comme tu le proposes, et ignore le reste. ». Contrôle automatique : mesure attendue, type de graphe, France filtrée ou en axe, traitement des scénarios, saison, libellés, refus attendus (jugés sur le plan), emballement (plus de 3 graphes).
- **État des lieux** : 20 essais justes sur 82. Défauts : moyenne qui mélange plusieurs lieux, filières ou statistiques ; mois triés comme du texte ; filtres contradictoires ; graphes en double et emballement ; réponses coupées ; moyenne de MW au lieu d'une énergie ; précisions du titre (pays, saison) oubliées ; graphe de remplacement quand le calcul est impossible ; table d'une semaine prise pour un graphe annuel.
- **Corrections** (commits `ed1bb45`, `12fa521`, `da9a176`, `f84db8f`) :
  - avertissements renvoyés au LLM par `add_chart` et `update_chart` (`tools.ts`, `chartWarnings`) : moyenne qui mélange plusieurs valeurs d'une dimension autre que le scénario (`mixingWarning`, comptage sur un échantillon `TABLESAMPLE 0.1%` quand le comptage complet dépasse le délai sur une très grosse table) ; mois ou jours en texte sur un axe (`textOrderWarning`, `CASE` d'au moins 7 branches pour ne pas viser les saisons) ; moyenne sur plusieurs pas de temps (`timeAverageWarning`, texte conditionnel : juste pour un niveau, somme ÷ N pour une accumulation) ;
  - graphe identique refusé par `add_chart` ;
  - période de chaque table (`withPeriods`) dans `list_sources` et `open_folder` ;
  - consigne (`prompt.ts`) : principe d'unité (accumulation → somme ÷ nombre de scénarios, niveau → moyenne), chaque précision du titre devient un filtre ou un axe, limites des outils (tri, pas de temps consécutifs, quantiles, croisement de tables), table qui couvre la période ;
  - rapport joint (`attachment.ts`, idée de l'utilisatrice affinée) : **plan à valider** avant de construire, une ligne par graphe (table, mesure ou « cannot be made » avec la raison, calcul et sens des valeurs, filtres et axes), puis une question ;
  - `max_tokens` porté à 8 192 (5 réponses coupées sur 82 essais).
- **Mesures** (essais justes) : avant 20/82 ; première version 46/81 ; essais ciblés entre deux corrections (13/16, 7/10, 7/10, 9/12) ; **version finale 56/82** (68 %).
- **Non-régression** (`C:\rte-volume-test`, avant → après) : démo juste dans 2 essais, 59k → 67k tokens (136k pour un essai où Qwen a ajouté les graphes un par un, 13 appels au lieu de 7) ; scénarios 217k → 130k, justes (somme ÷ 2 scénarios, mois triés) ; suite de 4 demandes 200k → 228k, juste.
- **Restes** : LOAD au lieu de DEMAND_BY_TECHNOLOGY (graphes 42, 44) ; courbes au lieu de barres pour les échanges (48, 50) ; une réponse vide (45) ; un emballement sur le graphe 57 (57 appels refusés, 1,9 M tokens, jusqu'à la pause des 60 appels).
- **Banc** : bloqué deux fois sur un essai sans réponse (de 22 h 34 à 8 h 55, puis le matin) ; pas de délai maximal par essai dans le script.

## 0.4.0 : essai de l'étape 24 par l'utilisatrice, plan limité à la partie demandée, Markdown dans le chat (10/12)
- **Essai de l'utilisatrice** (`npm run dev:electron`, `C:\rte-volume`, Qwen) : « Refais la première section » → plan du **rapport entier** (59 graphes) ; après « Ok, fait dans un onglet la table 2 et les graphes que tu peux faire jusqu'au 6 », 5 blocs sur `all__view_hour_big` (7 milliards de lignes) sans filtre de pays ni de statistique, somme simple sur les 1 220 scénarios annoncée comme une moyenne, table combinée avec une seule simu : graphes **en calcul pendant plusieurs minutes** (7 cœurs, 5,5 Go), et faux. L'avertissement de somme n'est pas parti : comptage complet puis échantillon hors délai pendant que les graphes occupaient DuckDB, avertissement abandonné en silence.
- **Corrections** (`f1caf8a`) : la note jointe au rapport demande de ne planifier que la partie demandée ; échantillon du contrôle de mélange avec 30 s au lieu de 10 ; si le contrôle échoue, une somme simple reçoit un avertissement générique (elle additionne scénarios, statistiques, lieux, filières restants).
- **Rejeux** (script hors dépôt, même demande et même réponse, 2 essais) : plan limité à la première section dans les deux ; capacités refusées. Essai 1 (703k tokens, 113 s) : table d'une semaine (signalée dans le plan), somme ÷ 2 scénarios juste, table 2 supprimée en route mais annoncée faite, libellés bruts. Essai 2 (900k tokens, 334 s) : plan sans une ligne par graphe ; `view_year_area` filtrée sur `exp` (juste et rapide), mais 10 retouches du tableau, un graphe vide et un doublon laissés, réponse finale vide. Démo d'origine inchangée (7 onglets, `avg`, 31 s).
- **Conclusion pour la démo** : une section entière avec Qwen reste variable ; guider la réponse au plan (table annuelle, statistique `exp`) ou garder une session de secours ; avec Claude, section propre au premier essai (voir plus haut).
- **Markdown dans le chat** (`ab4dc52`, demande de l'utilisatrice) : les réponses de l'assistant passent par le moteur des blocs de texte (`Markdown` au lieu de `Inline`) ; tableaux ajoutés au moteur (`| a | b |` + ligne `|---|`), donc aussi dans les blocs de texte ; styles compacts (`.chat-assistant`, `.md-table`, défilement horizontal). Vérifié dans le navigateur (titre, liste, tableau avec gras et code, aucune erreur de console).

### Exe 0.4.0 et profils LLM de démo (10/12)
- **Exe 0.4.0** : version passée à 0.4.0 (`package.json`, `package-lock.json`), `npm run package` → `release/Dashboard RTE-0.4.0-win.zip`. Capture automatique en échec (`UnknownVizError`, problème de session Windows connu) ; contrôle par `scripts/check-exe-assistant.mjs --demo` avec Qwen : 6 sur 6, démo d'origine en 22 s, 7 onglets, 0 appel refusé (données factices de l'exe).
- **Besoin** (utilisatrice) : une partie de la démo avec Qwen, une autre avec Claude, sans saisir de clé devant le public ; le formulaire habituel doit rester visible pour le montrer.
- **Décision** : pas de clé dans l'exe (`app.asar` se lit, un zip copié emporterait la clé et l'URL interne). Fichier local de profils, donné par `DASHBOARD_LLM_PROFILES` : `{"default"?: nom, "profiles": [{name, kind, baseUrl, model, apiKey}]}`, lu au démarrage (`loadProviderProfiles`), chaque profil contrôlé comme une saisie (`ProviderStore.check`) ; profil invalide = arrêt avec son nom, affiché par une boîte d'erreur (aussi pour toute panne de démarrage, avant : sortie muette).
- `/api` : `getProviderProfiles` (noms), `useProviderProfile` ; `ProviderInfo.profile` ; la clé n'est jamais renvoyée. Interface : liste « Preconfigured » au-dessus du formulaire, qui se remplit avec les valeurs du profil (clé « set ») et le teste ; une modification à la main repasse en « (settings below) » et garde la clé si le serveur ne change pas. L'assistant redemande le fournisseur à chaque appel : changement possible en cours de conversation.
- **Vérifications** : navigateur (backend `cli.ts` avec un fichier de profils factice) : choix Claude puis Qwen, formulaire rempli, test en échec attendu (adresses `.invalid`), modification du modèle à la main. Exe (script hors dépôt par `/api`) : noms des profils, aucun fournisseur au départ, choix Claude et Qwen sans clé renvoyée, profil inconnu refusé avec la liste.
- **Démo** : `C:\rte-demo\Lancer la démo.cmd` (racine `C:\rte-volume`, profils) et `C:\rte-demo\llm-profiles.json`. La copie automatique des clés des `.env` a été refusée par le contrôle de sécurité de l'outil : URL de Qwen, modèle et clés à saisir par l'utilisatrice.
- **Essai réel** (clés saisies par l'utilisatrice, exe, données factices de l'exe, script hors dépôt par `/api`) : profil Qwen, test 1,5 s, démo d'origine en 22 s (7 appels, 66,8k tokens d'entrée, 2,3k de sortie, 0 refus) ; puis profil **Claude dans la même conversation**, test 0,3 s, « ajoute en dessous du graphe de l'onglet France un texte d'une phrase » : 3 s, 2 appels, 34,6k tokens d'entrée dont 17,2k lus depuis le cache, 256 de sortie, texte juste. Coût a priori (utilisatrice) : 0,07 $ ; coût exact pas encore disponible dans la console. Changement de fournisseur en cours de conversation : sans erreur. Aucune clé renvoyée par `/api`.

## Jeu de volume : vues annuelles calculées depuis les vues horaires (10/12)
- **Besoin** : l'utilisatrice a remarqué que les vues `view_year_*` du jeu de volume ne correspondaient pas aux vues horaires. Cause : le générateur de volume ne fabriquait que les vues horaires ; les autres étaient copiées des petites données factices (`data/fake`) : France LOAD 3,17 TWh au lieu de 410,9 TWh, LOLD 0 au lieu de 16,3 h, `std` = 0 et `min = max = exp`, 7 lieux seulement.
- **Script** `scripts/gen-year-views.ts` (`npm run gen:year -- --out=<racine> [--simus=1,2]`) : `view_hour_big` → `view_year_area`, `view_hour_link` → `view_year_link`, `view_hour_area_h2` → `view_year_area_h2`. Par série (metric_id, metric_location, breakdown_properties) et par scénario : somme sur les heures de l'année (MWh ; heures pour LOLD et NPCAP_HOURS), moyenne pour MRG_PRICE et H_LEV ; puis une ligne par statistique sur les scénarios (`exp` = moyenne, `std` = écart type d'échantillon, `min`, `max`), `scenario_aggregation = true`, `scenario_id` NULL (VARCHAR), comme les anciennes vues. Ordre des colonnes du fichier existant gardé ; écriture en `.tmp` puis renommage.
- **Hypothèse à confirmer avec la cliente** : somme pour les énergies et moyenne pour les prix et niveaux dans ses vues annuelles.
- **Résultat** (`C:\rte-volume`, 2 min en tout, environ 1 min par grosse vue) : 2 640 lignes (20 pays) pour l'area, 16 pour les liens, 216 pour l'H2, par simu. France, Simu 1 / Simu 2 : LOAD 410,9 / 427,3 TWh, LOLD 16,3 / 26,4 h, NPCAP_HOURS 30,3 / 49 h, prix 68,9 / 77,8 €/MWh, nucléaire 268,7 / 228,4 TWh ; égaux aux calculs faits directement sur les vues horaires. Échanges annuels nets : la France exporte (ch_fr −15,1 TWh, de_fr −10,0, es_fr −11,3, fr_uk +21,4).
- **Limite** : `GENERATION_BY_TECHNOLOGY` `echanges` de la vue area (33,7 TWh d'imports pour la France) est tirée par le générateur de l'area, indépendamment des vues de liens : les deux ne se recoupent pas exactement.
- Essai d'abord sur une copie du petit jeu (`C:\rte-year-try`, `view_hour_mid_1` copiée en `view_hour_big`) ; sa suppression a été bloquée par le contrôle de sécurité : à supprimer à la main.

### Erreur Claude à la deuxième demande (10/12, répétition)
- **Constat** (répétition, étape 4) : plan de la première section avec Claude, puis « fais le tableau 2 et les graphes 3 et 4 » → HTTP 400 « messages.7.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation ».
- **Cause** : sur Claude Opus 5.5, un bloc de raisonnement n'est valable que si l'historique qui le précède est inchangé. Or la boucle raccourcit les résultats d'outils des demandes précédentes (`compactToolResults`, économie de tokens) : à la demande suivante, les blocs écrits après ces résultats sont refusés. Pas vu avant : premier enchaînement de deux demandes Claude avec de longs résultats d'outils depuis ce raccourcissement (l'essai du jour Qwen → Claude n'avait aucun bloc Claude antérieur).
- **Correction** (`claude.ts`) : `thinking: {type: "adaptive", block_binding: {prefix_mismatch_behavior: "drop_block"}}` avec la beta `thinking-binding-controls-2026-08-01` : l'API écarte les raisonnements des demandes précédentes au lieu de refuser ; ceux de la demande en cours restent (l'historique n'est pas modifié entre deux tours d'une même demande). Alternative écartée pour la démo : ne plus raccourcir avec Claude (plus de tokens, changement de la boucle commune).
- **Vérification** (backend `cli.ts`, `.env.claude`, données factices, script hors dépôt) : « ouvre Simu 1 et liste les valeurs de metric_id et metric_location » (4 appels) puis « crée un onglet France avec la consommation de Simu 1 » (5 appels, onglet et courbe justes) : aucune erreur ; 111k tokens d'entrée dont 96k lus depuis le cache, 1,8k de sortie. L'échec n'a pas été reproduit sans la correction (coût) : cause établie par le message de l'API.
- **Essai dans l'exe reconstruit** (utilisatrice, répétition, `C:\rte-volume`, Claude) : plan de toute la première section, puis « construis uniquement le tableau 2 et les graphes 3 et 4 » : sans erreur, **369k tokens** au total (ordre de grandeur d'après le repère du 10/12 : environ 0,35 $).

## Visite guidée réordonnée (11/12)
- **Besoin** (utilisatrice) : les étapes avaient été ajoutées à la fin à chaque fonctionnalité (parties C à E), ordre peu naturel pour le client.
- **Nouvel ordre** (26 étapes) : A à la main (1-9, avec annuler et une première session « Visite A ») ; B avec l'assistant (10-21) ; C panneau de l'assistant (22-23) ; D rapport joint (24) ; E retrouver et partager (25-26).
- **Changements** :
  - annuler / rétablir passe dans la partie A (étape 8) ; l'enregistrement de session aussi (étape 9), le partage à la fin (étape 26) : avant, le partage (copie de `Simu 1` seule, nouvelle racine) précédait les parties D et E, qui se jouaient alors sans `Simu 2`.
  - l'aperçu est présenté dès la demande de démonstration (étape 10, sans valider) et essayé à l'étape 11 avec « Ne garde que le scénario 0 » (affiner, Reject, Ctrl+Z, Validate), au lieu d'une demande à part dans l'ancienne partie D.
  - étape 10 : moyenne sur les scénarios annoncée (comportement actuel), ligne de tokens ; bandeau « 7 tabs added, 7 blocks added » (7 lieux dans les données d'exemple).
  - nouvelle étape 12 : question sur les données avec réponse en tableau Markdown, sans modification du tableau de bord.
  - étape 7 : tableau Markdown dans l'exemple de texte.
  - étape 25 : enregistrement de la partie B, alerte à la fermeture (bouton **Cancel**), relance (fenêtre et largeur du panneau gardées, réglages du LLM à ressaisir). Ancienne étape 23.5 fusionnée ici.
  - étape 26 : copie de `Simu 2` seule, pour que la heatmap faite sur `Simu 1` (étape 15) montre « Unknown table ».
- `COMPARATIF_LLM.md` : numéros d'étapes à jour (ils étaient déjà décalés : 7, 9 et 11 au lieu de 8, 10 et 12), et la partie D ajoutée aux points à regarder.
- Non rejouée en entier après le réordonnancement : à faire par l'utilisatrice (ou avant la livraison du zip 0.4.0).
- **Rejeu** (11/12, `npm run dev` dans le navigateur, données factices, Qwen, aucun appel à Claude) : parties A à D. Étapes 9, 25 et 26 non rejouées (menu Session et fenêtres natives : Electron seulement) ; étapes 4 et 5 réglées par `viewer.restore()` au lieu du panneau, 19 changement manuel par `restore()` ; étape 24 par un glisser-déposer simulé (même chemin que l'utilisateur). Constats et changements :
  - **Défaut** : le tri par `view_date` de l'étape 3 reste dans le graphe ; avec `group_by view_date` à l'étape 4, la courbe part en zigzag (vérifié : correcte sans le tri). Visite : troisième clic qui retire le tri (vérifié : `sort` vide). Correction du handler à faire.
  - 10 : conforme (7 onglets, « 7 tabs added, 7 blocks added », moyenne sur les scénarios annoncée, 6 appels, 63k tokens). 11 : conforme ; le bandeau garde « 7 tabs added » après la 2ᵉ demande (texte de l'attendu ajusté).
  - 12 : « Réponds par un tableau » → Qwen crée un onglet, un Datagrid et un texte. Avec « Sans rien créer… Réponds ici, dans la discussion » : réponse en liste, rien de créé.
  - 13 : conforme (2 refus corrigés par Qwen). 14 : barres sans les valeurs (attendu ajusté).
  - 15 : heatmap sur `all__view_hour_area` filtrée sur Simu 1 (au lieu de la table de Simu 1) et X = date et heure (bandes diagonales) ; corrigée par « En X, mets seulement le jour ». HP/HC : courbes horaires peu lisibles ; formulation « graphe en barres… par jour » : colonne `day` créée mais `group_by view_date` (168 barres, annoncé « par jour »), corrigé par une phrase. Attendu « à vérifier » ajouté ; affirmation sur la table de Simu 1 retirée.
  - 16 : « le graphe de la France » ambigu (Qwen a modifié le graphe HP/HC affiché) : les demandes 16 à 18 nomment l'onglet « France (fr_node) ». Couleurs par simu : Qwen renonce après 3 min et 17k tokens produits : demande retirée (limite déjà au mode d'emploi).
  - Conversation à 1,1 M de tokens à l'étape 16 : appels de plus en plus lents. Conseil ajouté : **New** au début des étapes 13, 16 et 20. Après New : 17 et 18 conformes (5 à 10 appels).
  - 19 : « ajoute un filtre sur le scénario 1 » remplace le filtre scénario 0 de l'étape 11 : reformulé « affiche le scénario 1 au lieu du scénario 0 ». Barres gardées.
  - 20 : Belgique : Qwen crée un onglet `be_node` vide, puis dit qu'elle est absente, sans retirer le graphe : attendu avec **Reject**. Prix : métrique et lieu choisis, hypothèses annoncées.
  - 22 : après New, « Quelles simulations sont disponibles ? » = 2 appels, 18k tokens.
  - 24 : **rapport fictif** `docs/RAPPORT_EXEMPLE.html` (structure R Markdown : 2 widgets Plotly JSON, dessins SVG aux valeurs inventées) : « 2 charts, 0 tables », View sans valeur. Plan correct ; graphe 1 en somme sur les scénarios, corrigé dans la réponse au plan ; graphe des prix horaire (colonne `date` créée mais non utilisée), corrigé par une phrase. Copié dans `Documentation` (`electron-builder.yml`), cité au mode d'emploi. La partie E ne dépend plus de la partie D.
  - Erreur récurrente de Qwen (étapes 15 et 24) : colonne calculée créée mais `group_by` laissé sur `view_date`. Piste générique possible : avertissement d'un outil quand une colonne calculée n'est utilisée nulle part (non fait : décision du 10/12 de ne plus ajuster l'assistant à Qwen).

## Premières lignes d'une très grande table à plat (11/12)
- **Besoin** (utilisatrice) : une table de plusieurs milliards de lignes restait vide en affichage tableau à plat ; voir au moins ses premières lignes, pour connaître la structure du fichier.
- **Cause** (déjà notée le 30/11) : le viewer demande le nombre de lignes de la vue (`viewSize`, un `COUNT(*)`), puis ne demande jamais de données quand il dépasse quelques milliards. Un fichier de 154 millions de lignes s'affichait.
- **Correction** (`hybridHandler.ts`, vues à plat seulement) : `viewSize` compte au plus `FLAT_ROW_CAP + 1` lignes (`SELECT COUNT(*) FROM (SELECT 1 FROM vue LIMIT …)`) et renvoie au plus `FLAT_ROW_CAP` = 100 millions. Le comptage s'arrête au plafond : il ne parcourt plus tout le fichier. Vues groupées, filtres et graphes inchangés ; une vue filtrée sous le plafond garde son vrai nombre de lignes. L'essai du 30/11 (plafond du compte à 2 milliards, sans effet) portait sur un plafond trop haut.
- **Vérifié** dans le navigateur (backend `--static` sur `C:\rte-volume`, config de lancement `static-3102-volume`, à côté d'un autre serveur de dev) : `view_hour_big` de Simu 1 (7 milliards de lignes) affiche ses premières lignes ; compteur « 100 000 000 (4 294 967 295) ». Typecheck et lint passent.
- **Non vérifié** : table combinée, exe (non reconstruit le matin de la démo, pour ne pas écraser `release\win-unpacked` utilisé par le lanceur). Visite guidée inchangée : elle utilise les petites données factices.

## Tri sur une colonne de `group_by` : courbe en zigzag (11/12)
- **Défaut** (visite guidée, étapes 3 et 4) : tri par `view_date` dans la grille à plat, puis `group_by view_date` en courbe : les points sortent dans le désordre (83 inversions sur 168). Contourné jusqu'ici dans la visite par un 3ᵉ clic qui retire le tri.
- **Cause** (configuration reçue par le backend, puis SQL rejoué dans DuckDB) : dans la grille, le viewer donne à `view_date` l'agrégat `count` (défaut d'une date). Avec `group_by view_date`, le générateur SQL trie les groupes par `count("view_date")`, identique pour chaque heure ; en `group_rollup_mode: "flat"` (celui de nos courbes), rien ne départage les égalités. Sans agrégat, il trie par `any_value("view_date")`, c'est-à-dire par la date. Avec un `split_by`, même défaut (87 inversions), et sans agrégat le générateur écrit `sum(any_value(date))`, refusé par DuckDB.
- **Correction** (`hybridHandler.ts`, `withGroupSort`) : pour un tri sur une colonne de `group_by` non affichée, le handler retire l'agrégat de cette colonne de la configuration qu'il passe au générateur ; avec un `split_by`, il retire ce tri (groupes en ordre croissant). La configuration du viewer n'est pas modifiée.
- **Vérifié** dans le navigateur (données factices, Simu 1, étapes 3 et 4 rejouées par `restore()`, ordre lu par `view.to_columns()`) : croissant 0 inversion, décroissant entièrement décroissant, `count` imposé en `flat` 0 inversion, `split_by` croissant, `rollup` croissant ; tri par `metric_value` inchangé. Typecheck et lint. **Non vérifié** : exe (à reconstruire), jeu de volume. Visite inchangée (le 3ᵉ clic reste sans effet gênant).

## Rangement des documents (11/12)
- **Besoin** (utilisatrice) : trop de documents, on s'y perd.
- **Archivés** dans `docs/archives/` : `DEMO_11_12.md` (démo passée), `PLAN_TEST.md` (test de l'exe du 03/12, périmé), `etape3_resultats.md` (mesures du 27/11 qui ont décidé l'architecture, reprises dans `ARCHITECTURE.md`). Liens mis à jour (CLAUDE.md, journal).
- **`POC_PLAN.md` raccourci** : état au 11/12, reste à faire avant et après la livraison ; outils de développement déplacés dans le `README.md`, réécrit en anglais (règle de CLAUDE.md) avec la liste des documents.
- **Retiré du plan, gardé ici** :
  - préparation de la démo du 11/12 : plan de la semaine (07 : données de volume réalistes ; 09 : fonctionnalités avancées testées ; 10 : fichier joint, exe 0.4.0, profils LLM de démo) ; fil de la démo (volume, rapport joint dont l'assistant refait une section, aperçu, annulation, tokens, session, feuille de route ; arguments pour DIA² : LLM interne, garde-fous, coût mesuré, outil général) ;
  - retours de la cliente (10/12) : exe 0.2.1 lancé sur son poste (SmartScreen sans conséquence), branché sans difficulté sur leur LLM ; données factices sur une semaine prises pour un défaut de l'outil ;
  - essais du 07/12 (Qwen, `C:\rte-volume-test`) : production mensuelle par filière et défaillance réussies ; puissance et énergie confondues (consigne complétée le 10/12) ;
  - banc des graphes du rapport (09-10/12) : 20 sur 82 avant les corrections, 56 sur 82 après ; première section entière variable avec Qwen, d'où la décision du 10/12 de ne plus ajuster l'assistant à Qwen.
- **Démo du 11/12** : bien passée, DIA² intéressée, le projet continue ; débriefing avec la cliente le même jour (nouveaux points, à traiter après la livraison de la 0.4.0).

## Exe 0.4.0 reconstruit et vérifié (14/12)
- `npm run package` → `release/Dashboard RTE-0.4.0-win.zip` (190 Mo), depuis `9c904c0`. Documents de `Documentation` identiques à `docs/` ; données d'exemple Simu 1 et Simu 2 ; ni profil LLM, ni `.env`, ni session dans le zip. Recherche de `thoth` et `sk-ant-` dans `app.asar` : seulement deux commentaires de type du SDK Anthropic (« Format: `sk-ant-req-...` »), aucune clé ni URL interne.
- **Vérifié dans l'exe** (lancé avec `DASHBOARD_DATA_ROOT=C:\rte-volume`, sans variable LLM ; interface ouverte dans un navigateur sur l'adresse de son backend) : démarrage sans fournisseur ni liste « Preconfigured » ; `view_hour_big` de Simu 1 et de la table combinée (Simu 1 et Simu 2) affichent leurs premières lignes, taille « 100 000 000 (4 294 967 295) » ; étapes 3 et 4 de la visite sur `view_hour_area` avec l'agrégat `count` sur `view_date` en mode `flat` : 168 points dans l'ordre, décroissant dans l'ordre inverse, `split_by scenario_id` dans l'ordre.
- Mode d'emploi non encore daté pour la 0.4.0 : zip à reconstruire après.

## Données d'exemple sur un an (14/12)
- **Besoin** (utilisatrice, pendant la visite guidée) : la cliente avait été déroutée par des données d'exemple sur une seule semaine. Générer une année pour toutes les tables, avec des Parquet de taille raisonnable pour l'exe. Livraison décalée d'un ou deux jours pour l'inclure (décision de l'utilisatrice).
- **Modèle commun** : les formules de `gen-volume-data.ts` (paramètres par pays, séries, `areaValue`, `linkValue`, `h2Value`, `selectSeries`) passent dans `scripts/sim-model.ts`, avec le calcul des vues annuelles de `gen-year-views.ts` (`yearSelect`). Sortie de `gen:volume` + `gen:year` comparée avant et après sur un petit échantillon (2 simus, 2 scénarios) par un condensé de chaque fichier (`bit_xor(hash(ligne))`) : identique, sauf `view_year_area_h2` de Simu 1, dont les valeurs diffèrent au plus de 1,5·10⁻¹⁴ en relatif (ordre des additions en parallèle).
- **`gen:data` réécrit** : année 2026 heure par heure, 2 scénarios, mêmes lieux qu'avant (7 lieux de zone dont `it` sans `_node`, 3 zones H2, 4 liens, 12 groupes thermiques). Simu 2 = variante « plus renouvelable » du modèle. Nouveau : modèle thermique par ordre de mérite (niveau de tension de la France : hiver, pointe du soir, semaines froides, heures de défaillance ; le groupe de base tourne 6 900 h par an, la dernière TAC 40 h). `view_day_area` = moyenne journalière des horaires ; vues annuelles (zone, H2, liens, thermique) calculées depuis les horaires comme `gen:year` ; `view_year_multiple_breakdown` reprise du CSV (déjà annuelle). Ordre des colonnes mélangé par fichier et par simu ; `scenario_id` BIGINT dans les horaires, VARCHAR NULL dans les annuelles. Le script n'efface plus que les dossiers `Simu 1` et `Simu 2` (avant : tout `data/fake`, sessions comprises).
- **Tailles** : 14 Mo par simu (dont 10,4 Mo pour `view_hour_area`, 4 millions de lignes) ; zip de l'exe 217 Mo au lieu de 190 ; génération en 7 s.
- **Vérifications des données** (Simu 1) : consommation de la France de 59 GW en janvier à 37 GW en juillet ; défaillance (LOLD) de la France 21,5 h par an, en janvier, mars, novembre et décembre seulement, 33 h dans Simu 2 ; prix de la France moyen 71 €/MWh, médiane 63, pics à 3 990 pendant la défaillance ; solaire nul la nuit ; nucléaire de la France 269 TWh (229 dans Simu 2) ; pendant la défaillance de la France, les liens importent vers la France ; total annuel (`exp`) égal à la somme horaire divisée par le nombre de scénarios ; 365 jours dans `view_day_area`. Seule valeur négative : `RES_LOAD` (charge résiduelle), normal.
- **Visite rejouée avec Qwen** (dev, navigateur) : démo (7 onglets, « 7 tabs added », moyenne sur les scénarios annoncée, période 2026 citée), heatmap 365 jours × 24 heures, barres par mois (12 groupes ; Qwen a d'abord mélangé les deux simus, puis oublié la conversion en GWh après correction), rapport d'exemple (plan correct pour le prix ; barres par pays sommant les deux scénarios au lieu d'en faire la moyenne). Graphe annuel de la France en 0,2 s.
- **Documents** : visite (période, dates de l'étape 3, heatmap et barres par mois de l'étape 15, rapport de l'étape 24, ordres de grandeur pour repérer une unité ou une somme sur les scénarios), rapport d'exemple (prix mensuel au lieu de journalier, 12 points), mode d'emploi (données d'exemple, ligne de la 0.4.0), README.
- **Exe reconstruit** (`1684415`) : données d'exemple de l'année lues directement dans `resources/sample-data` (pas de copie chez l'utilisateur : rien d'ancien ne reste) ; pas de session, de profil ni de `.env` dans le paquet ; documents identiques à `docs/`. Vérifié dans l'exe : dernière heure 31/12/2026 23:00 (UTC) et première 01/01/2026 00:00 au tri, courbe de la France sur l'année en 0,2 s. Non vérifié dans l'exe : l'assistant (aucun fournisseur configuré dans l'exe).

## Retours de la visite guidée (14/12)

**Besoin** : remarques de l'utilisatrice en rejouant la visite avec les données sur un an.

**Corrections**
- **Menu ⋯** : rogné par le bloc (`overflow: hidden`) pour un texte court ou un bloc étroit. Le menu est maintenant en `position: fixed`, placé par `BlockMenu` sous le bouton, ou au-dessus s'il manque de place, toujours dans la fenêtre ; il se ferme au défilement et au redimensionnement de la fenêtre (il ne suivrait plus son bouton). Position écrite directement dans le DOM : un `setState` dans l'effet était refusé par le lint React.
- **Clic droit** : Electron n'a pas de menu contextuel par défaut. `showEditMenu` (`main.ts`) : couper, copier, coller, tout sélectionner dans un champ de saisie ; copier sur un texte sélectionné ; rien ailleurs.
- **Onglets** : clic molette pour fermer (`auxclick`, `mousedown` sans défilement automatique) ; molette pour faire défiler la liste (haut : vers la gauche, bas : vers la droite, comme Firefox ou VS Code).
- **Rejet annulé ou refait** : `AppStateStore.undo` renvoie si l'étape était un rejet ; la discussion affiche « Changes brought back… » ou « Changes rejected again… ». L'assistant était déjà prévenu dans les deux cas : toute annulation augmente le compteur des changements hors de lui, d'où la note automatique au message suivant.
- **Espacement des barres** : demande « Simu 1 et Simu 2 d'un même mois plus proches, mois plus éloignés » ; l'utilisatrice y arrivait à la main (onglet Style), l'assistant inventait un changement de `group_by` et annonçait un espacement sans rien régler. Le réglage `group_pad` était dans son catalogue, sans explication. Ajout de `FIELD_NOTES` (`catalog.ts`) : sens de `band_inner_frac`, `bar_inner_pad` et `group_pad`, réglages de Perspective, indépendants des données. Essai avec Qwen : « écarte les mois » → `group_pad` 0,5 du premier coup ; la phrase de l'utilisatrice → `group_pad` 0,3 et `bar_inner_pad` 0,1 après un refus (réglage inventé `series_pad`).
- **Rappel de New** : au-dessus du champ de saisie, quand la dernière demande dépasse 40 000 tokens envoyés par appel en moyenne (une question simple : environ 9 000), avec un lien qui démarre une nouvelle conversation. Vérifié en abaissant le seuil.

**Visite** : clic molette et molette (étape 6), menu ⋯ (étape 6), « Changes brought back » (étape 11), rappel de **New** en tête des étapes 13, 16 et 20, étape 15 reprise par l'utilisatrice (heatmap par mois) et complétée (espacement des barres), étape 16 : « nombres entiers, sans abréviation » au lieu du format compact, déjà celui par défaut (vérifié avec Qwen : axe « 60 000 »).

**Vérifications** : typecheck et lint ; dans le navigateur : menu d'un texte court ouvert vers le haut et entier, onglets (molette réelle, clic molette), lignes de rejet, d'annulation et de rétablissement, rappel ; clic droit dans l'exe.

**Réponse vide de Qwen (section D, 14/12)** : après plusieurs demandes, l'utilisatrice a eu « The model returned an empty answer (stop) ». Rejoué en dev avec un journal temporaire : deux fois sur trois demandes de l'étape 24, Qwen a mis **toute sa réponse** (le plan, puis le résumé d'une correction) dans `reasoning`, avec `content: null` et aucun appel d'outil. Jusque-là, la boucle redemandait le résumé une fois par demande, et seulement après au moins un appel d'outil : une deuxième réponse vide, ou une réponse vide sans outil, finissait en erreur. Correction dans `openai.ts` : sans contenu ni appel d'outil, et `finish_reason` = `stop`, le raisonnement (`reasoning` ou `reasoning_content`) devient la réponse. Vérifié par un script hors dépôt sur des réponses simulées (raisonnement seul, contenu présent, appel d'outil, réponse coupée, rien du tout), puis par une demande réelle à Qwen. La relance du résumé reste pour une réponse vraiment vide.

Remarque au passage : pour la consommation annuelle, Qwen a pris `view_day_area`, qui contient des **moyennes** journalières (MW) ; leur somme sur l'année donne une énergie 24 fois trop petite. Il ne l'a pas vu même averti de l'ordre de grandeur attendu. À garder en tête pour le débriefing (les vraies vues journalières du client sont-elles des moyennes ou des sommes ?).


## CI, Release GitHub et tests unitaires (16/12)

**Besoin** (débriefing de la cliente, 11/12) : mettre l'exe en téléchargement sur GitHub (dépôt public depuis la semaine dernière, la cliente y a accès) et ajouter une CI.

**Décisions**
- **Release GitHub** plutôt qu'artefact de workflow : page de téléchargement durable (un artefact expire au bout de 90 jours). Créée en **brouillon** : l'utilisatrice la publie à la main. GitHub Actions est gratuit pour un dépôt public (compte personnel gratuit).
- **Machine Windows** pour la CI et la Release, comme l'exe (DuckDB natif).
- Zip construit uniquement depuis le dépôt : ni profil LLM, ni clé, ni URL interne possible (le contrôle manuel de `app.asar` des livraisons précédentes devient inutile pour ce zip). `--publish never` : electron-builder ne publie rien de lui-même ; la Release est créée par `gh`. Le tag doit correspondre à la version de `package.json`, sinon échec.
- Contenu de `Documentation` inchangé (mode d'emploi, visite, architecture, comparatif des LLM, rapport d'exemple) : le mode d'emploi renvoie à ces fichiers.
- **Vitest 5.1.2** (accord de l'utilisatrice), tests dans `tests/`, typés par `tsconfig.node.json` et soumis au lint. Premiers tests, sans LLM : actions (`parseAction`, `applyAction` : refus, pureté, placement à côté, onglet vide réutilisé), liste blanche des colonnes calculées contre un vrai DuckDB en mémoire (fonctions de fichiers, réglages, agrégats, fenêtres, sous-requêtes, alias, colonnes inconnues refusés ; SQL régénéré stocké), pièces jointes (types refusés, nom sans dossier, nombres masqués, rapport d'exemple). 37 tests, moins d'une seconde.

**Vérifications** : typecheck, lint et tests en local. Un cas de test révélé au passage : `1; DROP TABLE x` est refusé dès l'analyse par DuckDB (« Only SELECT statements can be serialized »), avant notre contrôle « une seule expression » (vérifié avec `1; SELECT 2`). Construction complète depuis une copie propre des fichiers suivis par git (comme la machine de GitHub) : voir ci-dessous.

**Au passage** : `poc` avait un commit de retard sur `main` (« docs: 0.4.0 delivered »), avancée par avance rapide avant ce travail.
- **Construction depuis une copie propre** (fichiers suivis par git, dans un dossier temporaire, mêmes étapes que `release.yml`) : `npm ci`, typecheck, lint, tests, `gen:data`, build, `electron-builder --publish never` → `Dashboard RTE-0.4.0-win.zip` de 217 Mo, comme le zip livré : `Documentation` (6 fichiers), `Simu 1` et `Simu 2`, ni session, ni profil, ni `.env`. Sur ce poste, Node a planté deux fois à des étapes différentes (« Segmentation fault » pendant le lint, « Illegal instruction » pendant l'empaquetage), puis réussi à la relance : problème du poste, pas reproductible ; à surveiller sur la machine de GitHub.
- **Reste** : pousser `poc` (CI), puis poser un tag pour la première Release (décision de l'utilisatrice).


## Comparatif avec Lumen AI (16/12)

**Besoin** (débriefing de la cliente, 11/12) : comparer Dashboard RTE à Lumen AI (HoloViz) : capacité à traiter 20 Go, export de session, feuille de route ; essai réel de l'utilisatrice avec Qwen, peut-être présenté à l'oral le 18/12.

**Livrables**
- `docs/COMPARATIF_LUMEN.md` : document pour la cliente (tableau comparatif, volume, sauvegarde, feuille de route, points forts et faibles, recommandation, section 9 réservée à l'essai), chaque affirmation marquée [doc], [code], [mesure] ou [supposition], sources en fin de document.
- Hors dépôt, `C:\lumen-test` : environnement Python 3.14 (`.venv`, 945 Mo, accord de l'utilisatrice), **Lumen 1.4.1** (01/12/2026), versions figées dans `requirements-lock.txt` ; `lancer_lumen.py` (une vue DuckDB par fichier et tables combinées `all__…` avec `simu`, comme chez nous ; URL et modèle par variables d'environnement, clé saisie au lancement, rien d'écrit) ; `ESSAI_LUMEN.md` (procédure, 13 demandes, grille de notes).

**Constats** (documentation, code installé, GitHub)
- Python 3.11 à 3.14, BSD-3, statut « Production/Stable » ; 1.0 le 28/01/2026, une version tous les 2 à 3 mois.
- DuckDB lit les fichiers sur place (`CREATE VIEW … read_parquet`), comme nous. Serveur compatible OpenAI : `--provider openai --provider-endpoint <url>/v1`, ou `lmai.llm.OpenAI(endpoint=…)` en Python.
- Envoyé au LLM : types, plages, valeurs fréquentes de chaque table (statistiques exactes jusqu'à 1 M de lignes, sinon échantillon de 10 000) et un aperçu Markdown des lignes de chaque résultat (`format_exploration_result`). Réglage `share="schema"` seulement sur `branch_2.0` (PR 2578, 2582).
- Explorations perdues au rechargement de la page ; export notebook, rapports en HTML et Word. Sauvegarde des sessions : PR 2085 non fusionnée.
- Pas de feuille de route publiée ; la 2.0 (`branch_2.0`) apporte FlowDash (tableaux de bord, catalogue, dépôts, droits), jointures déduites, contrôle du partage, et retire les tableaux de bord YAML de la 1.x. Aucune date.

**Mesures** (DuckDB 1.5.6 de Lumen, `DuckDBSource` sans interface, `view_hour_big` de 7,05 milliards de lignes par simu) : vues de deux simus 1,5 s ; comptage 0,5 s ; série filtrée 0,9 s ; même série sur la table combinée 1,6 s ; couples `metric_id` × `metric_location` 25 s ; échantillon `USING SAMPLE … PERCENT (system)` du type de celui des statistiques de Lumen : **229 s** ; mémoire 0,7 Gio.

**Vérifications** : `lumen-ai serve` sur deux fichiers factices et `lancer_lumen.py` sur `Simu 1` et `Simu 2` avec un faux point d'accès LLM : page ouverte, « custom OpenAI-compatible endpoint » reconnu, échec de connexion attendu ; 30 tables créées (vérifié hors interface). **Non vérifié** : la liste des tables de l'onglet « Select data to explore » restait vide sans LLM ; aucune demande réelle (essai de l'utilisatrice). Variante avec `truststore` (certificats Windows) vérifiée au niveau de la ligne de commande seulement.

**Premier essai de l'utilisatrice (16/12)** : démo avec Qwen, Lumen brut. Un seul graphe (Albanie) au lieu d'un onglet par pays (l'étape de validation de Lumen l'a relevé), et jointure de `simu_1__view_hour_area` et `simu_2__view_hour_area` sur le lieu et la date sans `scenario_id` (scénarios mélangés). Cause : Lumen ne reçoit que les noms et statistiques des tables, alors que notre consigne explique simus, tables combinées et moyenne sur les scénarios ; et son agent Vega-Lite ne fait plusieurs graphes (affichés en onglets) que si on le demande explicitement.
- Option `--context` de `lancer_lumen.py` (hors dépôt) : le texte de `contexte_simus.md` (parties génériques de notre consigne, en anglais : simus, tables combinées, colonnes, valeurs à vérifier, scénarios, `scenario_stat`) est ajouté au bloc `instructions` des consignes du planificateur, de l'agent SQL et de l'agent Vega-Lite (`template_overrides` de classe, `{{ super() }}` gardé) ; descriptions des tables par `metadata` de `DuckDBSource` ; pour l'agent Vega-Lite, une règle « un onglet par … = un graphe par valeur ». Vérifié : texte présent dans les trois consignes rendues (variables manquantes tolérées pour le rendu), instances qui héritent des surcharges, descriptions dans les métadonnées, lancement avec un faux LLM. Pas encore essayé avec Qwen.
- Procédure et comparatif : chaque demande en deux passes, brut puis avec contexte ; à dire à la cliente que ce contexte est à écrire par l'utilisateur dans Lumen, intégré dans Dashboard RTE.

**Analyse du 3e essai de la démo (17/12)**, export `Simu_Load_by_Country.ipynb` (hors dépôt) : onglets par pays du premier coup, mais résultat faux et page plantée après 3 min.
- SQL : `UNION ALL` de `simu_1__view_hour_area` et `simu_2__view_hour_area` filtrées sur `LOAD`, avec `1 AS scenario_id` et `2 AS scenario_id` : les scénarios 0 et 1 sont mélangés (sans moyenne) et la « légende Scenario » désigne les simus ; `all__view_hour_area` ignorée.
- Les 7 spécifications Vega-Lite sont identiques (même empreinte) : aucun filtre de pays, chaque onglet montre les 7 pays ; `al_node` intitulé « Algeria ».
- 245 280 lignes (7 lieux × 8 760 h × 2 scénarios × 2 simus, plafond `sql_limit` de Lumen : 1 million), courbe avec un point par ligne, étiquettes de valeur à la première et à la dernière date (une trentaine empilées) ; 7 onglets + « All » = 14 graphes, environ 3,4 millions de points dans le navigateur : page saturée puis plantée, exploration perdue (pas de sauvegarde).
- Le texte de la réponse (« tous les pays ensemble ») décrivait en fait correctement chaque graphe ; c'est le découpage en onglets qui trompait. Notebook trouvé dans le menu d'une exploration (panneau de gauche), pas dans « Export Charts as ».
- Reporté dans la grille (D1 brut, essai 3) et dans la section 9 du comparatif (analyse, points faibles).

**Tokens dans Lumen (17/12)** : la 1.4.1 compte l'usage renvoyé par le serveur à chaque appel (`llm.usage`, `UsageCollector` ; `stream_options.include_usage` ajouté en flux pour les fournisseurs OpenAI) mais ne l'affiche nulle part dans l'interface. `lancer_lumen.py` (hors dépôt) lance un fil qui lit `ui.llm.usage` chaque seconde (l'objet change si le fournisseur est changé dans l'interface ; les agents partagent le LLM de l'interface) et écrit une ligne `[tokens]` (appels, entrée, sortie, cache de la dernière demande, totaux) après 4 s sans nouvel appel. Vérifié avec un faux serveur compatible OpenAI (script hors dépôt, usage fixe) : appel de test au démarrage (sans flux) puis 3 appels d'une question, dont un en flux avec `include_usage`, tous comptés. Avec Qwen : à voir si le serveur renvoie l'usage en flux.

**D2 brut, essai 1 (17/12)** : annulé par l'utilisatrice après près de 8 min. Console (`DEBUG:lumen.util`) : le planificateur (`Planner._make_plan`) rend une consigne qui décrit les agents et attend un plan structuré, avec pour seul outil `request_clarification` (`make_clarification_llm_tool`). Qwen appelle `SQLAgent` comme une fonction ; réponse « Unknown tool 'SQLAgent'. Valid tools: request_clarification. » ; même appel répété jusqu'à « Tool budget exhausted after 16 rounds » (`DEFAULT_MAX_TOOL_ROUNDS`), deux fois (`plan_retry_feedback` : une nouvelle tentative du plan). Une clarification posée et répondue au passage. Limites de Lumen relevées dans le code : 120 s par appel au LLM, 16 tours d'outils par appel, `max_request_llm_calls` 40 et `request_timeout` 300 s pour une requête SQL, `query_timeout` 60 s, 3 relances sur réponse illisible ; aucune limite pour une demande entière, pas de pause Continue / Stop comme chez nous. Reporté dans la grille et le comparatif (section 9, points faibles).

**D2 brut essai 2 et D3 brut essai 1 (17/12)**
- D2, essai 2 (grille de l'utilisatrice) : tableau en 15 s sur `all__view_year_area` (scénarios agrégés) ; après la relance « sur `all__view_hour_area` », réponse sur `simu_1__view_hour_area` et `simu_2__view_hour_area_h2` : moins bon après la relance.
- D3, essai 1 : courbe du premier coup sur `all__view_hour_area`, mais filtrée sur `DEMAND_BY_TECHNOLOGY`. Après la relance « prendre `LOAD` », export `France_Consumption_Load.ipynb` (hors dépôt) : requête sur `all__view_day_area`, `AVG(metric_value)` par `simu` et `view_date`, `fr_node`, `LOAD` ; ni graphe ni agent Vega-Lite dans le plan (requête, résumé, validation).
- Calcul juste : une ligne par scénario et par jour (vérifié : 365 jours × scénarios 0 et 1 pour `fr_node` `LOAD`), donc `AVG` = moyenne sur les scénarios ; la table journalière factice contient la moyenne des 24 h (1er janvier, scénario 0 : 56 563 = moyenne horaire ; la somme ferait 1 357 510). Lumen ne l'a pas vérifié. Moyenne ou somme sur la journée : puissance moyenne (MW) ou énergie (MWh), selon la question (question ouverte à la cliente sur ses vues journalières).
- Nouvelle exploration : fonctionnement prévu (`_execute_plan` de `lumen/ai/ui.py`) : un plan dont une étape produit une requête (`pipeline`) dans une exploration qui en a déjà une crée une nouvelle exploration, rangée sous la parente si c'est une suite. La courbe reste dans la parente ; rien ne l'indique dans la réponse. L'utilisatrice a cru le graphe supprimé.
- Reporté dans la grille (remarques de D3, note mise à 2 par l'utilisatrice) et dans le comparatif (section 9 : paragraphe et lignes D2, D3 ; point faible « une correction crée une nouvelle exploration »).

**Correction en place (bouton ✨) avec Qwen (17/12)**
- Lumen a deux façons de corriger : par la discussion (classement de la demande en suite `direct`, `derived` ou `new` ; l'agent SQL reçoit la requête précédente, « Previous: … », et la conversation ; toute nouvelle requête ouvre une exploration, le graphe doit être replanifié) ou par le bouton ✨ d'un résultat (`controls/revision.py` : `actor.revise`, modifications ligne par ligne au format `RetrySpec`, différences affichées, résultat modifié en place). Pour un graphe, le ✨ envoie aussi une image PNG du graphe ; le refus « At most 0 image(s) » de notre serveur n'est pas reconnu par `IMAGE_CAPABILITY_ERROR` de Lumen (non essayé).
- ✨ sur la requête SQL de D3 : « Failed to generate revisions / Maximum number of retries exceeded », erreur 400 du serveur sans motif dans la trace de Lumen.
- Option `--debug-400` ajoutée à `lancer_lumen.py` (hors dépôt) : remplace `AsyncCompletions.create` d'`openai` pour écrire, sur une erreur 400, la forme de la demande (paramètres, noms des outils et du schéma, rôle des messages ; ni clé ni texte) et le corps de la réponse. Vérifiée avec un faux serveur (400 avec et sans motif).
- Résultat : demande avec un seul message `system`, outil `apply_filter`, réponse « No user query found in messages. » (modèle de conversation de Qwen 3). Cause : `RevisionControls._revise` passe `task.history` comme conversation ; il était vide, donc la consigne de révision n'est que dans le message système. Incompatibilité entre Lumen et ce serveur.
- Reporté dans la grille (D3), dans le comparatif (section 9 et point faible). Rustine ajoutée au lanceur à la demande de l'utilisatrice : option `--add-user-message` (même enveloppe de `AsyncCompletions.create`), qui ajoute un message utilisateur neutre à une demande qui n'en a pas et l'écrit en console (`[fix]`). Vérifiée avec un faux serveur qui refuse les demandes sans message utilisateur ; pas encore avec Qwen. Résultats obtenus avec elle à distinguer dans le comparatif (Lumen modifié).
- Essai avec Qwen, D3 brut essai 2, lancé avec `--debug-400 --add-user-message` : correction par le ✨ de la requête, `[fix]` affiché, requête corrigée en place (`all__view_hour_area`, `fr_node`, `LOAD`, `AVG` par `simu` et `view_date`) et graphe redessiné dans la même exploration (export `France_Consumption_by_Simu.ipynb`, hors dépôt). Graphe vérifié par l'utilisatrice sur l'axe vertical, comparé à des valeurs calculées sur les fichiers (`LOAD` : 36 000 à 60 000 ; `DEMAND_BY_TECHNOLOGY` mélangé : 6 000 à 9 000). Retour de l'utilisatrice : peu intuitif de corriger par un bouton plutôt que dans la discussion. Reporté dans la grille et le comparatif (résultat avec Lumen modifié signalé).

**D4, D5 et questions de clarification (17/12)**
- D4 brut essai 1 (grille de l'utilisatrice) : `LOAD` donné dans la demande, barres justes mais simus empilées ; plusieurs messages pour les avoir côte à côte. ✨ sur le graphe : « Failed to generate revisions » ; `VegaLiteAgent.revise` joint une image PNG (`_prepare_vision_messages`, `vl_convert` installé) et le refus « At most 0 image(s) » du serveur n'est pas reconnu par `IMAGE_CAPABILITY_ERROR` (vérifié : l'expression ne le reconnaît pas). Contournement possible : modifier la spécification Vega-Lite dans l'éditeur (`xOffset` sur `simu`). Option `--no-images` proposée, non faite.
- D5 brut essai 1 : Lumen demande la table ; puis boucle « Unknown tool 'SQLAgent' », question « outils non disponibles ». Page figée : processus inactif (0 s de processeur en plus), page sans réponse en 60 s, Ctrl+C, Échap sans effet ; arrêté de force. Cause du blocage non établie (pas le mode sélection de la console ; `request_clarification` attend la réponse sans bloquer). Lumen écoute sur `0.0.0.0:5006` malgré `address="127.0.0.1"` : à vérifier.
- D5 brut essai 2 : questions, puis « les outils d'analyse (SQLAgent, MetadataLookup, TableListAgent) ne sont pas disponibles ».
- Cause commune à D2 essai 1 et D5 : `Planner._check_clarification_needed` (consigne `clarification_check`) ; si le modèle juge la demande ambiguë, `_make_plan` ajoute l'outil `request_clarification` (seul endroit) et le plan passe par une boucle d'outils ; Qwen y appelle les agents comme des outils. Sans clarification, le plan est demandé directement (réussites de D1, D3, D4). Option `--no-clarification` ajoutée à `lancer_lumen.py` (hors dépôt) : remplace la méthode par un « non » écrit en console (`[fix]`). Vérifiée hors interface ; pas encore avec Qwen.
- Trace : le serveur annonce le modèle `qwen3.5` (vLLM 0.23) ; nos documents disent Qwen 3.6, à vérifier. Après D5 : 116 appels et 393 000 tokens d'entrée depuis le lancement.
- Reporté dans la grille (D5 essais 1 et 2, option en 2.4 quater) et dans le comparatif (section 9 : paragraphe, lignes D4 et D5 ; point faible).

**D9 brut essai 1 (18/12)** (jointure ; exports `France_Exchange_Profile.ipynb` et `Hourly_Exchanges_During_Failure.ipynb`, hors dépôt)
- Résultat attendu, calculé sur les données factices : `view_hour_area` (`LOLD > 0`, `fr_node`) relié à `view_hour_link` (`FLOW_LIN`) par simu, scénario et date ; défaillances seulement de 17 h à 23 h (43 heures-scénarios dans la Simu 1, 66 dans la Simu 2) ; importations au maximum sur chaque liaison (3 040, 2 850, 2 660 MW ; `fr_uk_link` −3 800, positif de xx vers yy), identiques pour les deux simus.
- 1re réponse : `simu_2__view_day_area` des deux côtés (journalière : `EXTRACT(HOUR)` toujours 0), lignes `{(fe_type,echanges)}` au lieu de `view_hour_link`, `metric_id` non filtré (importations et exportations moyennées ensemble), jointure sur la date seule, Simu 2 seule.
- Relance 1 par le ✨ de la requête (avec indices) : « Expecting ) » ; `RetrySpec` est une liste de modifications ligne par ligne (`apply_changes`), mal numérotées par Qwen pour une réécriture presque complète ; `SQLAgent.revise` redonne l'erreur 2 fois puis abandonne. Le ✨ convient aux retouches (D3).
- Relance 2 dans la discussion (mêmes indices) : tables horaires, `FLOW_LIN`, jointure sur `scenario_id` et `view_date`, moyenne par heure et liaison ; mais `lold_hours` lu dans `simu_1__view_hour_area` et échanges dans `simu_2__view_hour_link`. Vérifié : les 43 heures de défaillance de la Simu 1 sont toutes parmi les 66 de la Simu 2, d'où des chiffres égaux à ceux attendus (coïncidence du modèle factice). Signe de `fr_uk_link` non expliqué ; pas de graphe. Note 0, « 1 après 2 relances ».
- Reporté dans la grille (D9 brut essai 1) et dans le comparatif (section 9 : paragraphe, ligne du tableau ; point fort « SQL libre » nuancé ; point faible du ✨ complété). Reste l'essai 2 sans indice.
- D9 brut essai 2 (sans indice, export `LOLD_Hourly_Exchanges_Profile.ipynb`) : `simu_1__view_hour_area` seule ; heures `LOLD > 0` de `fr_node` justes (mais `DISTINCT view_date` sans `scenario_id`) ; « échanges » = lignes `breakdown_properties LIKE '%echanges%'` de `al_node`, `ch_node`, `de_node`, `es_node`, `it`, `uk_node` (soldes de ces pays avec tous leurs voisins), `metric_id` non filtré, jointure sur la date seule, moyenne de tous les pays par heure ; `view_hour_link` jamais utilisée ; pas de graphe. Note 0. Reporté dans la grille et le comparatif (« faux 2 fois sur 2 sans indice »).
- D13 (conservation du travail, 18/12) : Lumen 1.4.1 n'a aucune fonction de rechargement (code : export `.ipynb` dans `ui.py` et `report.py`, HTML et Word pour un rapport ; la fenêtre de sources n'accepte que des données et des `.md`/`.txt`). Page fermée puis rouverte, Lumen lancé : explorations retrouvées, car `lancer_lumen.py` crée un seul `ExplorerUI` et le sert par `show()` (`_create_view(server=True)` renvoie la même page à chaque connexion) : état en mémoire du processus, partagé par tous les onglets. Lumen relancé : explorations perdues, tables recréées par le lanceur. Note 1 dans la grille ; reporté dans le comparatif (section 5, ligne du tableau de la section 9).
- D1 avec contexte (18/12, essai 1, 56 s, export `Charge_Simu_1_et_2_par_Pays.ipynb`) : `SELECT simu, metric_location, AVG(metric_value) FROM all__view_year_area WHERE metric_id = 'LOAD' AND scenario_stat = 'exp' GROUP BY simu, metric_location` (une ligne par simu et lieu, donc l'AVG ne fait rien) ; 7 graphes Vega-Lite en barres, `filter: datum.pays === '<lieu>'` chacun. Vérifié sur les fichiers : `exp` de fr_node = 410 022 168 (Simu 1) et 426 423 055 (Simu 2), égal à la moyenne horaire × 8 760. Note 2 (al_node « Algeria », colonne « consommation_moyenne » pour un total annuel). Reporté dans la grille et le comparatif (section 9 : paragraphe et colonne « avec contexte »).
- D3 avec contexte (18/12, essai 1, 50 s, export `France_Consumption_by_Simu.ipynb`, même nom qu'en brut) : `SELECT simu, view_date, AVG(metric_value) FROM all__view_hour_area WHERE metric_location = 'fr_node' AND metric_id = 'DEMAND_BY_TECHNOLOGY' AND scenario_stat IS NULL GROUP BY simu, view_date` ; `scenario_stat` est toujours vide dans les tables horaires (filtre sans effet) ; 15/01 12 h, Simu 1 : 16 lignes de technologies (moyenne 8 314) au lieu de LOAD (58 268,4). Spécification Vega-Lite : `transform: filter datum.metric_location == 'fr_node'` sur un résultat sans `metric_location` → aucune ligne, graphe vide ; plus une fenêtre min/max de dates et une étiquette de fin de courbe. Note 0.
- D5 avec contexte (18/12, essai 1, export `Monthly_Prices_France.ipynb`, lancé avec `--no-clarification`) : deux CTE sur `simu_1__view_hour_area_h2` et `simu_2__view_hour_area_h2`, `metric_id = 'MRG_PRICE' AND metric_location = 'v_me_h2_long_fr_node'`, AVG par mois, UNION ALL avec 'Simu 1'/'Simu 2'. Vérifié : prix électricité `fr_node` (`view_hour_area`) janvier 158,2 / 187,7 ; prix H2 111,8 / 120,7 (celui tracé). Deuxième graphe filtré sur Simu 1. Note 0 (faux mais plausible), ramenée à 1 par l'utilisatrice : interprétation possible, et Dashboard RTE n'empêche pas non plus ce choix de lieu. Le déblocage vient de `--no-clarification`, pas du contexte.
- D9 avec contexte (18/12, essai 1, 40 s, export `France_Exchange_Profile.ipynb`) : `lold_hours` = `SELECT DISTINCT view_date` de `all__view_hour_area` (LOLD > 0, fr_node ; 66 dates distinctes) ; jointure `all__view_hour_link` sur `view_date` seule, liaisons `de_fr`, `es_fr`, `fr_uk`, `ch_fr` (seul `metric_id` de la table : FLOW_LIN), AVG par heure et liaison, puis pivot. Rejoué sur les données factices : ch_fr 1 062 à 1 614, de_fr 1 462 à 1 740, es_fr 1 218 à 1 576, fr_uk −1 294 à −1 773 ; attendu (jointure sur simu, scenario_id, view_date) : 3 040, 2 850, 2 660, −3 800 à toutes les heures, dans les deux simus. Pas de graphe. L'export contient aussi `france_consumption_heatmap_data` (D6) : même mécanisme que pour D10 (tables dérivées accumulées dans les sources de la session). Note 1.
- D6 avec contexte (18/12, 20 s, note 3 de l'utilisatrice, export `France_Consumption_Heatmap.ipynb`) : `simu_1__view_hour_area`, `fr_node`, `LOAD`, AVG par mois et heure (sur les jours et les 2 scénarios). Vérifié : 288 cases, 34 378 à 67 333 (titre « 34k-67k » juste) ; janvier 19 h 67 333, juillet 4 h 34 596. Seul défaut : unité « kWh » inventée (puissance moyenne, unité inconnue).
- D10 avec contexte (18/12, 15 s, export `France_Load_Curve.ipynb`) : `SELECT simu, pays, consommation_moyenne FROM load_consumption_by_country_simu WHERE simu = 'Simu 1' AND pays = 'fr_node'` (table dérivée de D1, alors que D10 a été posée par « Nouvelle exploration » et que l'exploration de D1 avait été supprimée. Code : `_sync_sources` (`ui.py`) ajoute les sources de chaque exploration à `global_context["sources"]` sans jamais en retirer, et coche les nouvelles tables dans `visible_slugs` ; `_propagate_sources_to_exploration` les recopie dans l'exploration active ; `_delete_exploration` ne retire que l'élément de l'arbre. Les tables dérivées s'accumulent donc pour toute la session ; le rangement par exploration, `provenance_chain`, ne les isole pas dans ce cas) ; une ligne. Vega-Lite : `x: view_date` (absente), agrégat par `view_date`, ligne → vide. Note 0.
- **Fin de l'essai de Lumen (21/12)**. Réunion du 18/12 : la cliente arrête les essais de Lumen, notamment parce qu'il ne gère pas certaines questions sur les fichiers de 20 Go (regroupement sur `view_hour_big` arrêté au bout de 3 min 30 sans résultat). Non faits : D10 brut, D11 et D12 avec contexte ; un seul essai par passe pour la plupart des demandes. Comparatif clos : section 9 (avertissement « essai incomplet, Lumen modifié à trois endroits, forces d'exploration ponctuelle non évaluées », tableau complété depuis la grille, impressions et conclusion), section 8 (décision de RTE), section 1 et section 7 (volume, SQL libre nuancés par l'essai). `docs/POC_PLAN.md` : point 2 du débriefing terminé. Lumen et son cache de statistiques restent dans `C:\lumen-test` et `%LOCALAPPDATA%\lumen` jusqu'à décision de l'utilisatrice.
- **Mêmes demandes dans Dashboard RTE (21/12)**, pour remplir la colonne Dashboard RTE du comparatif (demande de l'utilisatrice : Lumen choisissait-il plus souvent une mauvaise table ?). `scripts/check-exe-assistant.mjs` : option `--fresh` (nouvelle conversation, `assistantReset`, avant chaque demande de `--prompts`, et configuration complète des graphes ajoutés) ; correction d'un plantage du script sur un bloc de texte (`b.config` absent). Exe 0.4.0, Qwen, `DASHBOARD_DATA_ROOT` = `data/fake`, demandes D2 à D10 de la grille de Lumen (D9 et D10 relancées après le plantage). Démo 22 s ; D2 11 s ; D3 33 s (`metric_value / 2` en somme, par `view_date`, `split_by simu`) ; D4 19 s (`all__view_year_area`, avertissement de mélange sur `scenario_stat`, filtre `exp` ajouté seul) ; D5 19 s (`MRG_PRICE` de `fr_node`, `avg` par `date_trunc('month')`) ; D6 13 s ; D7 17 s (`scenario_id == 0`, somme, tri décroissant) ; D8 17 s (pays absent dit, onglet de texte en trop) ; D9 71 s (jointure refusée en citant la règle, trois replis proposés) ; D10 13 s (**courbe chronologique sans prévenir** que la monotone est impossible : la règle 6 de la consigne n'est pas suivie). Valeurs rejouées sur les fichiers : conformes. 8 justes sur 8 faisables, 1 substitution silencieuse.

## Nouveau backlog et ménage du plan (21/12)

**Besoin** : récapitulatif de la cliente après la réunion du 18/12 (nouveau backlog) ; `POC_PLAN.md` daté du 16/12 et trop long.

**Fait**
- `POC_PLAN.md` : état au 21/12 ; points terminés retirés (CI et Release, comparatif Lumen) ; « Reste à faire » remplacé par le backlog du 18/12 (instructions dans un fichier externe, export HTML et SVG, Antares Web et ouverture par chemin, modèles de tableaux de bord par étude, outil d'accès aux données pour l'assistant, images de graphes, « view config » dans le contexte, vidéo de démonstration ; hors périmètre : utilisateurs simultanés) ; décisions et fonctionnalités raccourcies (détail ici, dans les sections de chaque fonctionnalité). 23,5 Ko → 21 Ko (le reste est surtout dans les pièges techniques et les problèmes connus, gardés).
- Signalé : le serveur Qwen s'annonce `qwen3.5` dans les traces du 17/12, nos documents disent Qwen 3.6 (à vérifier).
- Questions envoyées à l'utilisatrice sur le backlog (ordre, export HTML, Antares Web, accès aux données et confidentialité, « view config », modèles, vidéo, points absents du backlog).
- Réponses de l'utilisatrice (21/12) : c'est bien Qwen 3.6, même si le serveur s'annonce `qwen3.5`. Réunion suivante le 08/01, 7 jours de travail d'ici là. Priorités : instructions (profil par défaut = partie métier Antares de la consigne, profils et instructions de session modifiables dans l'application), graphes impossibles (corrigés plutôt que documentés), vidéo (moins de 1 min 30, sans voix, cartons), export (HTML interactif et figé, PNG à défaut de SVG). Accès aux données : case à cocher décidée par l'utilisateur. Sessions : chemins enregistrés, modèle de session, simulations de dossiers différents. Antares Web : attendre l'API. View config : exemples `view_config_*.yml` (hors dépôt) et dépôt GEMS-ViewsBuilder.
- Exports de Perspective (`docs/perspective/perspective_bases.md`) : `html`, `plugin` (PNG pour un graphe, texte pour la grille), CSV, JSON, Arrow ; pas de SVG.

## Instructions de l'assistant (21/12)

**Besoin** (backlog du 18/12, priorité 1) : des instructions écrites par l'utilisateur et lues par l'assistant, pour que l'outil serve à d'autres activités qu'Antares. Un **profil** par utilisateur (sur le poste, plusieurs profils nommés, un actif) et des instructions de **session** (dans le `.rtedash`), modifiables dans l'application ; la partie métier Antares de la consigne devient le profil par défaut ; codes couleur à respecter.

**Décisions** (plan validé par l'utilisatrice le 21/12)
- Partage de la consigne : la présentation (« sorties d'Antares, un dossier par simulation »), les colonnes habituelles, les lieux (`fr_node`), les libellés `fe_type`, capacité installée contre production, la section « Scenarios and statistics » et la règle 3 (moyenne sur les scénarios) passent dans le profil « Antares » (`src/backend/assistant/defaultProfile.ts`). `prompt.ts` garde des règles génériques : nouvelle règle 3 (suivre les instructions de l'utilisateur, sans passer outre les règles 1 et 9), règle 4 générique (une colonne de dimension à plusieurs valeurs est filtrée, mise sur un axe ou moyennée, « comme la demande ou les instructions le disent » ; énergie sommée, niveau moyenné), section « Averaging over the values of a column » (mécanique `"<mesure>" / N`, `CASE "simu"`). Les exemples des descriptions d'outils (`metric_id`, `fr_node`) restent : ce ne sont que des exemples.
- Note après le plan d'un rapport (`attachment.ts`) : points 2, 4 et 5 rendus génériques (capacité citée en exemple, libellés par colonne calculée, plusieurs valeurs « comme les instructions le disent »).
- **Avertissements des outils** (`tools.ts` : mélange de valeurs, moyenne sur plusieurs pas de temps, table trop grosse) : ils parlent encore de scénarios et de `metric_value / N`. Laissés tels quels (choix A proposé à l'utilisatrice) : ils ont été ajoutés parce que Qwen suit mieux une règle rappelée au moment du graphe, et ils restent au conditionnel (« if they are scenarios »). Les rendre génériques (choix B) reste possible, avec un essai de plus.
- Place des instructions dans la consigne : section « # The user's instructions » après les règles de l'application et avant la liste des plugins ; profil (« General instructions (profile "X") »), puis « Colour codes » (une ligne `- libellé: #rrggbb`), puis instructions de session (prioritaires). Consigne reconstruite à chaque demande : une modification sert dès le message suivant.
- **Codes couleur** : demandés par l'utilisatrice comme une interface dédiée plutôt que du texte : une ligne par code, libellé d'une ligne, sélecteur de couleur et champ texte qui accepte `#rrggbb`, `#rgb`, `rgb(r, g, b)` et `rgba(...)` (`parseColor`, partagé par l'interface et le backend), enregistrés en `#rrggbb` (forme acceptée par les réglages de couleur de Perspective). Profil par défaut : 63 couleurs relevées dans les graphes Plotly du rapport d'exemple du client (noms des courbes et couleurs seulement : filières, échanges `ech_XX` renommés « Echanges avec XX », pays nommés « France (fr) » ; couleurs par défaut de Plotly et séries propres à un graphe écartées). Consigne : appliquer un code quand une colonne affichée correspond ; une couleur se règle par colonne, pas par valeur d'un `split_by` : ne pas réorganiser un graphe pour ses seules couleurs sans demande, et le dire.
- **Stockage** : `instruction-profiles.json` dans le dossier de l'application (Electron), écrit par fichier temporaire puis renommage ; fichier illisible mis de côté (`.unreadable`) et profil par défaut utilisé ; en dev dans un navigateur, en mémoire. Profils contrôlés en entier (`parseInstructions` : 30 profils, noms uniques sans distinction de casse, 20 000 caractères, 200 couleurs, libellés et noms ramenés à une ligne). Instructions de session : 10 000 caractères, champ `instructions` facultatif du `.rtedash` (absent s'il est vide), sans changement de version du format ; les modifier est une modification non enregistrée de la session, hors de l'historique d'annulation.
- **Interface** : lien **Instructions** dans l'en-tête du panneau de l'assistant, fenêtre en deux onglets (**Profile** : profil actif ou **None**, New, Duplicate, Reset to default, Delete en deux clics, nom, instructions générales, codes couleur ; **This session**). Brouillon local, enregistré par **Save** ; **Close** avec des modifications demande un second clic. Pas de `prompt()` ni de `confirm()` (non fournis par Electron).
- Ouverture d'une session qui contient des instructions : le message d'ouverture le signale (elles peuvent venir d'un collègue). Elles sont des consignes, pas des données : la règle 9 (données non fiables) ne s'y applique pas ; l'assistant n'agit de toute façon que par ses outils contrôlés.

**Vérifications**
- `npm run typecheck`, `npm run lint`, `npm test` : 52 tests, dont 15 nouveaux (`tests/instructions.test.ts` : couleurs, contrôle des profils, sessions avec et sans instructions, stockage, consigne sans mots du métier Antares quand il n'y a pas de profil).
- Navigateur (`npm run dev`) : fenêtre ouverte avec le profil Antares et ses 63 couleurs ; couleur tapée `rgb(10, 200, 30)` convertie en `#0ac81e` ; instructions de session enregistrées (session marquée modifiée) ; New, Duplicate, Delete en deux clics, profil **None** enregistré (`active: null`) ; couleur `url(evil)` refusée par le backend.
- **Non-régression (exe reconstruit, Qwen, `data/fake`, 21/12)** : `scripts/check-exe-assistant.mjs --demo --fresh` avec deux demandes de suite. **8 vérifications sur 8.**
  - Démo : 30 s, 26 actions, aucun refus, 7 onglets « Pays (code) », `all__view_day_area`, `split_by simu` (comme avant). La réponse dit « moyenne (`avg`) » sans parler de scénarios.
  - « Nombre d'heures de défaillance (LOLD) de la France par mois, Simu 1 » : 24 s ; avertissement de mélange sur `scenario_id`, puis somme de `metric_value / 2` par mois, et moyenne sur les 2 scénarios annoncée. La règle des scénarios passe bien par le profil.
  - « Production annuelle de la France par filière, Simu 1, en barres, avec mes codes couleur » : 235 s, 15 actions (1 refus) ; `view_year_area`, `GENERATION_BY_TECHNOLOGY`, `scenario_stat = exp` ajouté après l'avertissement. **Couleurs non appliquées** : l'assistant explique qu'une couleur se règle par colonne et propose un graphe par filière. Libellés `{(fe_type,…)}` laissés bruts, alors que le profil demande une colonne calculée. Plusieurs reconstructions du graphe (`split_by` essayé puis retiré) expliquent la durée.
- Défaut de manipulation : `npm run package` a réécrit `release/Dashboard RTE-0.4.0-win.zip` avec ce build non livré (version encore 0.4.0 dans `package.json`). Le zip livré reste sur la Release GitHub v0.4.0. Pour un simple essai, construire avec `electron-builder --dir`.
- Suites possibles : avertissements des outils rendus génériques (choix B) ; codes couleur appliqués par l'application plutôt que par le LLM (par exemple une colonne calculée par valeur de `split_by`, ou une palette de Perspective, à étudier).
- **Étude : codes couleur appliqués par l'application (21/12)**.
  - Dans `viewer-charts` (fonction qui choisit la couleur d'une série, dans le JS livré), `columns_config[<colonne agrégée>].palette`, une chaîne `linear-gradient(to right, c1, c2, …)` dont les couleurs n'ont pas de pourcentage, donne à la série d'index `splitIdx` la couleur `palette[splitIdx % n]`. À défaut, `color` donne une couleur unique.
  - Vérifié dans le navigateur : Y Bar sur `simu_1__view_year_area`, `split_by` sur une colonne calculée `regexp_extract(…fe_type…)`, palette de 5 couleurs. Les 17 filières sont prises dans l'ordre alphabétique (battery, biomass, dsr…) et la palette se répète.
  - Le catalogue des plugins traduit déjà `Palette` en réglage `Color` : l'assistant pourrait le régler, mais il devrait trier les valeurs lui-même.
  - Une barre par catégorie de `group_by` ne peut pas avoir sa propre couleur : il faut mettre la catégorie en `split_by`.
- **Variante sans requête (21/12)**, vérifiée dans le navigateur avec le journal SQL du backend (`SQL_LOG=1`), sur le même graphe (Y Bar, `split_by` sur la filière, 17 séries) :
  - les noms des séries se lisent dans le viewer : `viewer.getView({mode: "live"})`, puis `view.column_paths()`. Réponse en 5 ms, un seul `DESCRIBE` de la table temporaire du résultat (1 ms) ;
  - `viewer.restore({columns_config: {metric_value: {palette}}})` seul (39 ms) : **pas de nouvelle agrégation** (aucun `CREATE TEMPORARY TABLE`). Il y a seulement des requêtes de métadonnées (`DESCRIBE`, `COUNT(*)` de la vue Parquet, lu dans les pieds de fichier) et une relecture des 17 valeurs déjà agrégées (3 ms) ;
  - couleurs justes à l'écran (nuclear `#f8ca4d`, gas `#f56635`…).
  - Conclusion : l'option C (palette recalculée par l'interface à chaque nouveau dessin, d'après une correspondance valeur → couleur gardée avec le graphe) ne relit pas les fichiers de données, même sur 20 Go. Estimation : environ 1 jour.

## Codes couleur des séries appliqués par l'application (21/12)

**Besoin** : appliquer les codes couleur des profils aux graphes par filière, par pays ou par simu (`split_by`), ce que l'assistant ne pouvait pas faire (une couleur par colonne dans Perspective). Option C de l'étude ci-dessus, choisie par l'utilisatrice, avec les couleurs **gardées dans le graphe** (pas de lien vers le profil).

**Décisions**
- Bloc graphe : `seriesColors: {colors: {valeur: "#rrggbb"}, enabled}` (`src/shared/seriesColors.ts`), modifié par l'action `set_series_colors` (`colors` remplace tout, `null` retire, `enabled`). Pas de nouvelle révision : l'interface applique les couleurs sans recréer le viewer. Contrôlé dans `parseAction` et dans `parseSessionFile` (couleurs par `parseColor`, 200 valeurs au plus).
- Assistant : paramètres `series_colors` et `use_series_colors` de `add_chart` et `update_chart`, dispatchés juste après le graphe (même étape d'annulation dans un tour). Le LLM fait la correspondance libellé → valeur (aucune règle métier). Avertissement si le graphe n'a pas de `split_by`. `get_dashboard` montre les couleurs. Note de la consigne réécrite : mettre la catégorie en `split_by` pour une couleur par catégorie ; ne pas utiliser les codes si l'utilisateur veut d'autres couleurs.
- Interface (`ChartBlock.tsx`) : après chaque dessin (chargement, changement venant du viewer), `viewer.flush()`, `getView().column_paths()`, palette de chaque colonne affichée par `seriesPalettes` (clé = valeurs du `split_by` jointes par `|`, comparaison sans casse ; valeur sans code = couleur par défaut de Perspective de même rang), puis `restore({columns_config})` seulement si elle change, envoyé en `baseline`. Les événements de configuration pendant ce `restore` sont ignorés.
- Palette différente de celle calculée = changement à la main : `update_chart`, puis `set_series_colors {enabled: false}` dans le même groupe (une seule étape d'annulation, libellé « change chart »). Codes désactivés (case du menu ou assistant) : les palettes égales à celles des codes sont retirées (couleurs de Perspective) ; une palette faite à la main reste.
- Menu **⋯** du bloc : case **Use colour codes (n)**, affichée seulement pour un graphe qui a des couleurs de séries.

**Vérifications**
- `npm run typecheck`, lint, `npm test` : 61 tests, dont 9 nouveaux (`tests/seriesColors.test.ts` : palettes par valeur, plusieurs niveaux de `split_by`, colonnes cachées, action, sessions, couleur invalide refusée). `npm run lint` finit sur une erreur de segmentation de `npm` sur ce poste ; `node node_modules/eslint/bin/eslint.js .` passe (code 0).
- Navigateur (`npm run dev`), Y Bar de `simu_1__view_year_area`, `split_by` sur la filière (colonne calculée), 10 couleurs : chaque filière a sa couleur, les autres celles de Perspective ; filtre réduit à 3 filières : couleurs suivies par valeur (`#f56635, #f8ca4d, #9edcce`) ; palette changée à la main : codes désactivés, Ctrl+Z rend les deux en une étape ; case décochée : couleurs de Perspective (palette retirée), recochée : codes de retour (captures).
- **Qwen, exe reconstruit par `electron-builder --dir`** (zip non réécrit), `data/fake`, `--demo --fresh` : **7 sur 7**. Démo : 33 s, 26 actions, 0 refus. « Production annuelle de la France par filière dans la Simu 1, en barres empilées, avec mes codes couleur » : **29 s** (235 s avant), 8 actions, 0 refus ; `split_by` sur `fe_type` calculé par `regexp_extract`, 17 couleurs de séries, 16 tirées des codes. Défaut : les deux scénarios sont additionnés (ni `scenario_id`, ni moyenne), malgré le profil.
- **Plusieurs niveaux de `split_by` (21/12)**, à la demande de l'utilisatrice : une série s'appelle « fr_node|gas », et un code « gas » ne s'y appliquait pas. `seriesPalettes` cherche maintenant la combinaison, puis chacune de ses valeurs du dernier niveau au premier. Description de `series_colors` complétée. Test ajouté (62 tests) ; vérifié dans le navigateur : Y Bar, `split_by` [`metric_location`, filière], France et Allemagne, codes « gas », « nuclear », « solar pv » appliqués aux deux pays (capture).
- **Retours de l'utilisatrice sur le plan de test (21/12)**
  - Fenêtres **Instructions** et **View** fermées par une sélection de texte relâchée hors de la fenêtre (le navigateur envoie alors un `click` au fond). Corrigé par `renderer/backdrop.ts` : fermeture seulement si le clic commence et finit sur le fond. Vérifié dans le navigateur (glisser du texte vers le fond : reste ouverte ; clic sur le fond : se ferme).
  - Point `•` de l'onglet **This session** (signifiait « des instructions de session existent ») confondu avec le point « session non enregistrée » : remplacé par « (in use) ».
  - Point 21 (France et Allemagne par filière, codes couleur), conversation lue dans l'exe ouvert (lecture par `/api`) : 6 demandes, 28 appels au modèle, 374k tokens d'entrée. L'utilisatrice voulait le nucléaire France à côté du nucléaire Allemagne ; Qwen a fait `group_by metric_location`, `split_by` filière et `facet_mode: grid`, en annonçant la disposition demandée. Couleurs absentes : en facettes, la fonction de couleur de `viewer-charts` prend `palette[0]` pour chaque série (`t ? 0 : splitIdx % n`), reproduit dans le navigateur (gaz et nucléaire en orange). Qwen a alors retiré `columns_config` en inventant une cause (« un gradient par défaut qui écrasait vos couleurs »). Ajouts : avertissement de `add_chart` / `update_chart` pour des codes couleur en facettes, consigne (une couleur par série : dire quelle dimension porte les couleurs ; pas de couleurs en facettes), mode d'emploi.
  - Retours des points 22 à 24 : 22 et 24 justes. Point 23 (consommation totale par pays, codes couleur demandés) : Qwen a donné à `al` la couleur de la Belgique, puis celle de l'Autriche (code « (at) » dans le profil), avant de laisser du gris quand l'utilisatrice a précisé l'Albanie. Même défaut que `long_term_storage` → « SMR » : une valeur sans code reçoit celui d'un autre libellé. Règle générique ajoutée à la note des couleurs de la consigne : une valeur n'est associée qu'à un libellé qui la nomme clairement (le code entre parenthèses doit être le sien), sinon elle garde une couleur par défaut et l'assistant le dit.
- **Règle des codes couleur et langue du profil (21/12)**, à la demande de l'utilisatrice. Exe reconstruit, Qwen, `data/fake`, script hors dépôt (profil du poste sauvegardé puis remis). Trois demandes en français (production de la France par filière avec les codes couleur ; consommation annuelle de chaque pays avec les codes couleur ; heures de LOLD par mois), avec le profil Antares en anglais puis traduit en français (mêmes couleurs), deux fois chacun : 12 demandes.
  - **Règle pas trop stricte** : les correspondances légitimes mais non littérales sont toutes faites (Nucleaire → `nuclear`, Effacements → `dsr`, Charbon/Lignite → `hard coal` et `lignite`, Energies marines, V2G, Power-to-heat…) ; 15 à 20 filières colorées selon l'essai.
  - **Pas assez stricte** : `long_term_storage` → « SMR » dans 2 essais sur 4, `p2g` → « Hydrogene » au lieu de « Power-to-gas » dans 1 ; `al_node` → « Belgique (be) » dans les 2 essais du profil français, laissée par défaut et signalée dans les 2 du profil anglais.
  - Un essai (profil anglais) a mis les pays en `group_by` sans `split_by` : codes invisibles malgré l'avertissement, 273 s, réponse finale qui annonce une action non faite.
  - **Langue** : réponses toujours en français (langue de la demande) ; scénarios bien traités dans les 12 demandes (`scenario_stat = exp` ; LOLD : somme de `metric_value / 2`, moyenne annoncée) ; durées et refus comparables (une demande longue de chaque côté). Seule différence : `al_node` → Belgique avec le profil français (2 sur 2, contre 0 sur 2), trop peu d'essais pour conclure.
- **Libellés des codes couleur (21/12)**, choisis par l'utilisatrice après l'essai précédent. `series_colors` donne pour chaque valeur le **libellé** du profil qui la nomme (copié tel quel, casse et espaces ignorés), ou `#rrggbb` pour une couleur demandée dans la requête. Un libellé absent du profil est refusé avec la consigne de laisser la valeur de côté. L'application prend la couleur et garde le libellé (`seriesColors.labels`, sessions comprises) ; le menu **⋯** du bloc liste « valeur → libellé → couleur » (vérifié dans le navigateur, capture). `get_dashboard` montre le libellé. Tests : 64.
  - **Qwen, deux séries de 4 demandes** (production de la France par filière, consommation de chaque pays, profil anglais, deux fois chacune), 22 à 38 s. Première série : aucune correspondance fausse sauf `long_term_storage` → « Hydrogene » une fois (discutable), `al_node` laissée par défaut ; mais les deux graphes de production sans filtre `scenario_stat` (voir ci-dessous). Seconde série, après la correction de l'avertissement : 4 sur 4 justes, `scenario_stat = exp` partout ; pour `al_node`, Qwen a proposé « Albanie », refusé par l'outil, puis laissé la couleur par défaut en le disant (2 sur 2).
  - **Avertissement de mélange sans `group_by`** : dans un run, Qwen a fait les graphes de production avec seulement un `split_by`, sans filtrer `scenario_stat` ; l'avertissement n'était calculé qu'avec un `group_by` (défaut ancien, rendu plus fréquent par les codes couleur, qui poussent vers `split_by`). Il est maintenant donné aussi pour un graphe avec `split_by` seul (lignes montrées une à une : plusieurs barres par série). Au run suivant, Qwen a mis `group_by view_date` et filtré `exp` de lui-même : le nouveau texte n'a pas été déclenché en conditions réelles.

## Tables dérivées et quantiles (23/12)

**Besoin** : rendre faisables, à la main comme par l'assistant, les graphes du rapport d'exemple hors de portée d'une vue Perspective (jointure, monotone, épisodes par durée, quantiles). Plan et choix par défaut validés par l'utilisatrice.

**Décisions**
- Paramètres dans l'état (`derived: [{id, name, spec}]`, `src/shared/derived.ts`), actions `add_derived`, `update_derived`, `remove_derived` : annuler, aperçu et sessions suivent sans code propre. `parseDerivedSpec` contrôle la forme ; le backend contrôle le reste contre le schéma avant d'appliquer l'action (`checkDerived` : `DESCRIBE`).
- SQL dans `src/backend/derived.ts` (fonction pure : schémas en entrée, `SELECT` en sortie). Valeurs en littéraux typés, une vue n'acceptant pas de paramètre lié.
- `SourceRegistry` suit l'état et les dossiers ouverts : clé = paramètres et contenu des sources ; une table calculée à la fois ; calcul interrompu s'il devient inutile ; `version` change quand le contenu change, ce qui recrée les viewers.
- « All simus » : `simu` ajoutée d'office aux clés et aux séries. Pas de table dérivée d'une autre.
- Monotone : tous les scénarios triés ensemble (définition du rapport pour la modulation nucléaire), moyenne préalable en option.
- Épisodes : rang de la date dans le calendrier de la série, moins rang parmi les heures en défaillance du scénario ; seules ces heures sont triées.
- Quantiles : macros DuckDB `p1`… `p99` créées à l'ouverture de la base et ajoutées aux agrégats annoncés par le handler ; `median` est celle de DuckDB.
- Confidentialité : les lignes d'une table dérivée peuvent dépendre d'une mesure (`LOLD > 0`). Les lectures renvoyées au LLM portent sur la table d'origine, sans les conditions sur les mesures (`readableSource`) ; la colonne ajoutée par une jointure n'est jamais listée ; durées et comptages sont des DOUBLE, donc des mesures.
- Assistant : 4 outils (`create_join`, `create_duration_curve`, `create_episodes`, `remove_derived_table`) ; colonnes de jointure facultatives, trouvées d'après les données ; avertissements sur les cas mélangés, les clés manquantes et les pas de temps différents. Règle 7 de la consigne réécrite.

**Essais et défauts corrigés**
- `quantile_disc` avec 1 001 quantiles : plus de 16 s, abandonné pour `row_number`. Première sonde sur le volume arrêtée (quantile exact sur 7 milliards de lignes).
- Jointure avec la seconde table en sous-requête : 14,4 s par graphe sur « All simus ». Clés stockées dans une table : 0,8 s. Plafond de 50 millions de clés.
- Épisodes, première requête (tri de toutes les heures) : 52 s sur « All simus » ; réécrite : 3,3 s, mêmes résultats.
- Barres empilées par défaut pour comparer deux simus. Le réglage `stack: false` les superpose (la Simu 1 cachée derrière la Simu 2, vu sur une capture) : la série est mise dans `group_by` **et** `split_by`, ce qui donne des barres côte à côte.

**Vérifications**
- `tests/derived.test.ts` : 36 tests (paramètres refusés, SQL exécuté sur de petites tables au résultat connu, sessions, suivi des dossiers). 100 tests en tout ; typecheck et lint sans erreur.
- `scripts/check-derived.mjs`, données factices, comparaison à des requêtes DuckDB directes écrites autrement : jointure (43 heures-scénarios dans la Simu 1, 109 pour les deux simus), monotone et épisodes justes. Mêmes comparaisons justes sur le volume pour la jointure et la monotone (« All simus ») et pour les épisodes (Simu 1).
- Volume (7 milliards de lignes par simu), en secondes, poste complet / limité à 8 threads et 4 Go :

| | Simu 1 | All simus |
|---|---|---|
| Jointure, création | 0,4 / 0,4 | 1,6 / 1,5 |
| Jointure, graphe par heure et liaison | 0,4 / 0,7 | 0,8 / 1,4 |
| Monotone, création | 3,2 / 3,4 | 3,7 / 4,8 |
| Épisodes, création | 1,5 / 1,4 | 3,3 / 3,1 |
| `p95` par heure sur 1 220 scénarios | 0,6 / 0,6 | non mesuré |

  Pic de mémoire : 1,9 / 1,8 Gio. `p95` par métrique sur 577 millions de lignes sans filtre : interrompu à 20 s (poste limité, pic 4,1 Go).
- Navigateur (`npm run dev`) : jointure et monotone faites par les formulaires, valeurs 3 040 / 2 850 / 2 660 / −3 800 lues dans le graphe ; modification du nombre de points suivie par le graphe ; suppression (« Unknown table ») puis Ctrl+Z. Reject de l'aperçu : la table dérivée disparaît avec le graphe.
- Session : enregistrée, tableau vidé, rouverte par le vrai backend avec des dialogues simulés (script hors dépôt) : tables recalculées, aucune modification signalée ; simu fermée → « not available », rouverte → recalculées.
- **Qwen** (`npm run dev`, données factices, nouvelle conversation à chaque demande, sans indice) :
  - monotone de LOAD pour la France, deux simus : 2 essais sur 2 justes, 15 et 17 s, scénarios triés ensemble annoncés ;
  - échanges aux heures de défaillance de la France, Simu 1 : juste, 33 s, aucun refus (`scenario_id` et `view_date` trouvés par l'application). Lumen AI échouait 2 fois sur 2 ;
  - médiane, 5 % et 95 % par heure en janvier : premier essai jamais fini (un graphe n'a qu'un agrégat par colonne, ce que rien ne disait ; essai coupé par le redémarrage du serveur). Description de `aggregates` complétée (une colonne calculée par agrégat) : juste en 49 s, un refus corrigé ;
  - épisodes par durée, deux simus : table juste à chaque fois (4 essais, 19 à 29 s), mais barres empilées et annoncées « côte à côte », malgré le conseil de l'outil. Avertissement ajouté pour des barres empilées par `simu` (`stackedSimusWarning`) : corrigé par Qwen à l'essai suivant (24 s, capture).
  Non essayé avec Claude, ni dans l'exe.

## Étape 29 avec Qwen : table trop courte et mauvais axe (24/12)

**Constat de l'utilisatrice** : échanges de la France aux heures de défaillance, 2 échecs sur 2 dans l'exe, table recréée plusieurs fois, plus de 300k tokens.

**Reproduction** (Qwen, avant correction, 3 essais par jeu) : sur le jeu de volume, 14 à 23 appels, 213k à 363k tokens, table créée jusqu'à 5 fois ; aucun graphe juste. Sur les données d'exemple, 1 graphe juste sur 3. Les tokens affichés sont un **cumul** : 362 582 pour 23 appels, le dernier appel en faisant 18 191 (contexte de 100k loin d'être atteint). La consigne et les outils en comptent environ 13k par appel.

**Causes**
1. Jeu de volume : `view_hour_area` ne couvre qu'une semaine, `view_hour_link` l'année. L'avertissement le disait sans nommer une table qui convienne : Qwen essayait `view_hour_area_h2`, revenait en arrière, puis trouvait `view_hour_big`, ou gardait la semaine sans le dire. Chaque correction sous le même nom était refusée (« already exists »).
2. Les deux jeux : la date elle-même en axe (4 graphes sur 6) au lieu de l'heure de la journée, sans avertissement.
3. `hour(view_date)` écrit directement dans `group_by` : refus sans la marche à suivre.

**Corrections, sans règle propre à la demande**
- `periodWarnings` (`sources.ts`) : quand la table filtrée couvre moins de la moitié de la période, cherche dans le même dossier les tables qui ont les mêmes colonnes, des lignes pour le même filtre, le même pas de temps et une période au moins double. Vaut aussi pour la monotone et les épisodes. Affiché à la main comme avertissement ; pour l'assistant, **refus** avec la table à prendre, sauf si le filtre porte sur la date. Un filtre sans ligne cite aussi les tables qui en ont.
- Mêmes paramètres sous un autre nom : table existante rendue (jusqu'à 3 tables identiques dans un essai) ; la réponse dit que la suite est le graphe.
- Même nom : table faite par l'assistant et utilisée par aucun graphe → remplacée ; sinon refus comme avant.
- `scatteredDatesWarning` : date en axe d'une jointure qui ne garde que les lignes trouvées.
- `doubleAverageWarning` : `avg` d'une colonne déjà divisée par le nombre exact de scénarios (vu une fois à la dernière série, valeurs 1 220 fois trop petites). Contrôle ajouté après cette série : testé en unitaire, pas encore déclenché avec Qwen.
- Refus d'une expression dans `group_by` : dit de la nommer dans `expressions`.

**Écarté après essai**
- Simple avertissement citant la bonne table : semaine gardée 2 fois sur 4. Refus avec un paramètre `keep_short_period` : Qwen le prenait 4 fois sur 6.
- Ligne de consigne sur les profils moyens : inutile pour l'étape 29 (4 sur 4 sans elle) et nuisible aux quantiles « heure par heure » (date en axe 1 fois sur 5 avec elle, 3 sur 4 sans).

**Vérifications** : dernière série avec Qwen, étape 29 : jeu de volume, 7 graphes justes sur 8 (le 8e : la double moyenne ci-dessus), une seule table dérivée à chaque fois, 154k à 318k tokens cumulés, 42 à 124 s ; données d'exemple, 4 sur 4. Pendant la mise au point, sur le jeu de volume : « première semaine de janvier » 2 sur 2, monotone et épisodes justes (1 essai chacun, table annuelle prise après refus). 103 tests, typecheck et lint sans erreur. Valeurs lues sur une capture (jeu de volume) : de 17 h à 23 h, environ 3 000 / 2 800 / 2 700 / −3 800, comme la visite guidée. Non essayé avec Claude, ni dans l'exe.

## Graphe ajouté à la création d'une table dérivée (24/12)

Demande de l'utilisatrice après l'étape 28 : la courbe s'ajoute à l'onglet actif dès **Create** (nouvel onglet s'il n'y en a pas). Étendu aux épisodes, qui ont aussi un graphe évident ; pas à la jointure. Modifier une table n'ajoute rien. Deux étapes d'annulation : le graphe, puis la table. Vérifié dans le navigateur.

## Échanges variables aux heures de défaillance (24/12)

Étape 29 : courbes constantes, surprenantes pour un utilisateur (remarque de l'utilisatrice). Le modèle mettait la France à 95 % de la capacité de chaque liaison à toutes ses heures de défaillance. Désormais : part de 30 à 100 %, maximum en soirée, un peu plus tard d'une liaison à l'autre, variable d'un jour à l'autre (`linkValue`, `scripts/sim-model.ts`). Seules ces heures changent (240 valeurs sur 70 080 dans la Simu 1, 360 dans la Simu 2), les autres sont identiques. `C:\rte-volume` n'est pas régénéré : ses échanges restent constants.

## Version 0.5.0 (24/12)

Tests de l'utilisatrice terminés (visite guidée, étapes 28 à 30), sans autre remarque. Contenu : instructions, codes couleur, tables dérivées, quantiles. Version passée à 0.5.0 ; push, merge et tag faits par l'utilisatrice.
