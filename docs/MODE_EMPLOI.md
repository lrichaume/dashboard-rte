# Dashboard RTE : mode d'emploi (POC)

Application de bureau Windows pour construire des tableaux de bord sur des fichiers de simulation, à la main ou en discutant avec un assistant (LLM). Version de démonstration : voir les limites en fin de document. Pour une prise en main pas à pas, suivre la visite guidée (`VISITE_GUIDEE.md`).

Les documents livrés sont dans le dossier `Documentation`, à côté de `Dashboard RTE.exe` :
- `MODE_EMPLOI.md` : ce document ;
- `VISITE_GUIDEE.md` : la visite guidée, avec une zone de remarques par étape ;
- `ARCHITECTURE.md` (et son schéma `ARCHITECTURE.png`) : comment l'application est construite, et ce qui est envoyé ou non au LLM ;
- `COMPARATIF_LLM.md` : les modèles de langage testés (Qwen et Claude) et leurs résultats.

## 1. Installation et lancement

1. Décompresser le fichier `Dashboard RTE-<version>-win.zip` dans un dossier de votre choix (par exemple `C:\Outils\Dashboard RTE`). Aucune installation, aucun droit administrateur.
2. Lancer `Dashboard RTE.exe`.
   - L'exécutable n'est pas signé : Windows peut afficher « Windows a protégé votre ordinateur ». Cliquer sur « Informations complémentaires », puis « Exécuter quand même ». Si la politique informatique de votre poste bloque l'exécution, voir avec votre service informatique.
3. Au premier lancement, l'application s'ouvre sur des **données d'exemple** (dossiers `Simu 1` et `Simu 2`, valeurs factices).

L'application n'écoute que sur la machine elle-même (`127.0.0.1`) : rien n'est accessible depuis le réseau.

## 2. Choisir ses données

Les données sont lues dans une **racine** : un dossier qui contient un sous-dossier par simulation, chacun avec ses fichiers « vues ».

```
D:\Simulations          <- racine
├── Simu 1
│   ├── view_hour_area.parquet
│   ├── view_year_area.parquet
│   └── ...
└── Simu 2
    ├── view_hour_area.parquet
    └── ...
```

- Panneau **Sources** (à gauche), bouton **Change...** : choisir la racine. Seuls les dossiers de cette racine sont lisibles par l'application (et par l'assistant).
- Bouton **Open** devant une simulation : ses fichiers deviennent des tables. Les fichiers ne sont jamais modifiés, ni copiés en mémoire : ils sont lus à la demande, même très gros (testé jusqu'à 20 Go par fichier).
- Formats : **Parquet** (testé). Le CSV est prévu mais n'a pas été testé.
- Quand plusieurs simulations sont ouvertes, la rubrique **All simus** propose, pour chaque type de vue, une table qui les réunit, avec une colonne `simu` en plus. C'est elle qu'il faut utiliser pour comparer des simulations sur un même graphe. L'ordre des colonnes peut varier d'un fichier à l'autre : les colonnes sont rapprochées par leur nom.

La racine choisie n'est pas mémorisée : elle est à choisir de nouveau à chaque lancement.

## 3. Construire un tableau de bord à la main

- **Onglets** : `+` pour en ajouter, double-clic sur un titre pour le renommer, `×` pour le fermer.
- **Graphes** : un clic sur une table du panneau Sources ajoute un graphe à l'onglet affiché. Le graphe se règle avec le panneau de configuration de Perspective (bouton de configuration du graphe) : type de graphe, colonnes, regroupements (`Group By`), séries (`Split By`), filtres, tri, agrégats, colonnes calculées, style.
  - Toujours choisir un **agrégat** (somme, moyenne…) pour les valeurs d'un graphe regroupé : sans agrégat explicite, la valeur affichée n'est pas une somme.
- **Agencement** : poignée `⠿` pour déplacer un graphe (glisser-déposer), bords du graphe pour changer sa hauteur et sa largeur, menu `⋯` pour des valeurs précises et le placement côte à côte.

## 4. L'assistant

Le panneau **Assistant** (à droite) crée et modifie les onglets et les graphes à partir d'une demande en langage courant, en français ou en anglais.

### Configurer le fournisseur LLM

Tant qu'aucun fournisseur n'est configuré, l'écran de réglages est ouvert ; ensuite, il s'ouvre par le lien **Settings**. Deux types de fournisseur :

| Fournisseur | URL | Modèle | Clé |
|---|---|---|---|
| **Claude API** (Anthropic) | `https://api.anthropic.com` (prérempli) | `claude-opus-5-5` (prérempli ; `claude-sonnet-5-5` est moins cher) | Clé d'API créée sur la console Anthropic (`console.anthropic.com`), facturée au compte de la clé |
| **Serveur compatible OpenAI** (serveur interne de votre entreprise, par exemple) | Adresse du serveur, se terminant en général par `/v1` | Nom du modèle sur ce serveur | Clé fournie par l'administrateur du serveur |

- **Save and test** enregistre les réglages et vérifie la connexion (sans utiliser le modèle, donc gratuitement) : le message indique si le modèle a été trouvé. Le panneau se ferme si la connexion fonctionne ; sinon, il reste ouvert avec le message d'erreur (les réglages restent enregistrés).
- Les réglages et la clé restent **en mémoire seulement** : ils sont à ressaisir à chaque lancement. La clé n'est jamais réaffichée et n'est envoyée qu'à l'adresse pour laquelle elle a été saisie (elle est effacée si l'URL ou le type de fournisseur change).
- Le proxy et les certificats de Windows sont utilisés automatiquement.
- Pour choisir entre un serveur interne (Qwen) et l'API Claude, et pour les prérequis d'un serveur interne, voir `COMPARATIF_LLM.md`.

### Exemples de demandes

- « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = LOAD) pour les deux simus. »
- « Dans l'onglet France, ne garde que le scénario 0. »
- « Ajoute à côté une heatmap de la consommation de la France : la date en X, l'heure de la journée en Y. »
- « Fais un tableau du total de LOAD par lieu et par simu, trié du plus grand au plus petit, avec des barres dans les cellules. »
- « Montre le cumul de la consommation française sur la période, une courbe par simu. »
- « Dans l'onglet France, mets les deux graphes l'un sous l'autre et réduis la hauteur du tableau à 250 px. »
- « Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet, deux par ligne, et supprime les onglets devenus vides. »
- « Sur le graphe de la France, mets la courbe de Simu 1 en bleu et celle de Simu 2 en rouge. »

Conseils :

- Préciser les codes exacts quand on les connaît (`metric_id = LOAD`), et les choix d'affichage (une courbe par simu sur un même graphe, ou deux graphes côte à côte).
- L'assistant annonce les correspondances qu'il a déduites (par exemple, le pays d'un code de lieu) et les titres d'onglets contiennent les codes utilisés : **vérifier ces correspondances**. Il peut se tromper, ou poser une question si la demande est ambiguë.
- Chaque action apparaît dans la discussion (✓ réussie, ✗ refusée avec la raison). Bouton **Stop** pour l'interrompre, lien **New** pour repartir d'une conversation vide (les onglets restent).
- Une demande prend en général de quelques secondes à une minute.
- L'assistant peut aussi réorganiser les graphes : les placer côte à côte ou l'un sous l'autre, changer leur taille, les déplacer vers un autre onglet.

### Ce qui est envoyé au LLM

- Envoyé : vos messages, les noms des dossiers, des tables et des colonnes, leurs types, les **valeurs distinctes des colonnes de dimension** (codes de métrique, de lieu, de scénario…) et la configuration des graphes.
- **Jamais envoyé** : les valeurs de mesure (`metric_value`), les lignes de données, le chemin de la racine sur votre disque.
- L'assistant n'écrit pas de requêtes libres : il ne peut agir que par des actions contrôlées par l'application (ouvrir un dossier de la racine, créer ou modifier un onglet ou un graphe…). Les colonnes calculées qu'il écrit sont vérifiées avant d'être appliquées.

## 5. Limites connues de cette version

- **Rien n'est sauvegardé** : onglets, graphes et réglages sont perdus à la fermeture de l'application.
- Les dates et heures sont affichées telles qu'elles sont stockées dans les fichiers, sans conversion de fuseau horaire.
- Une table de plus de 4 milliards de lignes reste vide en affichage « tableau » à plat : la filtrer (ou utiliser un graphe) avant de l'afficher. Le défilement loin dans une très grande table est lent.
- Les regroupements sur des milliards de lignes prennent de quelques secondes à environ une minute ; les autres graphes restent utilisables pendant ce temps.
- Un filtre « A ou B » sur deux colonnes différentes n'est pas possible dans la configuration des graphes (utiliser une liste de valeurs `in` sur une colonne, ou une colonne calculée).
