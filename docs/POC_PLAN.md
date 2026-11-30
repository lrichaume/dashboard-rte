# Plan du POC

**Échéance : première version utilisable par le client le vendredi 4 décembre 2026**, sous forme d'exécutable Electron pour Windows, sur données factices.

Scénario de démo cible :
> « Charge-moi le dossier Simu 1 (une dizaine de vues) et le dossier Simu 2 (une dizaine de vues), et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Découpage indicatif (5 jours)
Les risques techniques passent en premier : module natif DuckDB dans Electron, empaquetage, tool calling avec le serveur Qwen.

### J1. Squelette et Electron (fait le 27/11, sauf le test sur une machine sans Node)
- Frontend Vite, React et TypeScript ; backend Node en TypeScript : DuckDB natif, serveur virtuel hybride (`reference/spike/`), WebSocket sur 127.0.0.1 (ou `MessagePort` dans Electron).
- Le même backend se lance seul (`npm run dev` : interface dans le navigateur) ou dans Electron (`npm run dev:electron`).
- **Test d'empaquetage dès J1** : un `.exe` qui démarre sur une machine sans Node, charge DuckDB et affiche un viewer sur un fichier factice.
- Script de données factices (adapter `reference/spike/gen.py`) : dossiers `Simu 1` et `Simu 2`, une dizaine de fichiers « vues » chacun, avec l'ordre de colonnes qui varie, des métriques dont `LOAD`, et des valeurs différentes entre les deux simus.

### J2. Sources, onglets et blocs
- Ouvrir un dossier : une table (vue DuckDB) par fichier ; vue combinée par type de vue avec une colonne `simu` (`UNION ALL BY NAME`) ; liste des sources.
- Onglets React, chaque onglet étant une liste de blocs graphe, d'après l'état JSON versionné et les actions typées. Plusieurs graphes par onglet.
- **Test de volume (fin de J2)**, dans l'exe empaqueté. Le volume n'a été mesuré que sur le spike (étape 3), pas sur le code du POC (handler porté, DuckDB dans Electron, vues combinées).
  - Générer un gros Parquet avec `npm run gen:data -- --big-rows=N` (quelques centaines de millions de lignes, selon le disque disponible) et l'ajouter aux deux simus.
  - Mesurer le temps d'ouverture du dossier, l'affichage à plat et le défilement, un graphe groupé (`group_by`) sur la vue combinée Simu 1 + Simu 2, et plusieurs graphes dans un onglet.
  - Relever la mémoire du processus (`memory_limit` de DuckDB) et la taille du dossier temporaire.
  - Consigner les résultats dans « Fait / décisions » (J2) et les comparer à `docs/etape3_resultats.md`.

### J3-J4. Assistant
- Panneau de discussion ; boucle de tool calling dans le backend ; écran de réglage du fournisseur (URL, modèle, clé ; jamais dans le code).
- Fournisseur principal : serveur interne Qwen. Fournisseur secondaire : Claude API.
- Outils : `list_sources`, `open_folder`, `get_schema`, `distinct_values` (colonnes de dimension seulement), `create_tab`, `add_chart`, `update_chart`, `remove_tab`, `remove_block`. L'assistant peut aussi répondre par une **question de clarification**, sans action.
- Valider chaque configuration avant de l'appliquer (`validate("viewer", …)` de Perspective, schéma de la table) et renvoyer les erreurs au LLM. Afficher les actions effectuées dans la discussion.

### J5. Démo et livraison
- Le scénario de démo fonctionne de bout en bout ; corrections ; exécutable final ; court mode d'emploi pour le client (configuration du fournisseur LLM).

### Si le temps le permet (sinon après le 4 décembre)
- Blocs de texte.
- Sauvegarde et rechargement de l'état JSON.
- Fichier de description des données (règles de nommage) fourni au LLM.

## Questions ouvertes
- Protocole du serveur Qwen interne (compatible OpenAI ? `tools` et appels de fonctions pris en charge ?).
- Quel LLM le client utilisera-t-il ? Le serveur interne n'est probablement pas accessible depuis chez lui.
- L'exécutable n'est pas signé : alerte SmartScreen probable, et la politique informatique du client peut le bloquer.
- Fichiers des « vues » : CSV, Parquet ou les deux ? (données factices en Parquet en attendant ; `read_csv` est prévu dans le backend mais non testé)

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
- Les dates s'affichent décalées d'une heure (`01:00`) : affichage en heure locale de Perspective d'horodatages sans fuseau. À traiter si gênant.
- 14 vulnérabilités « modérées » signalées par `npm audit` dans l'outillage ESLint (développement uniquement), non corrigées.
- **Reste à faire** : tester le zip sur une machine sans Node (Windows Sandbox ou autre poste), réseau coupé.

### J2 (en cours, 30/11)
**Fait**
- `npm run gen:volume -- --out=<racine>` : données du test de volume, hors dépôt (par simu : 10 petits fichiers, un Parquet de 20 Go, trois de 0,5 / 1 / 1,5 Go ; ~3,5 octets/ligne, ~6 milliards de lignes pour 20 Go). Écriture plafonnée à ~1,5 M lignes/s quel que soit le réglage (compression, taille des groupes de lignes, ordre) : ~2 h 30 pour l'ensemble.
- Canal de contrôle `/api` (JSON sur WebSocket, mêmes contrôles `Origin`/`Host` que `/ws`, routage des deux WebSockets sur l'`upgrade`).
- **Racine de données** : `allowed_directories` = racine (chemin réel) ; on ouvre un sous-dossier **par son nom** (refus de `..`, séparateurs, chemins absolus, liens sortant de la racine, dossiers sans fichier de données). Aucun dossier ouvert au démarrage. Racine : `data/fake` en dev, `resources/sample-data` (Simu 1 et Simu 2) une fois empaqueté.
- Vues DuckDB nommées `memory.<simu>__<fichier>` et vues combinées `memory.all__<fichier>` (`UNION ALL BY NAME`, colonne `simu`), recréées à chaque ouverture ou fermeture. Les opérations sur les sources sont sérialisées, sur une connexion DuckDB dédiée.
- **État et actions** (`src/shared/state.ts`, `src/shared/actions.ts`) : `AppState {version: 1, tabs, activeTabId}` ; un onglet est une pile de **rangées** `{id, height (px), blocks (1 ou 2), width (% ou null = pleine largeur, bloc seul), split (% du premier bloc, deux blocs)}` ; blocs graphe `{id, kind: "chart", table, config, revision}` (`config` = `viewer.save()` sans `table`). Actions `create_tab`, `rename_tab`, `remove_tab`, `select_tab`, `add_chart`, `add_chart {beside?}`, `update_chart {origin: "ui"|"assistant", table?}`, `remove_block`, `resize_row {height?, width?, split?}`, `move_block {beside + side | before (rangée ou null = fin) | rien = rangée propre sous la sienne}`. `parseAction` valide une action non fiable (réseau ou LLM), `applyAction` est pure et renvoie une erreur lisible (onglet ou bloc inexistant, table absente des sources ouvertes). Identifiants courts (8 caractères) renvoyés à l'appelant.
- L'état est détenu par le backend (`src/backend/appState.ts`, en mémoire, pas de persistance) : méthodes `/api` `getState` et `dispatch`, événement `state` diffusé à chaque changement. Côté interface : `useAppState()` et `dispatch()` (`src/renderer/api.ts`).
- `revision` n'augmente que pour un changement qui ne vient pas du viewer (assistant, changement de table) : l'interface ne refait `restore()` que dans ce cas.
- **Interface** : panneau Sources à gauche (Open/Close par dossier, tables par dossier et « All simus » ; un clic sur une table ajoute un graphe à l'onglet courant), barre d'onglets (+, double-clic pour renommer, ×), rangées de graphes (`TabView.tsx`, `ChartBlock.tsx`) : poignées pour la hauteur (bord bas), la largeur d'un bloc seul (bord droit) et le ratio de deux blocs (séparateur), menu ⋯ pour des valeurs précises (pleine largeur, %, px) et le placement ; déplacement par glisser-déposer (poignée ⠿ ; zones entre les rangées, moitiés gauche/droite des blocs). Les tailles sont appliquées localement pendant le glisser puis envoyées une fois (`resize_row`). Un changement fait dans le viewer remonte en `update_chart` (origine `ui`, `perspective-config-update` + anti-rebond 300 ms). Le bloc est recréé (clé React) quand sa révision change ou quand sa table apparaît ou disparaît, car `restore()` ne met à jour que les clés fournies.
- En dev, le backend ne redémarre plus sur une modification de l'interface (`--watch-path=src/backend --watch-path=src/shared`) : un redémarrage vide l'état.
- **Changement de racine de données** (Electron) : bouton « Change... » du panneau Sources → méthode `/api` `chooseDataRoot` → dialogue natif de choix de dossier (`dialog.showOpenDialog`, fourni par `main.ts` via `pickFolder`). **Le chemin ne vient jamais de l'interface ni du LLM.** Le backend ouvre une nouvelle instance DuckDB restreinte à la nouvelle racine (l'ancienne reste si l'ouverture échoue), coupe les clients Perspective `/ws` de l'ancienne, interrompt ses requêtes et la ferme une seconde plus tard. Aucun dossier n'est ouvert sur la nouvelle racine ; les graphes restent dans l'état et affichent « Unknown table » jusqu'à l'ouverture d'un dossier qui fournit leur table. `Sources.epoch` change à chaque racine : l'interface recrée alors son client Perspective et ses viewers. En dev (navigateur), pas de bouton : racine passée à `cli.ts`. La racine choisie n'est pas mémorisée d'un lancement à l'autre.
- Exe (`npm run package`) : démarre sur `resources/sample-data` (Simu 1 et Simu 2 embarqués), bouton « Change... » présent (capture).
- **Onglet par défaut** (retour de test) : l'application démarre avec un onglet vide « Tab 1 » ; s'il n'y a plus d'onglet, un clic sur une table en crée un (« Tab k ») et y ajoute le graphe. Les tables sont donc toujours cliquables.
- **Testé à la main dans l'exe (30/11)** : changement de racine vers `C:te-volume` instantané, dossiers fermés après le changement, anciens graphes en « Unknown table », annulation sans effet ; `view_hour_big` (6,75 milliards de lignes) en vue tableau : moins d'une minute au premier affichage, puis un temps d'attente à chaque modification du graphe (attendu, à mesurer à l'étape 5).

**Vérifié (test Node, changement de racine, 14 vérifications)** : dialogue annulé sans effet ; passage de `data/fake` à `C:te-volume` en 25 ms ; ancien client Perspective déconnecté ; graphes conservés dans l'état ; ouverture de Simu 1 (volume) en 255 ms ; requête du nouveau client sur `view_hour_mid_1` (154 M lignes) ; `../Simu 1` toujours refusé. Le dialogue natif lui-même n'a pas été testé automatiquement.

**Vérifié (navigateur)** : deux graphes dans un onglet ; graphe en lignes LOAD (somme) par simu sur la vue combinée, conservé après un aller-retour d'onglet et après rechargement de la page ; mise à jour « assistant » envoyée par une autre connexion `/api` appliquée au viewer ; fermeture de Simu 1 : erreur « Unknown table » dans le bloc concerné, sans casser le reste, et rétablissement à la réouverture. Agencement (test Node : 45 vérifications, dont 21 sur les rangées) : hauteur, largeur et ratio à la souris, menu (350 px, pleine largeur), trois déplacements par glisser-déposer, agencement conservé au rechargement. Le glisser-déposer n'a pu être testé qu'avec des événements `DragEvent` simulés : l'outil d'automatisation fait le glisser en un seul saut, avant l'apparition des zones de dépôt.

**Vérifié**
- `UNION ALL BY NAME` promeut BIGINT + VARCHAR en VARCHAR ; une vue combinée remplacée reste utilisable par un viewer déjà ouvert (les vues DuckDB sont résolues à l'exécution).

**Problèmes connus**
- **L'agrégat par défaut du serveur virtuel DuckDB n'est pas une somme** : sans `aggregates` explicite, un `group_by` renvoie une valeur quelconque du groupe (lignes de total comprises). L'assistant (J3) devra toujours préciser l'agrégat.
- Le client Perspective sous Node n'envoie pas d'en-tête `Origin` : il est refusé par le backend (voulu) ; les tests Node ajoutent `""` à `extraOrigins`.
- Corrigé : si le backend redémarrait pendant que la page était ouverte, le client Perspective (`/ws`) ne se reconnectait pas, et tout graphe ajouté ensuite affichait « Unknown table ». Désormais, chaque reconnexion du canal `/api` crée un nouveau client Perspective (`getClient(session)`) et recrée les viewers. Cela servira aussi au changement de racine de données (étape 4). En dev, un redémarrage du backend vide toujours l'état.
- Corrigé : un `<perspective-viewer>` démonté avant la fin de l'initialisation WASM (double montage de StrictMode) n'a pas de méthode `delete()` ; l'exception dans le nettoyage faisait tomber toute l'interface (page blanche).
