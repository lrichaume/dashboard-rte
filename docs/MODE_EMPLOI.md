# Dashboard RTE : mode d'emploi (POC)

Application de bureau Windows pour construire des tableaux de bord sur des fichiers de simulation, à la main ou en discutant avec un assistant (LLM). Version de démonstration : voir les limites en fin de document. Pour une prise en main pas à pas, suivre la visite guidée (`VISITE_GUIDEE.md`).

Les documents livrés sont dans le dossier `Documentation`, à côté de `Dashboard RTE.exe` :
- `MODE_EMPLOI.md` : ce document ;
- `VISITE_GUIDEE.md` : la visite guidée, avec une zone de remarques par étape ;
- `RAPPORT_EXEMPLE.html` : un petit rapport fictif (deux graphes), à joindre à un message de l'assistant pendant la visite guidée ;
- `ARCHITECTURE.md` (et son schéma `ARCHITECTURE.png`) : comment l'application est construite, et ce qui est envoyé ou non au LLM ;
- `COMPARATIF_LLM.md` : les modèles de langage testés (Qwen et Claude) et leurs résultats.

## 1. Installation et lancement

1. Télécharger le zip de la dernière version sur la page **Releases** du dépôt (https://github.com/lrichaume/dashboard-rte/releases), fichier `Dashboard.RTE-<version>-win.zip` (GitHub remplace l'espace du nom par un point), ou le prendre dans l'envoi reçu. Le décompresser dans un dossier de votre choix (par exemple `C:\Outils\Dashboard RTE`). Aucune installation, aucun droit administrateur.
2. Lancer `Dashboard RTE.exe`.
   - L'exécutable n'est pas signé : Windows peut afficher « Windows a protégé votre ordinateur ». Cliquer sur « Informations complémentaires », puis « Exécuter quand même ». Si la politique informatique de votre poste bloque l'exécution, voir avec votre service informatique.
3. Au premier lancement, l'application s'ouvre sur des **données d'exemple** (dossiers `Simu 1` et `Simu 2`, valeurs factices heure par heure sur l'année 2026, 2 scénarios, 7 pays).
4. La fenêtre rouvre avec la taille, la position et l'état (agrandie, plein écran avec **F11**) qu'elle avait à la fermeture. Si elle était sur un écran qui n'est plus branché, elle s'ouvre au centre de l'écran principal.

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
- Bouton **Open** devant une simulation : ses fichiers deviennent des tables. Les fichiers ne sont jamais modifiés, ni copiés en mémoire : ils sont lus à la demande, même très gros (testé avec des fichiers de 18 Go).
- Formats : **Parquet** et **CSV** (testés). Une même simulation peut mélanger les deux. Les CSV doivent avoir :
  - une virgule comme séparateur de colonnes ;
  - un **point** comme séparateur décimal ;
  - des dates au format `2026-01-02T22:00:00` ;
  - une case vide pour une valeur absente.

  C'est le format des fichiers d'exemple. Les colonnes et leurs types sont reconnus automatiquement.
- Pour les gros fichiers, préférer le **Parquet** : un CSV est relu en entier à chaque calcul. Il faut compter environ 1,5 s par graphe pour un CSV de 2 Go, et sans doute plusieurs minutes pour un CSV de 20 Go (non mesuré).
- Quand plusieurs simulations sont ouvertes, la rubrique **All simus** propose, pour chaque type de vue, une table qui les réunit, avec une colonne `simu` en plus. C'est elle qu'il faut utiliser pour comparer des simulations sur un même graphe. L'ordre des colonnes peut varier d'un fichier à l'autre : les colonnes sont rapprochées par leur nom.

La racine choisie n'est pas mémorisée : elle est à choisir de nouveau à chaque lancement, ou elle est donnée par la session ouverte (section 3, « Enregistrer et partager une session »).

## 3. Construire un tableau de bord à la main

- **Onglets** : `+` pour en ajouter, double-clic sur un titre pour le renommer, `×` ou un clic avec la molette pour le fermer. Quand ils ne tiennent pas dans la largeur, les onglets défilent (barre sous leurs titres, ou molette au-dessus d'eux : vers le haut pour aller à gauche, vers le bas pour aller à droite) ; `+`, **+ Text**, `↶` et `↷` restent visibles.
- **Clic droit** dans un champ de saisie (message à l'assistant, texte, titre) : couper, copier, coller, tout sélectionner ; sur un texte sélectionné : copier.
- **Graphes** : un clic sur une table du panneau Sources ajoute un graphe à l'onglet affiché. Le graphe se règle avec le panneau de configuration de Perspective (bouton de configuration du graphe) : type de graphe, colonnes, regroupements (`Group By`), séries (`Split By`), filtres, tri, agrégats, colonnes calculées, style.
  - Toujours choisir un **agrégat** (somme, moyenne…) pour les valeurs d'un graphe regroupé : sans agrégat explicite, la valeur affichée n'est pas une somme.
- **Textes** : le bouton **+ Text**, à droite de la barre d'onglets, ajoute un bloc de texte à l'onglet affiché, pour un titre, un commentaire ou une explication. Le texte s'écrit dans le bloc ; double-clic (ou bouton `✎`) pour le modifier. **Ctrl+Entrée** ou un clic en dehors du bloc enregistre, **Échap** annule. Mise en forme possible :
  - `# Titre`, `## Sous-titre`, `### Petit titre` en début de ligne ;
  - `- élément` ou `1. élément` pour une liste ;
  - `**gras**`, `*italique*`, `` `code` `` ;
  - un tableau : une ligne d'en-tête `| A | B |`, puis une ligne `|---|---|`, puis une ligne `| … | … |` par rangée ;
  - une ligne vide entre deux paragraphes.

  Le reste (liens, images, HTML) s'affiche tel quel, en texte.
- **Agencement** : graphes et textes s'agencent de la même façon. Poignée `⠿` pour déplacer un bloc (glisser-déposer), bords du bloc pour changer sa hauteur et sa largeur, menu `⋯` pour des valeurs précises, la hauteur de la fenêtre (**Fit to window height**) et le placement côte à côte (deux blocs au plus par rangée).
  - En tirant le bord bas contre le bas (ou le haut) de la zone des onglets, le bloc continue de grandir (ou de rétrécir) et la page défile.
  - Un texte seul sur sa rangée prend automatiquement la hauteur de son contenu. Une fois sa hauteur changée à la main, **Fit to content** (menu `⋯`) lui rend la hauteur automatique. À côté d'un graphe, il a la hauteur du graphe.
- **Annuler et rétablir** : boutons `↶` et `↷` à droite de la barre d'onglets, ou **Ctrl+Z** et **Ctrl+Y** (ou **Ctrl+Maj+Z**). Toutes les modifications du tableau de bord s'annulent : onglets, graphes (y compris les réglages faits dans le panneau de configuration de Perspective), textes, agencement, et les modifications de l'assistant. L'infobulle des boutons indique ce qui sera annulé ou rétabli.
  - Tout ce qui est fait dans le panneau de configuration d'un graphe, de son ouverture à sa fermeture, s'annule d'un coup, quel que soit le temps passé : un réglage pas encore terminé (un filtre sans valeur, par exemple) n'est pas une étape à lui seul. Ouvrir ou fermer le panneau n'est pas une modification. Annuler pendant que le panneau est ouvert revient à l'état d'avant son ouverture, et le panneau reste ouvert.
  - Les réglages faits sans le panneau (tri en cliquant sur un en-tête, par exemple) et rapprochés dans le temps s'annulent aussi d'un coup ; toutes les modifications faites par l'assistant pour une même demande aussi.
  - Annuler affiche l'onglet concerné.
  - Dans un champ de saisie (texte en cours de modification, titre d'onglet, message à l'assistant), **Ctrl+Z** annule la saisie, pas le tableau de bord.
  - L'historique repart de zéro à l'ouverture d'une session et avec **New** ; il n'est pas enregistré dans la session. Pendant que l'assistant travaille, annuler attend la fin de sa demande (ou **Stop**).

### Tables dérivées : jointure, monotone, épisodes

Un graphe lit une seule table et la résume une seule fois. Pour aller plus loin, la rubrique **Derived tables**, en bas du panneau Sources, crée une table calculée à partir des fichiers ouverts. À la création, la monotone et les épisodes ajoutent aussitôt leur graphe à l'onglet actif ; pour une jointure, cliquer sur son nom. Un clic sur le nom d'une table ajoute un graphe, comme pour les autres tables.

- **+ Join** (jointure) : garde les lignes d'une table aux dates et scénarios où une autre table remplit une condition, et leur ajoute une colonne de cette autre table. Exemple : les échanges aux heures où la France est en défaillance.
  - **Rows of** : la table à montrer (`view_hour_link`). **Joined with** : celle qui donne la condition (`view_hour_area`), dans la même simulation. Prendre deux tables de même pas de temps.
  - **where** : la condition (`metric_id == LOLD`, `metric_location == fr_node`, `metric_value > 0`). Les valeurs possibles sont proposées dans le champ.
  - **Join columns** : choisies par l'application d'après les données (en général la date et le scénario), modifiables.
  - **Add … as** : la colonne ajoutée et son nom. **Keep** : seulement les lignes trouvées, ou toutes.
- **+ Duration curve** (monotone) : les valeurs d'une mesure triées de la plus grande à la plus petite, en fonction du pourcentage du temps. Les heures de tous les scénarios sont triées ensemble. **Sorted values** permet de faire d'abord la moyenne des scénarios, ce qui écrase les pointes.
- **+ Episodes** : combien de fois une mesure reste dans une situation pendant 1, 2, 3… pas de temps de suite. Cocher la colonne des scénarios dans **Runs** : `episodes_avg` est alors le nombre moyen par scénario.

À savoir :
- Sur une table **All simus**, il y a toujours un résultat par simulation.
- Un message signale les choix à vérifier, par exemple plusieurs lieux mélangés.
- `✎` modifie la table, et ses graphes suivent. `×` la supprime : ses graphes affichent « Unknown table ». **Ctrl+Z** annule l'un comme l'autre.
- Si la table choisie couvre une période plus courte qu'une autre table du même dossier, un message cite celle qui en couvre plus.
- Les tables dérivées sont enregistrées dans la session et recalculées à l'ouverture. Si une simulation manque, elles affichent « not available ».
- L'assistant les crée aussi, à la demande (« Trace la monotone de la consommation de la France »).

**Quantiles** : dans tout graphe regroupé, choisir l'agrégat `median`, `p1`, `p5`, `p10`, `p25`, `p75`, `p90`, `p95` ou `p99`. `p95` est la valeur que 95 % des lignes ne dépassent pas.

### Enregistrer et partager une session

Une **session** est un fichier `.rtedash` qui garde le tableau de bord : les onglets, les graphes avec tous leurs réglages, les textes, l'agencement, une description, les instructions de session pour l'assistant (voir section 4), et la liste des simulations ouvertes. Elle ne contient **aucune donnée** des fichiers de simulation, ni les réglages de l'assistant, ni la conversation.

- Menu **Session** (en haut du panneau Sources) :
  - **Save as...** (**Ctrl+Maj+S**) : la fenêtre d'enregistrement de Windows, ouverte dans la racine de données : **enregistrer la session à cet endroit, à côté des dossiers de simulation**. Le nom de la session est celui du fichier ;
  - **Save** (**Ctrl+S**) : enregistre dans le même fichier (la première fois, comme **Save as...**). Un texte ou une description en cours de modification est enregistré aussi ;
  - **Open...** : ouvre une session ;
  - **New** : tableau de bord vide (les simulations ouvertes le restent).
- Le nom de la session s'affiche à côté du menu, suivi de `•` s'il y a des modifications non enregistrées.
- **Description** : sous le nom, le lien **▸ Description** affiche ou cache la description de la session (sa première ligne reste visible quand elle est cachée). Elle se modifie directement ; un clic en dehors du champ la valide, **Échap** annule. Elle est enregistrée avec la session, et la modifier compte comme une modification non enregistrée. Avant **Open...**, **New** et la fermeture de l'application, une alerte prévient s'il y a des modifications non enregistrées.
- À l'ouverture d'une session :
  - le dossier qui contient le fichier `.rtedash` **devient la racine de données** ;
  - les simulations de la session y sont rouvertes **par leur nom** ;
  - la conversation avec l'assistant repart de zéro.

  Un message indique les simulations introuvables, et si la session contient des instructions pour l'assistant (elles peuvent venir d'un collègue : les relire dans **Instructions**) : leurs graphes affichent « Unknown table » jusqu'à ce qu'un dossier du même nom soit ouvert.
- **Partager une session** : transmettre le fichier `.rtedash` **avec les dossiers de simulation** qu'il utilise, ou indiquer à vos collègues où les trouver. Ils placent le fichier dans le dossier qui contient ces simulations (sous les mêmes noms), puis l'ouvrent avec **Open...**. Chacun travaille sur sa propre copie : deux personnes ne modifient pas le même fichier en même temps.
- Une session reçue est contrôlée à l'ouverture. Les colonnes calculées passent par les mêmes règles que celles de l'assistant (fonctions autorisées seulement) : une colonne calculée refusée est retirée du graphe, et le message le signale.
- Une session ne contient aucune valeur de mesure, mais elle contient les textes du tableau de bord et les valeurs des filtres : y penser avant de la transmettre.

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

### Instructions de l'assistant

Le lien **Instructions**, dans l'en-tête du panneau de l'assistant, ouvre les consignes que l'assistant suit à chaque demande. Il les lit, mais ne les modifie jamais. Deux onglets :

- **Profile** : des instructions générales, gardées sur ce poste pour toutes les sessions.
  - On peut avoir plusieurs profils (par exemple un par type d'étude). Un seul est actif : celui choisi dans **Active profile**, ou **None** pour aucun.
  - **New** crée un profil vide, **Duplicate** copie le profil affiché, **Delete** le supprime (cliquer deux fois), **Reset to default** remplace son texte et ses couleurs par ceux du profil d'origine.
  - **General instructions** : ce que signifient les données et comment les montrer.
  - **Colour codes** : une couleur par libellé (une filière, un pays, une série…). Choisir la couleur dans le carré, ou la taper à côté en hexadécimal (`#f8ca4d`, `#fc4`) ou en RGB (`rgb(248, 202, 77)`). **+ Add a colour** ajoute une ligne, **×** la retire.
- **This session** : des instructions propres au tableau de bord, enregistrées dans le fichier `.rtedash` et lues par toute personne qui ouvre la session. Elles priment sur celles du profil en cas de différence. Les modifier compte comme une modification non enregistrée de la session.

**Save** enregistre les deux onglets. L'assistant les utilise dès le message suivant, même au milieu d'une conversation. **Close** avec des modifications non enregistrées demande de cliquer une seconde fois.

Au premier lancement, le profil **Antares** est actif. Il contient ce que l'assistant savait jusqu'à la version 0.4.0 sur les sorties d'Antares :
- les colonnes habituelles ;
- les lieux comme `fr_node` ;
- la moyenne sur les scénarios par défaut ;
- `scenario_stat` à filtrer ;
- les libellés de filières ;
- la différence entre capacité installée et production.

Ses couleurs sont celles du rapport d'exemple de RTE (filières, échanges, pays). Avec le profil **None**, l'assistant n'a plus que ses règles générales : il ne fait par exemple plus la moyenne sur les scénarios de lui-même.

Couleurs :
- L'assistant fait correspondre chaque libellé aux valeurs des données (par exemple « Nucleaire » à la filière `nuclear`) et donne ces couleurs au graphe. Elles sont **gardées dans le graphe** : changer de profil ne change pas un graphe déjà fait, et une session ouverte sur un autre poste montre les mêmes couleurs.
- Elles colorent les **séries d'un regroupement** (`split_by`, « Split By » dans le panneau de configuration) : une courbe ou une barre par filière, par pays, par simu… Chaque valeur garde sa couleur quand on filtre ou qu'on change de période. Avec deux regroupements (par exemple pays puis filière), une série prend la couleur d'une de ses valeurs : le code « Gaz » colore le gaz de chaque pays. Une valeur sans code prend la couleur habituelle de Perspective (10 couleurs, répétées au-delà).
- Un graphe a **une seule couleur par série** : pour des filières côte à côte dans plusieurs pays, ce sont soit les filières, soit les pays qui portent les couleurs. En mode **facettes** (un petit graphe par série, réglage « facet mode : grid »), toutes les séries prennent la même couleur : les codes ne s'y voient pas.
- Une barre par catégorie d'un `group_by` ne peut pas avoir sa propre couleur : pour cela, la catégorie doit passer en `split_by` (par exemple des barres empilées par filière). L'assistant le fait de lui-même quand on demande les codes couleur.
- **Vérifier les correspondances** : le menu **⋯** du graphe liste, pour chaque valeur, le libellé du profil choisi par l'assistant et sa couleur (par exemple `nuclear → Nucleaire`). Une couleur demandée directement (« la France en rouge ») apparaît sous forme de code. Pour éviter les erreurs, écrire dans les libellés les valeurs des données, par exemple « Stockage long terme (long_term_storage) ».
- Pour ne pas suivre les codes sur un graphe : choisir d'autres couleurs dans le panneau de configuration du graphe (les codes sont alors désactivés sur ce graphe seulement), ou décocher **Use colour codes** dans le menu **⋯** du graphe, ou le demander à l'assistant. Recocher la case remet les codes ; **Ctrl+Z** annule le changement.

### Exemples de demandes

- « Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = LOAD) pour les deux simus. »
- « Ajoute à côté une heatmap de la consommation de la France : la date en X, l'heure de la journée en Y. »
- « Regroupe les graphes de l'Allemagne, de l'Espagne et de l'Italie dans un seul onglet, deux par ligne, et supprime les onglets devenus vides. »
- « Dans l'onglet de la France, ajoute au-dessus du graphe un titre et une phrase qui explique ce qu'il montre. »
- « Trace la monotone de la consommation de la France pour les deux simus. »
- « Montre le profil horaire moyen des échanges entre la France et ses voisins aux heures où la France est en défaillance, dans la Simu 1. »
- « Combien y a-t-il de scénarios dans chacune des simus ? » (l'assistant compte les valeurs distinctes d'une colonne, sans lire les mesures).

Plusieurs scénarios : avec le profil Antares, et sauf indication contraire, l'assistant montre la **moyenne sur les scénarios** et le dit dans sa réponse. Pour un seul scénario ou une courbe par scénario, il suffit de le demander (« pour le scénario 3 », « une courbe par scénario »).

D'autres exemples (calculs, tableaux de synthèse, mise en forme), avec le résultat attendu, sont dans la visite guidée.

Conseils :

- Préciser les codes exacts quand on les connaît (`metric_id = LOAD`), et les choix d'affichage (une courbe par simu sur un même graphe, ou deux graphes côte à côte).
- L'assistant annonce les correspondances qu'il a déduites (par exemple, le pays d'un code de lieu) et les titres d'onglets contiennent les codes utilisés : **vérifier ces correspondances**. Il peut se tromper, ou poser une question si la demande est ambiguë.
- Chaque action apparaît dans la discussion (✓ réussie, ✗ refusée avec la raison). Bouton **Stop** pour l'interrompre, lien **New** pour repartir d'une conversation vide (les onglets restent).
- Demande longue (par exemple refaire toute une section d'un rapport) : tous les 30 échanges avec le modèle (ou 60 actions), l'assistant s'arrête et demande s'il doit continuer, avec ce qu'il a déjà fait et les tokens consommés. **Continue** le laisse poursuivre, **Stop** l'arrête (les graphes déjà faits restent).
- Une demande prend en général de quelques secondes à une minute.
- **Taille du panneau** : tirer son bord gauche pour l'élargir ou le réduire (double-clic sur ce bord : largeur par défaut). Dans l'en-tête, `⤢` l'élargit à la moitié de la fenêtre puis lui rend sa largeur, `»` le replie en une bande étroite à droite (cliquer dessus pour le rouvrir). Le tableau de bord garde toujours au moins 350 px. Le champ de saisie grandit avec le texte, jusqu'au tiers de la hauteur de la fenêtre. La largeur et l'état replié sont gardés d'un lancement à l'autre, sur ce poste ; ils ne font pas partie des sessions.
- **Tokens** : sous chaque réponse, une ligne grise donne ce que la demande a consommé auprès du LLM : nombre d'appels au modèle, tokens envoyés (*in* : consigne, description des outils, conversation, résultats des outils) et tokens produits (*out*, raisonnement compris). En-tête de la discussion : total depuis le début de la conversation (**Σ**), remis à zéro par **New**. L'infobulle donne les nombres exacts et, si le serveur l'indique, la part relue depuis son cache (moins chère avec Claude). Les tokens envoyés croissent avec la longueur de la conversation : **New** pour repartir à zéro quand on change de sujet. Quand la conversation devient longue (plus de 40 000 tokens envoyés par appel), un rappel au-dessus du champ de saisie propose d'en commencer une nouvelle. L'application n'affiche pas de prix : il dépend du fournisseur et du modèle.
- L'assistant peut aussi réorganiser les graphes et les textes : les placer côte à côte, au-dessus ou en dessous d'un autre bloc, changer leur taille, les déplacer vers un autre onglet.
- Les réponses de l'assistant sont mises en forme (titres, listes, tableaux), avec les mêmes règles que les blocs de texte.
- Il peut écrire et modifier des textes (titres, commentaires, listes), quand on le lui demande. Il ne voit pas les valeurs des données : ses textes décrivent ce que montrent les graphes (métrique, lieux, filtres), pas les chiffres.

### Joindre un fichier (rapport, notes)

On peut joindre un fichier au message suivant, par exemple un rapport d'étude dont on veut retrouver les graphes sur ses propres données : bouton **📎** à gauche du champ de saisie, ou glisser le fichier sur le panneau de l'assistant. Fichiers acceptés : **HTML** (`.html`, `.htm`), **texte** (`.txt`) et **Markdown** (`.md`), 30 Mo au plus. Pas d'image dans cette version.

- **Rapport HTML** : l'application n'envoie pas le fichier, mais son **plan** : les titres des sections et, pour chaque graphe et chaque tableau, sa structure (titre, axes, type de graphe, noms des séries et des catégories, en-têtes de colonnes). **Aucune valeur n'est envoyée** (ni les valeurs des courbes, ni les nombres des tableaux). Les rapports R Markdown (graphes Plotly, tableaux DataTables) sont lus en détail ; d'une autre page HTML, on ne garde que les titres, les en-têtes de tableaux et les légendes de figures.
- Case **Include the paragraphs (numbers masked)** : ajoute le texte des paragraphes du rapport (définitions, conventions, commentaires), où **chaque nombre est remplacé par `#`**. Décochée par défaut.
- **Texte ou Markdown** : envoyé tel quel. N'y mettre aucune valeur confidentielle.
- Le fichier joint s'affiche au-dessus du champ de saisie, avec le nombre de graphes et de tableaux trouvés et une estimation des tokens. **View** montre exactement ce qui sera envoyé au LLM ; **✕** retire le fichier. Avec l'API Claude, un avertissement rappelle que le contenu part chez un fournisseur externe.
- Le fichier part avec le message suivant (📎 au-dessus du message dans la discussion), puis reste dans la conversation jusqu'à **New**. Il n'est pas enregistré dans les sessions.
- Exemple : « Voici notre rapport. Refais la partie « Synthèse France » de l'analyse de défaillance, sur la Simu 1, dans un nouvel onglet. » Pour un premier essai sur les données d'exemple : `RAPPORT_EXEMPLE.html` du dossier `Documentation` (visite guidée, étape 25).
- **Plan à valider** : pour un rapport, l'assistant ne construit rien tout de suite. Il lit les données, puis propose un plan pour la partie demandée (une section, un graphe), une ligne par graphe : la table utilisée (qui doit couvrir la période du graphe), la mesure (`metric_id`) ou « ne peut pas être fait » avec la raison (donnée absente, calcul impossible avec ses outils), le calcul (somme ou moyenne, et ce que représentent les valeurs), et les filtres et axes qui correspondent à chaque précision du titre (pays, saison, filière…). Il finit par une question. Répondre pour valider (« Ok, fais ce qui est faisable ») ou corriger (« pour le graphe 3, prends SPIL_ENRG », « ignore les capacités ») ; il construit seulement après la réponse. Pour une demande directe sans rapport, il agit sans demander et annonce ses choix.
- Un plan de rapport pèse plusieurs milliers de tokens (environ 7 000 pour un rapport de 59 graphes), envoyés à chaque appel au modèle jusqu'à **New**. Refaire une section prend plusieurs minutes avec Qwen (un graphe par appel).

### Aperçu des modifications de l'assistant

Les modifications de l'assistant s'appliquent tout de suite, mais restent **en aperçu** :

- un bandeau orange au-dessus des onglets résume ce qui a changé (onglets et blocs ajoutés, modifiés, supprimés) ;
- les blocs ajoutés sont entourés en orange (en pointillés pour les blocs modifiés), et un point orange suit le titre des onglets concernés ;
- les demandes suivantes **affinent l'aperçu** (« mets plutôt des barres », « ajoute un titre ») : il reste ouvert et le bandeau cumule tout ce qui a changé depuis le début ;
- **Validate** garde les modifications (elles restent annulables une par une avec **Ctrl+Z**) ;
- **Reject** revient au tableau de bord d'avant l'aperçu, **y compris les modifications faites à la main entre-temps**. En cas d'erreur, **Ctrl+Z** annule le rejet : tout revient d'un coup, et l'aperçu avec son bandeau.

La discussion note la validation, le rejet, et l'annulation d'un rejet. L'assistant est prévenu au message suivant que le tableau de bord a changé (rejet, annulation, modification à la main) et le relit. Une session enregistrée pendant un aperçu contient ce qu'on voit, aperçu compris.

### Ce qui est envoyé au LLM

Le LLM reçoit la structure des données (noms des tables et des colonnes, codes de métrique, de lieu, de scénario…), **jamais les valeurs de mesure** (`metric_value`) ni les lignes de données. Il reçoit aussi le début des textes du tableau de bord (300 premiers caractères de chaque bloc) et les instructions (profil actif, couleurs, session) : ne pas y écrire d'informations confidentielles. Un fichier joint est envoyé tel que **View** le montre : le plan d'un rapport HTML sans ses valeurs, ou le texte entier d'un fichier `.txt` ou `.md`. Le détail est dans `ARCHITECTURE.md`, section « Sécurité et confidentialité ».

## 5. Limites connues de cette version

- Une session ne garde ni les réglages de l'assistant, ni la conversation. Les sessions ne peuvent pas être ouvertes par l'assistant.
- Une colonne calculée créée à la main avec une fonction hors de la liste autorisée est retirée quand la session est rouverte (le message le signale).
- Les dates et heures sont affichées telles qu'elles sont stockées dans les fichiers, sans conversion de fuseau horaire.
- En affichage « tableau » à plat, une très grande table ne montre que ses **100 premiers millions de lignes**, assez pour voir sa structure. Le compteur en haut du graphe affiche alors « 100 000 000 », suivi entre parenthèses de la taille de la table, elle-même plafonnée à 4 294 967 295 par Perspective. Les filtres, regroupements et graphes portent toujours sur toutes les lignes. Le défilement loin dans une très grande table est lent.
- Les regroupements sur des milliards de lignes prennent de quelques secondes à environ une minute ; les autres graphes restent utilisables pendant ce temps.
- Un filtre « A ou B » sur deux colonnes différentes n'est pas possible dans la configuration des graphes (utiliser une liste de valeurs `in` sur une colonne, ou une colonne calculée).
- Les codes couleur ne colorent que les séries d'un `split_by` ; une couleur choisie à la main dans Perspective se règle par colonne, pas par courbe.
- Des fichiers CSV d'une autre structure que celle décrite à la section 2 peuvent être mal lus. Dans ce cas, `metric_value` peut ne plus être reconnue comme une mesure, et **l'assistant peut alors en lire les valeurs**. Ne pas utiliser l'assistant avec de tels fichiers.
- Un bloc de texte vide s'ouvre en modification à chaque affichage.
- Annuler ou rétablir la modification d'un graphe relance son calcul : sur un graphe regroupé de plusieurs milliards de lignes, comme à sa création, cela peut prendre de quelques secondes à une vingtaine de secondes.
- **Ctrl+Z** moins d'un tiers de seconde après un réglage dans le panneau de Perspective annule la modification précédente, et le réglage est perdu (il n'était pas encore pris en compte).
- Une table dérivée ne peut pas être calculée à partir d'une autre. Une jointure est limitée à 50 millions de clés : filtrer davantage la seconde table.
- Les quantiles sont exacts, donc lents sur une très grande table sans filtre (plus de 20 s pour 577 millions de lignes) : filtrer d'abord une mesure et un lieu.
- L'assistant signale dans ses réponses les points qui faussent souvent un graphe : une moyenne qui mélange plusieurs lieux, filières ou statistiques ; des mois ou des jours triés par ordre alphabétique ; une moyenne sur plusieurs pas de temps pour une grandeur qui s'additionne (énergie). Il les corrige en général lui-même, mais il peut se tromper : vérifier les titres et les filtres.
- Heatmap : quand l'axe vertical porte des nombres (par exemple les heures de 0 à 23), l'infobulle ne s'affiche pas sur une partie des cases (à partir de 10). Défaut de Perspective, sans effet sur le dessin du graphe. L'assistant l'évite en écrivant ces valeurs en texte (« 00 » à « 23 ») ; pour une heatmap faite à la main, faire de même avec une colonne calculée, par exemple `lpad(CAST(hour("view_date") AS VARCHAR), 2, '0')`.

## 6. Versions

- **0.5.1** (24 décembre 2026) : l'assistant se trompe moins et répond plus souvent du premier coup : quantiles, profils par heure, comparaison de mois, choix de la table (période couverte, totaux calculés sur les heures et non sur les moyennes journalières) ; il est averti quand le titre d'un graphe annonce un mois qui n'est pas filtré ; visite guidée réorganisée, avec un parcours court d'environ 30 minutes.
- **0.5.0** (24 décembre 2026) : **instructions** de l'assistant (panneau **Instructions**) : profils propres au poste, et instructions enregistrées avec la session ; **codes couleur** des séries, repris par l'assistant dans ses graphes ; **tables dérivées** (rubrique **Derived tables**, ou à la demande par l'assistant) : jointure de deux tables, monotone, épisodes par durée ; **quantiles** et médiane parmi les agrégats des graphes ; l'assistant signale une table qui couvre une période trop courte et prend celle qui convient ; échanges variables aux heures de défaillance dans les données d'exemple.
- **0.4.0** (14 décembre 2026, comprend la 0.3.0, qui n'a pas été livrée seule) : enregistrement et ouverture des sessions (menu **Session**), pour reprendre un tableau de bord ou le partager avec ses collègues ; annuler et rétablir toutes les modifications (`↶` `↷`, **Ctrl+Z**, **Ctrl+Y**) ; aperçu des modifications de l'assistant, à valider ou rejeter ; tokens consommés par chaque demande et par la conversation ; panneau de l'assistant redimensionnable et repliable ; fichier joint à un message (plan d'un rapport HTML sans ses valeurs, ou texte) ; réponses de l'assistant mises en forme (listes, tableaux) ; premières lignes d'une très grande table affichées en tableau ; données d'exemple sur une année au lieu d'une semaine ; clic droit (copier, coller) ; onglets fermés par un clic avec la molette et défilés avec la molette ; rappel de **New** quand la conversation est longue ; l'assistant sait régler l'espacement des barres ; menu `⋯` jamais rogné ; correction : un tri sur la colonne d'un regroupement ne mélange plus les points d'une courbe.
- **0.2.1** (4 décembre 2026) : hauteur automatique des textes ; l'assistant écrit l'axe vertical d'une heatmap en texte (infobulles sur toutes les cases) ; « Fit to window height » et « Fit to content » dans le menu `⋯` ; un bloc très haut se réduit en tirant son bord bas vers le haut de la zone des onglets ; correction de confidentialité (voir `ARCHITECTURE.md`).
- **0.2.0** (4 décembre 2026) : blocs de texte (bouton **+ Text**, et à la demande par l'assistant) ; l'assistant place un graphe ou un texte au-dessus ou en dessous d'un bloc donné.
- **0.1.0** (4 décembre 2026) : première version livrée.
