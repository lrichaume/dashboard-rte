Projet dashboard pour RTE qui veulent pouvoir générer des graphes notamment via un agent IA.

## Installation

```
npm ci
npm run gen:data
```

`gen:data` génère les dossiers factices `data/fake/Simu 1` et `data/fake/Simu 2` (Parquet), à partir des CSV de `public/data/`.

Test de volume : `npm run gen:volume -- --out=C:\rte-volume` crée, hors du dépôt, `Simu 1` et `Simu 2` avec les petits fichiers, un Parquet de 20 Go et trois de 0,5 / 1 / 1,5 Go chacun (environ 46 Go, plusieurs heures ; reprise possible, options `--big-gb`, `--medium`, `--simus`).

## Lancement

- `npm run dev` : backend (DuckDB, http://127.0.0.1:3001) et interface Vite (http://127.0.0.1:5173) ; ouvrir l'interface dans un navigateur.
- `npm run dev:electron` : construit puis lance l'application Electron (backend dans le processus principal).
- `node src/backend/cli.ts --static [dossier]` : backend seul servant l'interface construite (`npm run build` avant), sur un autre dossier de données si besoin.

## Empaquetage Windows

`npm run package` produit `release/Dashboard RTE-<version>-win.zip` : le décompresser et lancer `Dashboard RTE.exe`. Les données factices de `Simu 1` sont embarquées dans `resources/sample-data`.

## Vérifications

`npm run typecheck` et `npm run lint`.
