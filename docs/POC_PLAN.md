# Plan du POC

Objectif : faire la démo des fonctionnalités visées, sur données factices. Scénario de démo cible (fonctionnalité 5) :

> « Charge-moi le dossier Simu 1 (une dizaine de vues) et le dossier Simu 2 (une dizaine de vues), et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Fonctionnalités, dans l'ordre

### 0. Squelette
- Frontend Vite, React et TypeScript ; backend Node en TypeScript : DuckDB natif, serveur virtuel hybride (`reference/spike/`), WebSocket sur 127.0.0.1.
- Un viewer affiche un fichier factice.
- Script de données factices (adapter `reference/spike/gen.py`) : dossiers `Simu 1` et `Simu 2`, une dizaine de fichiers « vues » chacun (comme `view_year_link`, `view_hour_area`…), avec l'ordre de colonnes qui varie, des métriques dont `LOAD`, et des valeurs différentes entre les deux simus.
- Fini quand : `npm run dev` lance tout, et le viewer affiche et regroupe les données.

### 1. Sources de données
- Ouvrir un dossier : une table (vue DuckDB) par fichier, nommée d'après le dossier et le fichier.
- Pour comparer des simulations : une vue combinée par type de vue, avec une colonne `simu` (`UNION ALL BY NAME`).
- Liste des sources dans l'interface.

### 2. Onglets et blocs
- Onglets en React, chaque onglet étant une liste de blocs (graphe ou texte), d'après l'état JSON et les actions typées.
- Ajouter, supprimer et renommer un onglet ou un bloc ; plusieurs graphes par onglet.

### 3. Sauvegarde et rechargement
- Export et import de l'état JSON (avec un numéro de version).

### 4. Assistant LLM (panneau de discussion)
- Boucle de tool calling dans le backend ; fournisseur Ollama d'abord.
- Outils (première liste) : `list_sources`, `open_folder`, `get_schema`, `distinct_values` (colonnes de dimension seulement), `create_tab`, `add_chart` (table + configuration de viewer), `update_chart`, `add_text`, `remove_tab`, `remove_block`.
- Valider chaque configuration avant de l'appliquer (`validate("viewer", …)` de Perspective, schéma de la table) et renvoyer les erreurs au LLM.
- Afficher dans la discussion les actions effectuées.

### 5. Scénario de démo
- Le prompt ci-dessus fonctionne de bout en bout sur les données factices.

### 6. Electron (lancement par double-clic)
- Le backend devient le processus principal d'Electron. Vérifier le chargement du module natif DuckDB ; envisager un `MessagePort` à la place de la WebSocket.

### 7. Fournisseur Claude API (si confirmé)

## Questions ouvertes
- Comment déduire le pays de `metric_location` (`fr_node`, `de_fr_link`, `v_me_h2_short_fr_node`…) ? Une liaison relie deux pays. Règle à faire valider par le client.
- Un « dossier » contient-il toujours le même jeu de « vues » ? Est-ce que les fichiers sont en CSV, en Parquet, ou les deux ?
- La valeur réelle de `metric_id` pour la consommation (`load` ?).

## Fait / décisions
<!-- À compléter au fil des fonctionnalités -->
