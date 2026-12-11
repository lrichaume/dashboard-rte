# Dashboard RTE : choix du LLM de l'assistant

L'assistant de Dashboard RTE peut s'appuyer sur deux types de fournisseurs, choisis dans ses réglages (voir le mode d'emploi) :
- **un serveur compatible OpenAI**, par exemple un serveur interne à l'entreprise qui héberge un modèle Qwen ;
- **l'API Claude** d'Anthropic.

Ce document résume ce que nous avons observé avec chacun pendant la mise au point de cette version, et ce qu'il faut pour utiliser votre propre serveur.

## 1. Ce que nous avons testé

| | Qwen 3.6 | Claude Opus 5.5 |
|---|---|---|
| Hébergement | Serveur interne compatible OpenAI (le nôtre) | API Anthropic, sur Internet |
| Période | 30/11 au 04/12 | 03/12 au 04/12 |
| Essais | Démo et une quinzaine de demandes, dans le navigateur et dans l'application livrée | Démo et une vingtaine de demandes, dans l'application livrée, puis le plan de test complet à la main |

Les demandes testées sont celles de la visite guidée (`VISITE_GUIDEE.md`) : un onglet par pays, filtres, cumul et moyenne glissante, tableau de synthèse, heatmap date × heure, heures pleines et creuses, mise en forme, agencement des graphes, demandes impossibles ou ambiguës.

Les blocs de texte (version 0.2.0) ont été testés avec Qwen seulement : titre au-dessus d'un graphe, texte à côté ou en dessous, liste des filtres ajoutée à un texte, déplacement d'un texte vers un autre onglet. Résultat correct, en 3 à 15 s par demande. Claude n'a pas été rejoué sur ces demandes.

Les deux modèles reçoivent exactement les mêmes informations et les mêmes outils, et l'application contrôle chacune de leurs actions de la même façon.

**Votre serveur propose a priori Qwen 3.8**, une version plus récente que celle que nous avons testée. Nous nous attendons à des résultats au moins équivalents, mais nous ne l'avons pas vérifié : voir la section 4.

## 2. Résultats

| | Qwen 3.6 | Claude Opus 5.5 |
|---|---|---|
| **Résultat final** | Correct pour toutes les demandes testées | Correct pour toutes les demandes testées |
| **Erreurs au premier essai** | Fréquentes : 10 demandes sur 13 comportaient au moins une action refusée par l'application. Le modèle relit le message d'erreur et corrige son action dans tous les cas observés. | Aucune dans nos essais |
| **Durée de la démo** (7 onglets, une vingtaine d'actions) | 30 à 60 s en général. Jusqu'à 100 s quand le serveur était chargé. | 31 à 35 s |
| **Durée d'une demande suivante** | 6 à 30 s. Jusqu'à 60 s pour une demande difficile (couleur par courbe). | 3 à 10 s, jusqu'à 30 s |
| **Explication des choix** | Brève. Il cite la correspondance entre codes de lieu et pays, mais signale moins ses choix (par exemple le scénario retenu). | Détaillée : il signale ses hypothèses (scénarios, codes de lieu incertains) et propose des alternatives. |
| **Erreurs d'interprétation** | Une fois sur cinq démos, avant une amélioration des consignes : correspondance des pays décalée d'un cran. Depuis, le code de lieu figure dans le titre de chaque onglet, ce qui rend une telle erreur visible. Une fois, des onglets nommés sans leur code. | Aucune observée |
| **Demande impossible** (un pays absent des données) | Le signale et liste les lieux disponibles | Le signale, sans créer de graphe vide |
| **Coût** | Aucun coût par demande (serveur interne) | Facturé à l'usage : de quelques centimes à 0,20 $ par demande ; environ 1 à 2 $ pour l'ensemble de la visite guidée |

Les durées dépendent beaucoup de la charge du serveur et de la longueur de la conversation : tout l'historique est renvoyé au modèle à chaque demande. Le lien **New** de l'assistant démarre une conversation vide, sans toucher aux onglets.

### Améliorations apportées grâce aux essais avec Qwen

Les essais avec Qwen ont fait apparaître des cas que l'application traite maintenant elle-même, quel que soit le modèle :
- messages d'erreur qui indiquent comment corriger l'action refusée ;
- avertissement quand un graphe additionne des cas différents (par exemple deux scénarios) ;
- limite de longueur des réponses, avec une relance automatique si le modèle s'interrompt ;
- relance si le modèle termine sans résumé.

## 3. Confidentialité

Dans les deux cas, le modèle reçoit la structure des données, jamais les valeurs de mesure (détail dans `ARCHITECTURE.md`, section « Sécurité et confidentialité »).

La différence tient à l'endroit où ces informations vont : avec un **serveur interne**, elles restent sur le réseau de l'entreprise. Avec l'**API Claude**, elles sont envoyées à Anthropic, sur Internet.

## 4. Utiliser votre serveur interne (Qwen 3.8)

### Ce que le serveur doit proposer

- Une API **compatible OpenAI** : `POST /v1/chat/completions`, avec les **appels d'outils** (`tools`). C'est indispensable : l'assistant n'agit que par des outils.
- Une **clé d'API** fournie par l'administrateur du serveur.
- De préférence `GET /v1/models` : le bouton **Save and test** l'utilise pour vérifier le nom du modèle. Sans lui, le test indique seulement que le serveur répond.
- Une **fenêtre de contexte** confortable (plusieurs dizaines de milliers de tokens) : la conversation entière et la description des outils sont renvoyées à chaque demande. Nous n'avons pas mesuré le minimum nécessaire. Si le serveur refuse une demande parce que la conversation est trop longue, le lien **New** repart d'une conversation vide.

### Côté poste de travail

- Le **proxy** et les **certificats** de Windows sont utilisés automatiquement. Un serveur interne dont le certificat est émis par l'autorité de certification de l'entreprise fonctionne si cette autorité est installée sur le poste, ce qui est en général le cas sur un poste géré.
- Dans les réglages de l'assistant : type **OpenAI-compatible server**, l'adresse du serveur (elle se termine en général par `/v1`), le nom exact du modèle tel que le serveur le déclare, et la clé.

### Vérifier rapidement le modèle

Nous conseillons de jouer la **partie B de la visite guidée** (environ 30 minutes) avec votre serveur avant un usage régulier, et de nous faire part de vos remarques. Points à regarder en priorité :
- la demande de démonstration (étape 10) : les titres d'onglets (pays et code) doivent correspondre aux filtres des graphes ;
- les étapes 13 et 15 (cumul, moyenne glissante, colonnes calculées), les plus exigeantes pour le modèle ;
- la reproduction d'une section de rapport (partie D, étape 24), la plus variable avec Qwen ;
- la durée des demandes, qui dépend de la puissance et de la charge de votre serveur.

## 5. En résumé

- **Un serveur interne avec Qwen** est adapté à l'usage courant : aucun coût par demande, les informations restent dans l'entreprise, et les résultats observés avec Qwen 3.6 sont corrects, au prix de quelques corrections automatiques et de durées plus variables.
- **L'API Claude** est plus rapide, se trompe moins souvent et explique mieux ses choix, mais elle est payante à l'usage et passe par Internet.
- Dans les deux cas, vérifiez les correspondances annoncées par l'assistant (titres d'onglets, réponse), et reformulez une demande ambiguë. Par exemple, écrivez « la date » ou « le jour de la semaine » plutôt que « le jour ».
