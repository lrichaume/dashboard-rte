# Plan du POC

**Échéance : première version utilisable par le client le vendredi 4 décembre 2026**, sous forme d'exécutable Electron pour Windows, sur données factices.

Scénario de démo cible :
> « Charge-moi le dossier Simu 1 (une dizaine de vues) et le dossier Simu 2 (une dizaine de vues), et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus. »

## Découpage indicatif (5 jours)
Les risques techniques passent en premier : module natif DuckDB dans Electron, empaquetage, tool calling avec le serveur Qwen.

### J1. Squelette et Electron
- Frontend Vite, React et TypeScript ; backend Node en TypeScript : DuckDB natif, serveur virtuel hybride (`reference/spike/`), WebSocket sur 127.0.0.1 (ou `MessagePort` dans Electron).
- Le même backend se lance seul (`npm run dev` : interface dans le navigateur) ou dans Electron (`npm run dev:electron`).
- **Test d'empaquetage dès J1** : un `.exe` qui démarre sur une machine sans Node, charge DuckDB et affiche un viewer sur un fichier factice.
- Script de données factices (adapter `reference/spike/gen.py`) : dossiers `Simu 1` et `Simu 2`, une dizaine de fichiers « vues » chacun, avec l'ordre de colonnes qui varie, des métriques dont `LOAD`, et des valeurs différentes entre les deux simus.

### J2. Sources, onglets et blocs
- Ouvrir un dossier : une table (vue DuckDB) par fichier ; vue combinée par type de vue avec une colonne `simu` (`UNION ALL BY NAME`) ; liste des sources.
- Onglets React, chaque onglet étant une liste de blocs graphe, d'après l'état JSON versionné et les actions typées. Plusieurs graphes par onglet.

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
- Fichiers des « vues » : CSV, Parquet ou les deux ?

## Fait / décisions
- Pas de règle métier codée en dur pour interpréter les noms de variables ; l'assistant demande des précisions si besoin (27/11).
<!-- À compléter au fil des fonctionnalités -->
