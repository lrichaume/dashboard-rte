# Étape 3 : résultats des tests menés par Claude (27/11/2026)

Tests lancés à la demande, en parallèle de l'apprentissage. Les exercices de l'étape 3 restent à faire.

## Conditions et limites (à lire avant les chiffres)
- **Machine** : espace de travail Linux de Claude, **2 cœurs, 7,8 Go de RAM**, sans swap. Ce n'est pas la machine Windows de 16 Go du client : les **temps** ne sont pas transposables ; les **rapports de taille**, les **comportements** et les **ordres de grandeur de mémoire** le sont davantage.
- **Versions** : Perspective 5.9.3 (celle du projet), **Node 22.23** (le projet est en 24), **Chrome 153** (le tien est en 157), DuckDB node-api 2.0.1, DuckDB-WASM 1.32.0, apache-arrow 21.2.
- **Données factices** générées avec mes hypothèses de cardinalité : 12 métriques, 60 nœuds ou 80 liaisons, jusqu'à 15 `breakdown_properties`, soit 5 737 séries ; variante « scénarios » (200 scénarios, pas horaire sur un an) et variante « agrégée » (4 statistiques). Valeurs arrondies en float32 comme dans les fichiers du client.
- **Le plus gros fichier testé fait 2 milliards de lignes** (6,9 Go en Parquet, données triées). Je n'ai pas pu tester 20 Go de Parquet ni plusieurs gros fichiers chargés en même temps (disque et RAM insuffisants).

## 1. Tailles : octets par ligne selon le format (mesuré)

| Variante, ordre des lignes | CSV | Parquet zstd | Parquet snappy | Arrow (dictionnaire) | Perspective en mémoire |
|---|---|---|---|---|---|
| scénarios, triée | 73 | **3,9** (3,5 sur 2 milliards de lignes) | 5,1 | 40 | **133** (32 bits) |
| scénarios, aléatoire | 122 | **8,9** | 10,4 | 40 | 133 |
| agrégée, triée | 72 | 4,8 | 6,7 | 40 | 133 |
| agrégée, aléatoire | 121 | 8,8 | 9,8 | 40 | 133 |

- `metric_value` représente 3 à 5 octets des 4 à 9 octets du Parquet. Si les vraies valeurs se compressent mal, on peut monter jusqu'à 8 octets pour elle seule. **Hypothèse retenue : 3,5 à 12,6 octets par ligne en Parquet.**
- **Un Parquet de 20 Go contiendrait donc 1,6 à 5,8 milliards de lignes** ; un Parquet de 5 Go, 0,4 à 1,4 milliard.
- Perspective consomme **133 octets par ligne** en 32 bits (identique dans Node et dans Chrome) et **environ 156 octets par ligne** en 64 bits (Chrome). Pendant un chargement d'un seul bloc, le tas monte à environ **2,7 fois** la mémoire réellement utilisée (10 millions de lignes : 1,27 Gio utilisés, 3,4 Gio de tas).

## 2. Mode en mémoire (WebAssembly 32 et 64 bits) : écarté pour les gros fichiers

- **32 bits (Chrome et Node)** : 10 millions de lignes en un seul fichier donnent 3,4 Gio de tas sur 4. La limite est donc d'environ 12 millions de lignes en un seul chargement. Un second fichier de 5 millions de lignes a encore tenu, parce que le moteur a réutilisé l'espace libéré. Théoriquement, on peut aller jusqu'à environ 32 millions de lignes en chargeant par morceaux (non testé).
- **64 bits (Chrome 153)** : il fonctionne (6 millions de lignes chargées et affichées). 10 millions de lignes ont fait planter Chrome, mais très probablement par manque de RAM dans mon espace de travail : **non concluant**, à refaire chez toi.
- **64 bits (Node 22)** : il ne se charge pas (`CompileError ... invalid table elements limits flags`). Perspective repasse alors automatiquement en 32 bits. À vérifier avec Node 24 et avec la version de Node d'Electron.
- **Capacité estimée** : 32 millions de lignes en 32 bits, environ 64 millions en 64 bits avec un budget de 10 Go. En Parquet, cela correspond à des fichiers de **100 à 800 Mo**. **Un Parquet de 20 Go demanderait 211 à 766 Go de mémoire** : au moins 20 fois trop, quelles que soient les hypothèses.
- **Réactivité** : un regroupement sur 10 millions de lignes prend 8 à 30 s (temps à refaire sur ta machine).
- **`page_to_disk` (Node)** : aucune économie de mémoire observée sur 5 millions de lignes. Pas approfondi.
- **Le mode serveur Node a les mêmes limites**, puisque c'est le même moteur WebAssembly. Ce que j'avais supposé au début de l'étape est confirmé par la mesure.

## 3. Serveur virtuel DuckDB : seul candidat qui tient le volume

### 3.1 Le `DuckDBHandler` de Perspective tel quel ne convient pas aux gros fichiers
- Il **matérialise chaque vue** dans une table temporaire (`CREATE TEMPORARY TABLE ... AS SELECT`). Pour une vue groupée, c'est petit. Pour l'**affichage à plat d'un fichier de 2 milliards de lignes**, c'est une **copie intégrale** : 5,2 Go de mémoire, puis 21 Go de fichiers temporaires, et l'erreur « No space left on device » au bout de 70 s.
- Il exige une colonne `rowid`, qu'une vue sur un Parquet n'a pas. Je la fournis par `read_parquet(..., file_row_number=true)`. Inconvénient : elle apparaît comme une colonne dans le viewer.

### 3.2 La variante « hybride » (écrite pour le test, `handlers.mjs`)
Une vue SQL pour l'affichage à plat (rien n'est copié), une table temporaire pour les vues groupées (le résultat de l'agrégation est petit, et il n'est pas recalculé à chaque défilement). J'ai écrit environ 50 lignes qui réutilisent le générateur SQL de Perspective. Une variante « vues seules », sur le modèle du handler ClickHouse, marche aussi, mais elle recalcule l'agrégation à chaque défilement.

### 3.3 DuckDB natif dans Node (`@duckdb/node-api`), hybride, 2 cœurs, mémoire limitée à 4,7 Gio

| Fichier, opération | Temps d'affichage |
|---|---|
| 2 milliards de lignes (6,9 Go), création de la vue | 0,04 s |
| affichage à plat (défilement virtuel) | 1,9 s |
| série temporelle filtrée (une métrique, un lieu), données **triées** | 1,0 s |
| idem sur 300 millions de lignes dans un ordre **aléatoire** | 4,3 s, soit environ 25 s extrapolé à 2 milliards |
| regroupement par métrique et lieu, sur tout le fichier | 35 à 42 s |
| regroupement par scénario, avec une expression | 21 s |
| `split_by` | 50 s |
| **pic de mémoire du serveur** | **370 à 480 Mio** |

- La mémoire ne dépend pratiquement pas de la taille du fichier : DuckDB lit le Parquet sur le disque, par blocs.
- Pour les regroupements sur tout le fichier, DuckDB répartit le calcul sur les cœurs disponibles : je m'attends à un gain d'un facteur 4 à 8 sur une machine à 8 ou 16 cœurs (**hypothèse**, à mesurer).
- **Ordre des lignes** : avec des données triées par série, DuckDB saute les blocs inutiles d'après leurs min et max, d'où un filtre en environ 0,15 s. Il faut savoir comment sont triés les fichiers réels. Sinon, un tri à l'import est envisageable, puisque le client accepte un temps de préparation.
- **Adaptation nécessaire** : `@duckdb/node-api` ne renvoie pas d'Arrow. J'ai écrit une couche qui convertit ses résultats avec `apache-arrow` et imite les deux méthodes qu'utilise le handler (`query` et `useUnsafe`). Le navigateur se connecte par WebSocket ; côté Node, un `wasmModule.VirtualServer` traite les requêtes. Ça marche, mais ce n'est **pas documenté** par Perspective, donc fragile à chaque mise à jour.

### 3.4 DuckDB-WASM dans la page (variante documentée par Perspective) : déconseillé
- Il fonctionne avec un CSV, mais **la lecture du Parquet a échoué** : DuckDB-WASM 1.32 télécharge son extension Parquet sur `extensions.duckdb.org` au moment de l'exécution, et ce site était bloqué dans mon environnement. Une application hors ligne devrait embarquer l'extension (non testé).
- Il est lent (moins de cœurs utilisés) et soumis aux limites mémoire du WebAssembly.

## 4. Autres découvertes
- **Expressions incompatibles** (vérifié) : le moteur Perspective utilise ExprTK (`bucket("view_date", 'D')`, `if {...}`), DuckDB utilise SQL (`date_trunc`, `CASE`). Une configuration sauvegardée avec des expressions ne passe pas d'un moteur à l'autre. Et **la doc dit que l'agent LLM écrit de l'ExprTK** : sur DuckDB, ses expressions risquent d'échouer. **À tester en priorité à l'étape 4.**
- **Types différents selon le moteur** : avec DuckDB, `scenario_id` (BIGINT) devient `float` dans le schéma Perspective, alors que le moteur Perspective infère `integer` depuis un CSV.
- **Limite des chaînes V8** : `MAX_STRING_LENGTH` vaut 536 870 888 caractères (Node 22). Un `response.text()` sur un CSV de plus d'environ 512 Mo échouera, donc il faut un `arrayBuffer()` (déduction, non testée dans Chrome).
- **L'ordre des colonnes varie d'un fichier client à l'autre** (d'après les extraits de `donnees_client.md` : dans `view_hour_area.csv`, `scenario_id` est en 5e position). Le code doit lire les noms de colonnes de l'en-tête, jamais une position.
- **Versions de DuckDB** : il faudra les figer comme celles de Perspective.

## 5. Architecture suggérée (à décider par toi)
**DuckDB natif dans un processus Node d'Electron** (processus principal ou `utilityProcess`), avec le handler hybride exposé en serveur virtuel Perspective, et le viewer dans la fenêtre. Conséquences :
- l'empaquetage Electron (étape 9) devient structurant et pourrait être avancé ;
- les fichiers Parquet se lisent directement, sans import (pour le CSV, conversion préalable ou lecture directe par DuckDB) ;
- **un seul moteur pour tous les fichiers**, ce qui évite d'avoir deux langages d'expressions dans les sauvegardes et pour l'agent. Une option hybride (petits fichiers dans le moteur Perspective) reste possible mais compliquée.

Questions ouvertes (hypothèses, non vérifiées) :
- **Transport** : WebSocket sur `127.0.0.1` ou `MessagePort` Electron. Le client Perspective accepte un `MessagePort`, ce qui serait plus sûr qu'une socket ouverte.
- **Module natif dans Electron** : `@duckdb/node-api` est un module natif, son chargement dans Electron est à vérifier.
- **Agent LLM** sur le serveur virtuel.
- **Mesures réelles** sur ta machine.

## 6. À mesurer sur ta machine (32 Go, puis plafonnée à 16 Go)
1. Le moteur 64 bits dans Chrome 157 avec 10, 20 et 40 millions de lignes : chargement, tas, plantage ou non.
2. DuckDB natif hybride sur un Parquet de 20 Go (environ 5,8 milliards de lignes triées avec `gen.py`), avec `memory_limit` réglé à 4 Go : les quatre configurations, et le pic de mémoire.
3. Plusieurs fichiers en même temps : une vue DuckDB par fichier.
4. Les mêmes mesures avec la mémoire plafonnée à 16 Go (msconfig).

## 7. Propositions pour la feuille de route (à recopier si tu es d'accord)
- **Décisions prises** : machine cible de 16 Go confirmée ; les gros fichiers sont en Parquet (jusqu'à 20 Go), plusieurs fichiers chargés en même temps (un de 20 Go et une dizaine de quelques Mo à 5 Go).
- **Contraintes** : mode en mémoire limité à environ 100 à 800 Mo de Parquet ; expressions ExprTK et SQL incompatibles ; types différents selon le moteur ; colonnes à identifier par leur nom ; `DuckDBHandler` d'origine inutilisable sur l'affichage à plat d'un gros fichier.
- **Étape 3** : la décision finale attend les mesures sur ta machine.

## Fichiers
Les scripts sont dans `etape3_spike.zip` (envoyé dans la conversation), avec un README. C'est du code jetable écrit par Claude : à comprendre avant toute réutilisation.