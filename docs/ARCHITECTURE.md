# Dashboard RTE : architecture technique

Version 0.2.1, 4 décembre 2026. Public visé : équipes techniques et développeurs.

## 1. En bref

Dashboard RTE est une application de bureau Windows qui construit des tableaux de bord sur des fichiers de simulation Parquet ou CSV (jusqu'à plusieurs dizaines de gigaoctets), à la main ou en langage naturel avec un assistant fondé sur un LLM.

- **Application de bureau** : Electron (Chromium pour l'interface, Node.js pour le moteur), livrée en dossier zippé.
- **Interface** : React et TypeScript, construite par Vite ; graphes et grilles **Perspective**.
- **Moteur de données** : **DuckDB** natif dans le processus Node, qui lit les fichiers sur place, sans import. Perspective lui délègue tous les calculs par son mécanisme de **serveur virtuel**.
- **Assistant** : boucle d'appels d'outils (*tool calling*) écrite dans le moteur, compatible avec l'API Claude et avec tout serveur compatible OpenAI. Le LLM n'agit que par 21 outils contrôlés.
- **Tout tourne sur le poste** : seule la requête au LLM sort, et elle ne contient jamais les valeurs mesurées.

Cette version est un démonstrateur (POC) : elle montre que l'approche fonctionne de bout en bout sur des données factices. Environ 5 500 lignes de TypeScript.

## 2. Pile technique

| Couche | Technologie | Version | Rôle |
| --- | --- | --- | --- |
| Application de bureau | Electron | 45.5.0 (Chromium 156, Node.js 24.22) | Fenêtre, accès aux fichiers, dialogue natif, réseau du système |
| Empaquetage | electron-builder | 26.18.1 | Dossier zippé pour Windows x64 |
| Langage | TypeScript | 6.0.3 | Tout le code : interface, moteur, types partagés |
| Interface | React | 19.3.1 | Sources, onglets, blocs, discussion, réglages |
| Construction de l'interface | Vite | 8.3.8 | Serveur de développement et construction |
| Visualisation | Perspective (`@perspective-dev/*`) | 5.9.3 | `<perspective-viewer>`, Datagrid et graphes (`viewer-charts`), client et serveur virtuel (WebAssembly) |
| Moteur de données | DuckDB, via `@duckdb/node-api` | 2.0.1 | Lecture de Parquet et CSV, calcul SQL, multicœur |
| Format d'échange | Apache Arrow (`apache-arrow`) | 21.2.0 | Résultats de DuckDB vers Perspective |
| Transport local | `ws` (WebSocket) sur HTTP | 8.23.0 | Interface ↔ moteur, sur 127.0.0.1 |
| LLM : Claude | `@anthropic-ai/sdk` | 1.16.0 | API Claude (raisonnement, cache, nouvelles tentatives) |
| LLM : compatible OpenAI | `fetch` (sans dépendance) | – | `/chat/completions` avec `tools` (vLLM, Qwen, etc.) |
| Qualité | ESLint, typescript-eslint | 10.14 / 8.72 | Analyse statique |

Toutes les versions sont figées (`--save-exact`) : Perspective et DuckDB évoluent vite, et le POC s'appuie sur des interfaces de Perspective non documentées (voir section 9).

## 3. Vue d'ensemble

Le schéma est dans le fichier `ARCHITECTURE.png`, à côté de ce document.

![Schéma d'architecture](ARCHITECTURE.png)

L'application a deux processus, plus les fichiers :

- **Processus de rendu (Chromium)** : l'interface React. Chaque graphe est un `<perspective-viewer>` dont le client Perspective n'a aucune donnée : il interroge le moteur.
- **Processus principal (Node.js)** : le moteur. Il contient DuckDB, le serveur virtuel Perspective, l'état du tableau de bord, l'assistant et les fournisseurs LLM. Le même module tourne seul en développement (interface dans un navigateur) ou dans le processus principal d'Electron.
- **Fichiers Parquet ou CSV** : lus sur place par DuckDB, jamais copiés ni chargés en entier en mémoire.

Le moteur sert l'interface en HTTP et expose deux WebSocket sur **127.0.0.1**, à la même origine que l'interface :

| Canal | Protocole | Contenu |
| --- | --- | --- |
| `/ws` | Protocole binaire du serveur virtuel Perspective | Schémas, vues, pages de données (Arrow) |
| `/api` | JSON (requête, réponse, événements) | Sources, état du tableau de bord, actions, assistant, réglages du fournisseur |

## 4. Choix technologiques et justifications

Les choix structurants ont été faits **après mesure** sur des données factices de volume réaliste (jusqu'à 13,5 milliards de lignes), pas sur catalogue.

### 4.1 Moteur de données : DuckDB natif

**Besoin** : plusieurs fichiers ouverts en même temps, dont certains de 20 Go en Parquet (plusieurs milliards de lignes), sur un portable de 16 Go, avec des temps d'affichage interactifs.

**Pourquoi DuckDB**
- **Lecture sur place** de Parquet et CSV (`read_parquet`, `read_csv`) : une vue SQL par fichier se crée en quelques millisecondes, sans import ni base à constituer.
- **Mémoire bornée** : DuckDB lit le Parquet par blocs et ne garde que ce qui est utile. Mesuré : 1 à 2 Go pour le processus entier, quelle que soit la taille des fichiers.
- **Lecture sélective** : seules les colonnes utiles sont lues, et les blocs du Parquet sont sautés d'après leurs statistiques (min, max). Une série filtrée sur un fichier de 6,75 milliards de lignes s'affiche en 0,6 s.
- **Calcul multicœur** : un regroupement sur 13,5 milliards de lignes prend 25 s sur 32 threads, 40 s sur 8 threads avec 4 Go de mémoire.
- **SQL standard** : les vues combinées (`UNION ALL BY NAME`) et les colonnes calculées s'écrivent en SQL ; colonnes identifiées par leur nom, quel que soit leur ordre dans le fichier.
- **Bac à sable intégré** : `allowed_directories`, `enable_external_access = false` et `lock_configuration = true` limitent DuckDB au dossier choisi (voir section 8).
- **Embarqué** : bibliothèque dans le processus, sans serveur à installer ni service à administrer.

**Pourquoi la version native (`@duckdb/node-api`)** : c'est un module N-API, dont l'interface binaire est stable : il se charge dans Electron **sans recompilation**. La version WebAssembly (DuckDB-WASM, dans la page) a été écartée : moins de cœurs utilisés, limites mémoire du WebAssembly, et extension Parquet téléchargée sur Internet à l'exécution.

**Alternatives écartées**
- **Moteur en mémoire de Perspective** : 133 octets par ligne en mémoire. Un Parquet de 20 Go demanderait 200 à 760 Go de RAM, soit au moins 20 fois trop. Limite pratique : environ 30 millions de lignes en 32 bits.
- **Python (pandas, Polars)** : une seconde pile à empaqueter et à faire communiquer avec l'interface, sans gain sur DuckDB pour ce besoin.
- **Base serveur (ClickHouse, PostgreSQL)** : installation et administration sur le poste, import des fichiers ; contraire au besoin d'une application autonome.

**Contreparties** : 62 Mo de bibliothèque native dans le paquet ; un CSV n'a ni index ni statistiques, donc chaque requête le relit en entier (le Parquet reste conseillé pour les gros fichiers).

### 4.2 Visualisation : Perspective, en serveur virtuel

**Pourquoi Perspective**
- **Composant complet** : grille virtualisée et une douzaine de types de graphes (lignes, barres, aires, heatmap, nuages de points, treemap…), avec un panneau de configuration (colonnes, regroupements, pivots, filtres, agrégats, tris, colonnes calculées, mise en forme). Écrire l'équivalent avec une bibliothèque de graphes seule (ECharts, Plotly…) aurait demandé des semaines.
- **Serveur virtuel** : Perspective peut déléguer tous ses calculs à une base SQL. Le viewer envoie sa configuration, le serveur virtuel la traduit en SQL DuckDB, et seules les données affichées (une page de la grille, les points d'un graphe) remontent à l'interface. C'est ce qui rend les gros fichiers utilisables.
- **Configuration sérialisable** : l'état d'un graphe est un objet JSON (`viewer.save()` / `viewer.restore()`). Il se stocke dans l'état du tableau de bord, et un LLM peut le produire, à condition de le contrôler (section 7).
- **Libre** (licence Apache 2.0) et actif.

**Le handler « hybride »** : le handler DuckDB fourni par Perspective copie toute vue dans une table temporaire, ce qui, pour l'affichage à plat d'un fichier de plusieurs milliards de lignes, revient à copier le fichier entier (21 Go de fichiers temporaires, puis disque plein, lors d'un test). Le POC utilise une variante (`hybridHandler.ts`) :
- vue à plat : une **vue SQL**, rien n'est copié ;
- vue groupée : une **table temporaire** (le résultat d'agrégation est petit, et il n'est pas recalculé à chaque défilement) ;
- **une connexion DuckDB par vue Perspective** : une connexion exécute ses requêtes une par une, et une seule connexion partagée faisait attendre tous les graphes derrière le plus lent.

Le handler corrige aussi les filtres de date (millisecondes converties en littéraux SQL), le min et max des barres de la grille avec `split_by`, et le générateur SQL utilisé pour les fenêtres et pour un `split_by` sans `group_by` (`rowid` absent des vues sur fichiers).

**Un seul niveau de calcul par graphe, et les tables dérivées.** Une vue Perspective lit **une seule table**, la regroupe (`group_by`, `split_by`) et applique **un agrégat** par colonne. Ses fenêtres (cumul, rang, `lag`, moyenne glissante) sont calculées ligne par ligne, et on ne peut pas regrouper ensuite sur leur résultat. Les calculs qui demandent deux tables ou plusieurs niveaux enchaînés passent par une **table dérivée** (0.5.0) : le moteur la construit à partir de paramètres contrôlés, et elle apparaît dans les sources comme les autres tables.

| Type | Paramètres | Colonnes obtenues | Stockage |
| --- | --- | --- | --- |
| **Jointure** (`join`) | tables A et B de la même simulation, colonnes de jointure, filtre sur B, colonne et agrégat | celles de A, plus une colonne tirée de B ; une seule valeur par clé, donc aucune ligne dupliquée | vue SQL sur A, et petite table des clés de B sous le filtre (50 millions de clés au plus) |
| **Monotone** (`duration_curve`) | mesure, filtre, séries, nombre de points (1 000 par défaut), moyenne préalable en option | séries, `percent` (part des valeurs supérieures ou égales, de 0 à 100), mesure | table |
| **Épisodes** (`episodes`) | mesure, condition, date, filtre, séries, scénarios (`runs`) | séries, `duration` (en pas de temps), `episodes`, `episodes_avg` (par scénario) | table |

- **État** : les paramètres sont dans l'état du tableau de bord (`derived`), modifiés par des actions typées ; annuler, aperçu de l'assistant et sessions les prennent en compte. Le registre des sources suit cet état et les dossiers ouverts : il calcule, recalcule ou supprime les tables, une à la fois. Chaque table garde son identifiant quand on la renomme.
- **SQL** : écrit par `backend/derived.ts` seulement. Chaque colonne est vérifiée dans le schéma, chaque valeur convertie au type de sa colonne puis écrite en littéral (une vue n'accepte pas de paramètre lié).
- **All simus** : `simu` est toujours une colonne de jointure ou une série, donc deux simulations ne se mélangent jamais.
- **Monotone** : les valeurs de tous les scénarios sont triées ensemble. Le point *b* prend le rang `1 + b × (n − 1) / (points − 1)` : toutes les courbes ont les mêmes abscisses, et gardent leur maximum et leur minimum.
- **Période** : si la table filtrée est bien plus courte qu'une autre table du dossier qui a les mêmes lignes (même filtre, même pas de temps), l'application cite cette autre table (`periodWarnings`). L'assistant est refusé tant qu'il ne la prend pas ou ne filtre pas la date ; à la main, c'est un avertissement.
- **Limite** : une table dérivée ne peut pas être calculée à partir d'une autre.

**Quantiles** : `median`, `p1`, `p5`, `p10`, `p25`, `p75`, `p90`, `p95` et `p99` sont des agrégats de tous les graphes. Le générateur SQL de Perspective écrit `nom(colonne)` : ce sont donc de simples macros DuckDB, déclarées par le handler. Le calcul est exact et garde les valeurs de chaque point en mémoire : à filtrer sur une très grande table.

**Alternatives écartées** : outils de BI (Superset, Grafana, Power BI) : serveur à déployer, ou pas de pilotage fin par un assistant ; bibliothèque de graphes seule : tout le panneau de configuration à écrire.

### 4.3 Application de bureau : Electron

**Besoin** : le client utilise lui-même le POC sur son poste Windows, sur des fichiers locaux volumineux, sans infrastructure.

**Pourquoi Electron**
- **Node.js dans le processus principal** : DuckDB natif s'y charge directement (Tauri impose un moteur en Rust ; .NET imposerait de réécrire l'interface et de se passer de Perspective, qui est un composant web).
- **Un seul code** pour le navigateur (développement) et l'application de bureau : l'interface est une page web, le moteur un module Node.
- **Chromium connu** : le rendu de Perspective (WebAssembly, WebGL) est identique en développement et chez le client.
- **Réseau du système** : les requêtes au LLM passent par `net.fetch`, la pile réseau de Chromium, qui utilise le proxy du système et le **magasin de certificats Windows** (nécessaire pour un serveur interne signé par une autorité d'entreprise ; le `fetch` de Node n'utilise ni l'un ni l'autre).
- **Dialogue natif** de choix de dossier : le chemin des données ne vient jamais de l'interface ni du LLM.
- **Fuseau horaire maîtrisé** : la page tourne en UTC (`Emulation.setTimezoneOverride`), pour que dates affichées, filtres et fichiers concordent.

**Durcissement** : `contextIsolation`, `sandbox`, pas de `nodeIntegration` ni de script de préchargement, navigation et ouverture de fenêtres externes bloquées.

**Contreparties** : paquet de 190 Mo (450 Mo décompressé, dont Chromium et 62 Mo de DuckDB) ; exécutable non signé dans cette version (alerte SmartScreen).

**Empaquetage** : electron-builder, cible **zip** (pas d'installateur : pas de droits d'administrateur nécessaires). DuckDB est hors de l'archive `asar` (une bibliothèque native ne se charge pas depuis l'archive).

### 4.4 Interface : React, TypeScript, Vite

- **React** : composants pour les panneaux, les onglets et les blocs ; Perspective s'y intègre comme un élément HTML personnalisé (`<perspective-viewer>`).
- **TypeScript partout** : les types de l'état, des actions et du protocole (`src/shared/`) sont **partagés** entre l'interface et le moteur. En développement, Node 24 exécute le TypeScript du moteur directement (suppression native des types), sans étape de compilation.
- **Vite** : rechargement à chaud de l'interface, relais des WebSocket vers le moteur en développement, construction de production.
- Pas de bibliothèque de gestion d'état (Redux…) : l'état est détenu par le moteur (section 6), l'interface ne fait que l'afficher et envoyer des actions.

### 4.5 Transport : WebSocket sur 127.0.0.1

- Le **client Perspective parle WebSocket** nativement : aucun adaptateur à écrire.
- **Même transport** dans le navigateur (développement) et dans Electron : un seul chemin à tester.
- Le moteur **pousse** les changements (état, progression de l'assistant) à l'interface, sans interrogation périodique.
- Écoute sur **127.0.0.1 uniquement**, port aléatoire, et refus de toute connexion dont l'en-tête `Origin` ou `Host` est étranger (protection contre une page web tierce et contre le *DNS rebinding*).
- Les canaux internes d'Electron (`MessagePort`, IPC) ont été écartés pour le POC : ils auraient demandé un second transport pour le développement dans le navigateur.

### 4.6 Assistant : boucle de *tool calling* maison

- **Pas l'agent intégré de Perspective** : il écrit des expressions ExprTK (langage du moteur en mémoire de Perspective), incompatibles avec DuckDB, et ne connaît ni les onglets ni l'agencement.
- **Pas de framework d'agent** (LangChain, etc.) : la boucle tient en 160 lignes (`loop.ts`), et le POC garde la maîtrise de chaque contrôle, des limites et des messages d'erreur renvoyés au modèle.
- **Interface de fournisseur commune** (`LlmProvider`) avec deux implémentations :
  - **Claude** par le SDK officiel : le raisonnement doit être renvoyé tel quel d'un tour à l'autre, la mise en cache du prompt réduit le coût des longues conversations, les nouvelles tentatives sont gérées par le SDK ;
  - **compatible OpenAI** par `fetch`, sans dépendance : c'est le protocole des serveurs d'inférence courants (vLLM, etc.), donc d'un serveur interne.
- Le fournisseur (URL, modèle, clé) est **configuré par l'utilisateur** dans l'application : l'exécutable ne contient ni adresse ni clé.

**Pourquoi pas de serveur MCP** : MCP (*Model Context Protocol*) est un protocole ouvert qui standardise l'accès d'une application à LLM (client MCP) à des outils et des données exposés par un serveur MCP, en JSON-RPC. Son intérêt est de brancher un même serveur sur plusieurs clients. L'application n'en utilise pas : elle s'appuie directement sur le *tool calling* de l'API du modèle, le mécanisme sur lequel MCP repose lui aussi.
- L'assistant et ses outils sont dans la même application : il n'y a pas d'autre client à qui exposer les outils.
- Chaque appel passe sans intermédiaire par les mêmes actions typées et les mêmes contrôles que l'interface.
- Aucun serveur ni processus supplémentaire n'est ouvert sur le poste, et le LLM ne peut rien faire en dehors des 21 outils.
- Les deux types de fournisseurs (API Claude, serveur compatible OpenAI) acceptent directement des outils dans la requête.

MCP deviendrait utile pour piloter les tableaux de bord depuis un autre assistant (les outils et leurs contrôles existent déjà, il suffirait de les exposer), ou pour donner à l'assistant l'accès à d'autres sources de l'entreprise. Il faudrait alors vérifier que les valeurs de mesure ne partent toujours pas vers un LLM, puisqu'un client MCP externe utiliserait son propre modèle.

### 4.7 État du tableau de bord : un objet JSON et des actions typées

- Tout le tableau de bord tient dans **un objet JSON versionné** (`AppState`) : onglets, rangées, blocs (graphe ou texte), et pour chaque graphe sa table et sa configuration Perspective.
- Toute modification passe par une **action typée** (`create_tab`, `add_chart`, `move_block`…), validée par `parseAction` puis appliquée par une fonction pure (`applyAction`). **Les mêmes actions servent à l'interface et à l'assistant** : l'assistant ne peut rien faire que l'utilisateur ne puisse faire à la main, et ses graphes restent modifiables à la main.
- L'état est détenu par le moteur et diffusé à l'interface à chaque changement.
- Les états étant reconstruits sans être modifiés (les parties inchangées sont partagées), le moteur garde un **historique d'états entiers** pour annuler et rétablir (100 étapes). Les modifications de l'assistant restent en **aperçu** : le moteur garde l'état d'avant sa première modification, rétabli par « Reject ». Revenir à un état ancien donne une nouvelle révision aux graphes changés, ce qui reconstruit leur viewer.
- Un objet JSON unique rend la sauvegarde simple : une **session** (fichier `.rtedash`, version 0.3.0) contient cet objet, la liste des simulations ouvertes et, depuis la 0.5.0, les instructions de session pour l'assistant, sans aucun chemin local. À l'ouverture, le dossier du fichier devient la racine de données et les simulations sont rouvertes par leur nom.

## 5. Organisation du code

```
src/
  shared/      types et règles communs : état, actions, protocole, catalogue des plugins
  backend/     moteur (Node.js)
    server.ts        HTTP, WebSocket /ws et /api, contrôle Origin/Host
    duckdb.ts        instance DuckDB restreinte, adaptateur @duckdb/node-api → Arrow
    hybridHandler.ts serveur virtuel Perspective sur DuckDB (variante hybride)
    sources.ts       dossiers, une vue par fichier, vues combinées, tables dérivées
    derived.ts       SQL des tables dérivées (jointure, monotone, épisodes)
    appState.ts      état du tableau de bord, historique (annuler, rétablir), aperçu de l'assistant
    session.ts       enregistrement et ouverture des sessions
    api.ts           méthodes du canal /api
    llm/             fournisseurs : interface commune, Claude, compatible OpenAI, réglages
    assistant/       boucle, outils, prompt, contrôle des graphes et des expressions, fichiers joints
  renderer/    interface React (sources, onglets, blocs, discussion, réglages)
  electron/    processus principal : fenêtre, dialogue de dossier, net.fetch, fuseau UTC
scripts/       données factices, mesures de volume, tests de l'exe
```

### Parcours d'un graphe

1. L'utilisateur clique sur une table (ou l'assistant appelle `add_chart`) : une action `add_chart` modifie l'état ; le moteur diffuse le nouvel état.
2. L'interface crée un `<perspective-viewer>` et lui applique la configuration (`restore`).
3. Le viewer demande au serveur virtuel, par `/ws`, une vue correspondant à sa configuration.
4. Le handler hybride ouvre une connexion DuckDB pour cette vue ; le générateur SQL de Perspective écrit la requête (vue SQL à plat, ou table temporaire si elle est groupée).
5. DuckDB lit les colonnes et les blocs utiles des fichiers ; le résultat remonte en Arrow, page par page.
6. Un réglage fait à la souris dans le viewer remonte au moteur en action `update_chart`.

### Parcours d'une demande à l'assistant

1. Le message part au moteur par `/api` (`assistantSend`), avec le plan du fichier joint s'il y en a un (lu auparavant par `assistantAttach`).
2. Le moteur appelle le LLM avec le prompt système, l'historique et les schémas JSON des 21 outils. À chaque nouveau message, les résultats d'outils des demandes précédentes sont raccourcis à leur début (identifiants compris) : la conversation entière est renvoyée à chaque tour, et d'anciennes listes de valeurs la rendaient plus lente et plus coûteuse.
3. Le LLM répond par des appels d'outils. Le moteur les exécute dans l'ordre, chacun après contrôle, et renvoie les résultats (erreurs comprises) au LLM.
4. Chaque action réussie modifie l'état, diffusé aussitôt : les onglets et les graphes apparaissent au fil de l'exécution.
5. La boucle s'arrête à la réponse texte du LLM. Tous les 30 tours ou 60 appels d'outils, elle se met en pause et demande à l'utilisateur de continuer ou d'arrêter (pas de limite fixe). Le bouton Stop l'interrompt à tout moment, jusqu'à la requête HTTP en cours.

## 6. Les données

- **Racine de données** : un dossier choisi par l'utilisateur dans le dialogue Windows. Chaque sous-dossier (par exemple « Simu 1 ») est une simulation.
- **Une vue DuckDB par fichier** (`read_parquet` ou `read_csv`), nommée `<simu>__<fichier>`. Ouvrir un dossier ne lit que les métadonnées : instantané en Parquet.
- **Vues combinées** (`all__<fichier>`, « All simus » dans l'interface) : le même fichier de toutes les simulations ouvertes, réunies par `UNION ALL BY NAME` avec une colonne `simu`. Les colonnes sont associées par leur nom ; un type qui diffère d'un fichier à l'autre est promu (entier et texte deviennent du texte).
- **Calcul à la demande** : rien n'est précalculé, chaque graphe lance sa requête au moment où il s'affiche.

| Mesure (portable de test : 24 cœurs, 32 Go de RAM, SSD) | Résultat |
| --- | --- |
| Données testées | 2 simulations, 13,5 milliards de lignes, 36 Go de Parquet (dont deux fichiers de 18 Go) |
| Ouverture d'un dossier | 0,5 s |
| Une série (un lieu, une métrique) dans le temps | 0,6 à 1,9 s |
| Regroupement sur les 13,5 milliards de lignes | 25 à 40 s |
| Mémoire de l'application | 1 à 2 Go, quelle que soit la taille des fichiers |
| Fichiers temporaires de DuckDB | aucun |

Tables dérivées, sur les mêmes données (« All simus », poste limité à 8 threads et 4 Go) :

| Table dérivée | Création | Graphe |
| --- | --- | --- |
| Jointure : échanges aux heures de défaillance de la France | 1,5 s | 1,4 s |
| Monotone de la consommation de la France (21 millions d'heures) | 4,8 s | moins de 0,1 s |
| Épisodes de défaillance de la France | 3,1 s | immédiat |

La valeur de 40 s simulait un poste de 16 Go (DuckDB limité à 8 threads et 4 Go de mémoire).

## 7. L'assistant

L'assistant traduit une demande en langage naturel (« un onglet par pays avec la consommation des deux simus ») en une suite d'actions. Il n'agit que par **21 outils** :

| Famille | Outils |
| --- | --- |
| Exploration | `list_sources`, `open_folder`, `get_schema`, `distinct_values`, `get_dashboard`, `get_style_schema` |
| Onglets | `create_tab`, `rename_tab`, `select_tab`, `remove_tab` |
| Graphes | `add_chart`, `update_chart` |
| Tables dérivées | `create_join`, `create_duration_curve`, `create_episodes`, `remove_derived_table` |
| Textes | `add_text`, `update_text` |
| Agencement | `move_block`, `resize_block`, `remove_block` |

**Spécification de graphe** : le LLM ne fournit pas la configuration brute de Perspective, mais une spécification structurée (`plugin`, `columns`, `group_by`, `split_by`, `filter`, `aggregates`, `sort`, `expressions`, `windows`, mise en forme), que le moteur convertit.

**Trois niveaux de contrôle avant toute modification** :
1. **Contrôles du moteur** : plugin connu, colonnes présentes dans le schéma, agrégats et opérateurs de filtre permis pour le type de chaque colonne (d'après les capacités annoncées par le serveur virtuel), valeurs de filtre converties au type de la colonne, mise en forme validée contre les schémas des plugins, argument inconnu refusé.
2. **`validate("viewer", …)` de Perspective** : forme de la configuration.
3. **Essai à blanc** : un `DESCRIBE` de la requête SQL générée, qui ne lit aucune donnée (5 à 17 ms) et attrape ce que DuckDB refuserait.

Un appel refusé ne modifie rien ; le message d'erreur, qui liste les valeurs possibles, est renvoyé au LLM, qui corrige son appel. Le moteur renvoie aussi des **avertissements** (par exemple quand un graphe additionne plusieurs scénarios), pour que le LLM corrige ou signale son choix.

**Écriture naturelle** (`assistant/naturalSpec.ts`) : une expression écrite là où un nom est attendu (`hour(view_date)` dans un axe), un quantile montré par son nom, une liste de nombres dans un filtre sont réécrits par l'application au lieu d'être refusés. Le résultat passe par les mêmes contrôles que le reste.

**Colonnes calculées** : le LLM peut écrire des expressions SQL DuckDB (heure d'une date, `CASE`, conversion d'unité). Chaque expression est analysée par DuckDB (`json_serialize_sql`) et refusée si son arbre contient autre chose qu'une liste blanche : colonnes de la table, constantes, opérateurs, `CASE`, `CAST`, fonctions scalaires autorisées. Le SQL enregistré est celui que DuckDB **régénère** à partir de l'arbre, jamais le texte du LLM.

**Aucune règle métier codée en dur** : l'assistant déduit, par exemple, le pays d'un code de lieu, annonce la correspondance retenue, et pose une question si la demande est vraiment ambiguë.

**Instructions de l'utilisateur** (depuis la 0.5.0) : la consigne du code (`assistant/prompt.ts`) ne contient que des règles génériques. Ce qui est propre à un type de données est écrit par l'utilisateur dans l'application, puis ajouté à la consigne à chaque demande :
- un **profil** actif, gardé sur le poste dans `instruction-profiles.json` (dossier de l'application) : instructions générales et codes couleur ;
- les **instructions de la session**, enregistrées dans le `.rtedash`.

Le profil par défaut, « Antares » (`assistant/defaultProfile.ts`), contient la partie métier de la consigne des versions précédentes (colonnes, scénarios et statistiques, libellés, capacités) et les couleurs du rapport d'exemple du client. L'assistant n'a aucun outil pour modifier les instructions. Les avertissements des outils (mélange de scénarios, moyenne sur plusieurs pas de temps) parlent encore de scénarios : ils restent dans le code.

**Codes couleur des séries** (0.5.0) : Perspective ne colore les séries d'un `split_by` que par leur rang (`columns_config.<colonne>.palette` = `linear-gradient(to right, c1, c2, …)`, la i-ème couleur pour la i-ème série). L'assistant donne donc, pour chaque **valeur**, le **libellé** du profil qui la nomme (`series_colors` de `add_chart` / `update_chart`) ; l'application refuse un libellé absent du profil, prend sa couleur et garde le libellé, montré dans le menu du bloc pour vérifier la correspondance. Couleurs gardées dans le bloc (`seriesColors: {colors, labels, enabled}`, action `set_series_colors`, enregistrées dans les sessions). Après chaque dessin, l'interface lit les séries dans le viewer (`view.column_paths()`) et refait la palette de chaque colonne affichée (avec plusieurs niveaux de `split_by`, une série sans couleur pour sa combinaison prend celle d'une de ses valeurs, du dernier niveau au premier), puis la pose par `restore()` comme une normalisation (`baseline`). Pas de nouvelle agrégation : seulement des métadonnées et la relecture du résultat déjà agrégé. Une palette changée à la main désactive les codes du graphe (même étape d'annulation) ; la case **Use colour codes** du menu du bloc les remet. Le profil n'est jamais lu par le graphe : changer de profil ne change pas les graphes faits.

Les modèles testés, leurs résultats et les prérequis d'un serveur interne sont dans `COMPARATIF_LLM.md`.

## 8. Sécurité et confidentialité

Les valeurs des simulations ne quittent jamais le poste : le LLM ne voit que la structure des données, jamais les valeurs mesurées.

| Envoyé au fournisseur du modèle | Jamais envoyé |
| --- | --- |
| Noms des dossiers, des tables et des colonnes | Valeurs de `metric_value` et autres mesures |
| Types des colonnes | Lignes de données |
| Valeurs distinctes des colonnes de dimension (lieux, métriques, scénarios) | Chemin des dossiers sur le disque |
| Votre message, vos instructions (profil actif, codes couleur, session), la configuration des graphes et le début des textes du tableau de bord (300 caractères par bloc) | Clé d'API (elle ne sert qu'à authentifier la requête) |
| Fichier joint : plan d'un rapport HTML (titres, structure des graphes et des tableaux, paragraphes à nombres masqués si on le demande), ou texte entier d'un `.txt` / `.md` | Valeurs des graphes et des tableaux d'un rapport HTML |

- **Aucun serveur ouvert sur le réseau** : écoute sur 127.0.0.1 uniquement, contrôle des en-têtes `Origin` et `Host` (section 4.5).
- **DuckDB confiné** au dossier de données : `allowed_directories` = la racine choisie, `enable_external_access = false`, extensions jamais téléchargées ni chargées automatiquement, `lock_configuration = true` (aucune requête ne peut lever ces restrictions). Changer de racine crée une nouvelle instance DuckDB. Le chemin vient du dialogue Windows, jamais de l'interface ni du LLM ; les dossiers s'ouvrent par leur nom (`..`, chemins absolus et liens sortant de la racine refusés).
- **Pas de SQL libre venant du LLM** : le moteur écrit les requêtes à partir de paramètres validés ; noms vérifiés contre le schéma, valeurs passées en **paramètres liés**. Seule exception, les colonnes calculées, contrôlées par liste blanche (section 7). Leurs valeurs ne sont jamais renvoyées au LLM : elles ne servent qu'à l'affichage.
- **Tables dérivées** : leurs lignes peuvent dépendre de mesures (par exemple les heures où `LOLD > 0`). Les lectures dont le résultat part au LLM (`distinct_values`, comptages des avertissements) portent donc sur la table d'origine, sans les conditions sur les mesures ; durées et nombres d'épisodes sont traités comme des mesures.
- **Pas de lecture indirecte des mesures** : `distinct_values` refuse les colonnes de mesure, et aucune information renvoyée au LLM ne dépend d'un filtre sur une mesure. La version 0.2.1 a corrigé une exception : un avertissement de contrôle pouvait apparaître ou non selon un tel filtre.
- **Clé d'API** : saisie dans l'application, gardée en mémoire par le moteur, jamais renvoyée à l'interface, effacée si l'adresse ou le type de fournisseur change. Le SDK Claude ne lit aucune clé de l'environnement ni du disque. Elle est à ressaisir à chaque lancement.
- **Contenu des fichiers** : les noms et valeurs lus dans les fichiers sont traités comme des données non fiables, jamais comme des instructions pour l'assistant (consigne du prompt système). De même pour un **fichier joint** : il est lu par le moteur (`assistant/attachment.ts`), qui n'extrait d'un rapport HTML que sa structure (aucune valeur Y, aucun nombre de cellule, aucune infobulle ; nombres des paragraphes remplacés par `#`) et le présente au LLM comme une donnée, pas comme une consigne. **View** montre à l'utilisateur exactement ce qui part. Même si le LLM était trompé, il ne pourrait agir que par les outils contrôlés ci-dessus.
- **Interface** : les textes du tableau de bord sont rendus en Markdown restreint par des nœuds texte React, jamais interprétés comme du HTML ; aucun lien ne s'ouvre depuis un contenu qui peut venir du LLM.
- **Sessions** : une session reçue d'un collègue est une donnée non fiable. Le fichier est entièrement contrôlé avant tout changement (format, version, limites d'agencement, noms de dossiers sans `..` ni séparateur, 5 Mo au plus), et l'état est reconstruit à partir des seules valeurs contrôlées, avec de nouveaux identifiants. Les colonnes calculées passent par la même liste blanche que celles du LLM ; celles qui sont refusées sont retirées et signalées. Le fichier ne contient ni chemin local, ni clé, ni conversation ; ses chemins viennent des dialogues Windows, jamais de l'interface ni du LLM.
- **Fichiers CSV** : les règles ci-dessus supposent que les colonnes de mesure sont reconnues comme des nombres. Un CSV d'une autre structure que celle décrite dans le mode d'emploi (section 2) peut être mal lu, et l'assistant peut alors lire les valeurs de `metric_value` (voir les limites du mode d'emploi).

## 9. Points d'attention techniques

- **Interfaces non documentées de Perspective** : l'adaptateur entre `@duckdb/node-api` et le handler DuckDB de Perspective, et le handler hybride, s'appuient sur des éléments internes (générateur SQL, `VirtualServer` du module WebAssembly). Ils sont à revérifier à chaque mise à jour de Perspective : d'où les versions figées.
- **Limites héritées de Perspective** : la grille à plat ne s'affiche pas au-delà de quelques milliards de lignes : le backend annonce au plus 100 millions de lignes, et la grille montre les premières ; défilement lointain lent (`LIMIT/OFFSET`) ; filtre « OU » ignoré par le générateur SQL ; infobulles de la heatmap absentes avec un axe vertical numérique (contourné par l'assistant).
- **Non fait dans le POC** : signature de l'exécutable, tests automatisés intégrés à la construction (les vérifications sont des scripts Node lancés à la main).
- **Développement** : `npm run dev` (moteur et interface dans un navigateur), `npm run dev:electron`, `npm run package` (zip Windows), `npm run typecheck`, `npm run lint`, `npm run gen:data` (données factices).

La liste des limites fonctionnelles est dans le mode d'emploi (`MODE_EMPLOI.md`, section 5).
