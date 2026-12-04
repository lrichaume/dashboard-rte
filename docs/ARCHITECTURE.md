# Dashboard RTE : architecture de l'application

Version du 4 décembre 2026.

## En bref

Dashboard RTE est une application Windows qui construit des tableaux de bord sur vos fichiers de simulation, à la main ou en langage naturel avec un assistant. Tout tourne sur votre poste : les fichiers ne quittent jamais la machine, et seul l'assistant contacte un service extérieur, celui que vous choisissez.

L'application a trois couches :

- **l'interface**, qui affiche les sources, les onglets, les graphes et la discussion avec l'assistant ;
- **un moteur local**, qui lit les fichiers, calcule les graphes et pilote l'assistant ;
- **vos fichiers** Parquet ou CSV, lus sur place, sans copie ni import.

Cette version est un démonstrateur (POC) : elle montre que l'approche fonctionne de bout en bout sur des données factices, sans viser encore la robustesse d'un produit.

## Vue d'ensemble

Le schéma est dans le fichier `ARCHITECTURE.png`, à côté de ce document.

![Schéma d'architecture](ARCHITECTURE.png)

Toutes les flèches restent à l'intérieur du poste, sauf une : celle qui va de l'assistant au service du modèle de langage, qui ne reçoit que la structure des données.

Parcours d'une demande à l'assistant :

1. Vous écrivez votre demande dans la discussion.
2. Le moteur local la transmet au modèle de langage, avec la liste des outils disponibles.
3. Le modèle répond par des appels d'outils : lire un schéma, créer un onglet, ajouter un graphe. Le moteur contrôle et exécute chacun d'eux, puis renvoie le résultat au modèle, et ainsi de suite jusqu'à la réponse finale.
4. Chaque graphe créé est calculé par DuckDB sur vos fichiers, puis affiché dans l'interface.

## Les données

Les fichiers sont lus sur place par DuckDB, un moteur SQL embarqué dans l'application, et jamais chargés en entier en mémoire. C'est ce qui permet d'ouvrir des fichiers de plusieurs dizaines de gigaoctets sur un portable.

- **Un dossier de simulation** (par exemple « Simu 1 ») devient un ensemble de tables, une par fichier. Ouvrir un dossier ne lit que la description des fichiers : c'est instantané.
- **Les tables combinées** (« All simus ») réunissent le même fichier de toutes les simulations ouvertes, avec une colonne `simu` pour les distinguer. Elles servent à comparer les simulations sur un même graphe.
- **Les colonnes sont reconnues par leur nom**, pas par leur position : leur ordre peut varier d'un fichier à l'autre.
- **Les calculs sont faits à la demande**, au moment où un graphe s'affiche, et seulement sur les lignes utiles. Chaque graphe a sa propre connexion au moteur : un calcul long ne bloque pas les autres graphes.

| Mesure (portable de test, 32 Go de RAM) | Résultat |
| --- | --- |
| Données testées | 2 simulations, 13,5 milliards de lignes, 36 Go de Parquet |
| Ouverture d'un dossier | 0,5 s |
| Une série (un lieu, une métrique) dans le temps | 0,6 à 1,9 s |
| Regroupement sur les 13,5 milliards de lignes | 25 à 40 s |
| Mémoire de l'application | 1 à 2 Go, quelle que soit la taille des fichiers |

Le réglage à 40 s simulait un poste de 16 Go (moteur limité à 8 cœurs et 4 Go de mémoire).

## Les tableaux de bord

Un tableau de bord est une suite d'onglets, et chaque onglet une pile de graphes que l'on place, redimensionne et déplace à la souris. Les graphes sont ceux de Perspective, une bibliothèque libre de visualisation : tableaux, courbes, barres, heatmaps, nuages de points, treemaps…

- **Chaque graphe se règle directement** dans son panneau de configuration : colonnes, regroupements, filtres, agrégats, tris, colonnes calculées et mise en forme.
- **Tout le tableau de bord tient dans un seul objet** : la liste des onglets, l'agencement des graphes et la configuration de chacun. Il est gardé par le moteur local.
- **Une même liste d'actions** (créer un onglet, ajouter, modifier, déplacer ou supprimer un graphe…) sert à l'interface comme à l'assistant. L'assistant ne peut donc rien faire que vous ne puissiez faire à la main, et ses modifications restent modifiables à la main.
- Le tableau de bord n'est pas encore enregistré d'un lancement à l'autre (voir les limites).

## L'assistant

L'assistant traduit une demande en français (« un onglet par pays avec la consommation des deux simus ») en une suite d'actions sur le tableau de bord. Il n'agit que par une douzaine d'outils, et chaque action est contrôlée avant d'être appliquée.

1. **Il explore** : liste des dossiers, ouverture d'un dossier, schéma d'une table, valeurs possibles d'une colonne de dimension (lieux, métriques, scénarios).
2. **Il agit** : création et renommage d'onglets, ajout, modification, déplacement et redimensionnement de graphes.
3. **Le moteur contrôle chaque graphe** avant de l'afficher : colonnes existantes, agrégats et filtres adaptés au type de chaque colonne, essai à blanc du calcul. Un graphe refusé n'est pas appliqué, et l'erreur est renvoyée à l'assistant, qui corrige sa demande.
4. **Il signale ses choix** : par exemple la correspondance retenue entre les codes de lieu et les pays, ou le scénario choisi quand plusieurs se mélangeraient. Si la demande est vraiment ambiguë, il pose une question au lieu d'agir.

Chaque action apparaît dans la discussion (réussie ou refusée), et les graphes se construisent sous vos yeux. Le bouton Stop interrompt l'assistant à tout moment.

**Fournisseur du modèle de langage** : c'est vous qui le choisissez et le configurez dans l'application (adresse, modèle, clé d'API). Deux types sont pris en charge : l'API Claude d'Anthropic, et tout serveur compatible avec l'API d'OpenAI (par exemple un modèle hébergé en interne : c'est a priori le cas de votre serveur interne, qui propose Qwen 3.8). Nous avons testé ce type de serveur avec Qwen 3.6 : la démo complète fonctionne. Qwen se trompe plus souvent que Claude au premier essai, mais il se corrige toujours après le refus du contrôle. Qwen 3.8 reste à essayer sur votre serveur, qui doit accepter les appels d'outils (paramètre `tools` de l'API). L'application livrée ne contient aucune adresse ni clé. Sur nos essais, la démo complète (7 onglets, une vingtaine d'actions) prend de 30 à 60 s, et les demandes suivantes de 5 à 30 s.

## Sécurité et confidentialité

Les valeurs des simulations ne quittent jamais le poste : le modèle de langage ne voit que la structure des données, jamais les valeurs mesurées.

| Envoyé au fournisseur du modèle | Jamais envoyé |
| --- | --- |
| Noms des dossiers, des tables et des colonnes | Valeurs de `metric_value` et autres mesures |
| Types des colonnes | Lignes de données |
| Valeurs distinctes des colonnes de dimension (lieux, métriques, scénarios) | Chemin des dossiers sur le disque |
| Votre message et la configuration des graphes | Clé d'API (elle ne sert qu'à authentifier la requête) |

- **Aucun serveur ouvert sur le réseau** : l'interface et le moteur communiquent uniquement à l'intérieur du poste (adresse locale 127.0.0.1), et les demandes venant d'une autre origine sont refusées.
- **Accès aux fichiers limité** au dossier de données choisi par l'utilisateur dans une fenêtre de sélection Windows. Ni l'interface ni l'assistant ne peuvent indiquer un autre chemin, et le moteur refuse toute lecture en dehors de ce dossier.
- **Pas de requête libre** : l'assistant ne fournit que des paramètres (colonnes, filtres, agrégats), à partir desquels le moteur écrit lui-même ses requêtes. Seule exception, les colonnes calculées (par exemple l'heure d'une date) : elles sont analysées et refusées si elles contiennent autre chose que des opérations simples sur les colonnes de la table.
- **Clé d'API** : saisie dans l'application, gardée en mémoire par le moteur, jamais réaffichée, et effacée si l'adresse du fournisseur change. Elle est à ressaisir à chaque lancement.
- **Contenu des fichiers** : les noms et valeurs lus dans les fichiers sont traités comme des données, jamais comme des instructions pour l'assistant.

## Limites de cette version

Cette version est faite pour évaluer l'approche sur des données factices, pas pour un usage en production.

- **Pas d'enregistrement** : le tableau de bord, le dossier de données choisi et les réglages du fournisseur sont perdus à la fermeture.
- **Exécutable non signé** : Windows SmartScreen affiche une alerte au premier lancement, et la politique informatique du poste peut le bloquer.
- **Très gros fichiers en tableau à plat** : au-delà d'environ 4 milliards de lignes, la grille ne s'affiche pas sans filtre ; les graphes et regroupements, eux, portent sur toutes les lignes. Le défilement loin dans un très gros fichier est lent : filtrer d'abord.
- **Fichiers CSV** : prévus, mais seuls les fichiers Parquet ont été testés.
- **Assistant** : il peut se tromper dans l'interprétation d'un nom (un code de lieu, par exemple). Il annonce ses choix et indique les codes utilisés dans les titres pour que vous puissiez vérifier. Sa qualité et sa vitesse dépendent du modèle choisi.
- **Couleurs** : Perspective règle une couleur par colonne, pas par courbe d'une série scindée (par exemple une couleur par simulation).
