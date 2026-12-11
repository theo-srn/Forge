# Forge

Application de suivi de séances de musculation, pensée pour le téléphone (PWA installable, utilisable sans réseau).

- **Séance en direct** : chrono de séance, ajout d'un exercice par son nom, séries poids × répétitions, chrono de récup avec bip et vibration. Une série en trop se retire d'un geste (« Retirer la dernière », ou un appui sur son numéro), avec un bouton « Annuler ».
- **Quatre types de séries** : charge × reps (sans charge : poids du corps), assisté (la charge est une aide, comptée en négatif : moins il y en a, mieux c'est), durée (un chrono par série, pour le gainage) et cardio (durée en minutes et distance en km, en mètres ou en étages, avec un chrono qui signale la durée visée : vélo, tapis, rameur, escalier…).
- **Pré-remplissage** : un exercice ajouté reprend ce qui a été fait la dernière fois.
- **Ressenti** : après chaque série, la barre de récup propose Facile / Moyen / Difficile (facultatif, modifiable en touchant le numéro de la série).
- **Objectif du jour** : pour chaque exercice, une rep de plus ou la charge au-dessus, d'après tes dernières séances et leur ressenti (facile : on monte la charge ; difficile : on reste à la même) ; en cardio, la distance et le temps de la dernière fois à battre.
- **Temps de récup** : un temps par défaut dans les réglages ; chaque exercice suit ce temps (« Par défaut ») ou le sien (« Personnalisé »).
- **Notes** : un texte libre par exercice (réglages de la machine, prise…), affiché pendant la séance.
- **Bilan de séance** : à la fin, chaque exercice est comparé à la fois précédente.
- **Bibliothèque d'exercices** : une liste de base fixe, rangée par groupe musculaire, cardio compris (ces exercices ne peuvent être ni renommés ni supprimés), complétée par ceux que tu crées. Pour chaque exercice : historique, records, graphique de progression et tendance.
- **Suivi** : calendrier des groupes musculaires avec le repos restant (repère de 48 h), et séances par semaine.
- **Séances types** : modèles pour démarrer une séance déjà remplie.
- **Poids du corps** : pesées et courbe d'évolution.
- **Journal quotidien** : pour chaque jour, le repas du midi et celui du soir (propre, moyen, cheat), le palier de pas atteint (5K, 10K, 15K, 20K+) et les activités en plus (pompes par séries, corde à sauter, course à pied). La date du jour est présélectionnée, et on remonte dans les jours pour compléter un oubli. Un calendrier du mois montre pour chaque jour les repas (midi, soir) et les pas en vert, orange ou rouge. Repas et pas se comptent séparément : jours de repas propres d'affilée d'un côté, jours à 10K pas d'affilée de l'autre.
- **Sauvegarde** : export et import d'un fichier JSON, avec un rappel en fin de séance dès qu'une séance n'est dans aucune sauvegarde, ou que la dernière sauvegarde a plus de 7 jours.

## Données

Tout est enregistré sur le téléphone (IndexedDB). Il n'y a ni compte ni serveur : chaque téléphone a ses propres données, et rien n'est synchronisé entre deux appareils.

Conséquences à connaître :

- Désinstaller l'application ou effacer les données du navigateur supprime tout. Pense à exporter une sauvegarde de temps en temps (Réglages → Exporter). Sur téléphone, l'export ouvre le menu de partage : on peut y choisir Google Drive, ou « Enregistrer dans Fichiers » sur iPhone. L'import relit le fichier depuis le même endroit.
- Sur iPhone, installe l'application sur l'écran d'accueil : Safari peut effacer les données d'un site resté longtemps sans visite, pas celles d'une application installée.
- Pour changer de téléphone : exporter sur l'ancien, importer sur le nouveau.

### Si le stockage du téléphone lâche

L'application ne peut pas empêcher le navigateur d'effacer ses données, mais elle ne le cache pas et limite la casse :

- **Copie de secours.** À chaque saisie, l'application garde une copie complète (séance en cours comprise) dans un second emplacement du téléphone. Si elle retrouve ses données vides au démarrage alors que cette copie existe, elle affiche « Données retrouvées » et propose de tout restaurer. Cette copie reste sur le téléphone : elle disparaît elle aussi si on efface toutes les données du site ou si on désinstalle l'application. Seul un fichier exporté protège de ce cas-là.
- **Données illisibles.** Si la lecture échoue au démarrage, un écran le dit au lieu d'afficher une application vide. On peut réessayer, ou exporter la copie de secours dans un fichier.
- **Enregistrement en panne.** Si une saisie ne s'enregistre pas, un bandeau rouge reste affiché jusqu'à ce que tout soit réécrit. L'application réessaie d'elle-même à la saisie suivante.
- **Stockage protégé.** Les Réglages indiquent si le navigateur a accepté de ne pas effacer les données de lui-même.

### Contenu de la sauvegarde

Le fichier exporté est du JSON lisible tel quel, pour suivre des tendances ailleurs (tableur, script, assistant). Les heures sont des horodatages en millisecondes, les dates des journées sont au format `AAAA-MM-JJ` (heure locale).

| Clé | Contenu |
|---|---|
| `exercises` | Les exercices : `id`, `name`, et s'ils ont été réglés à la main `kind` (`reps`, `assisted`, `timed`, `cardio`), `unit` (`km`, `m`, `floors`), `muscles`, `restSeconds`, `note`. |
| `workouts` | Les séances terminées : `startedAt`, `endedAt`, `name`, et `exercises[]` → `exerciseId` (renvoie à `exercises.id`) et `sets[]`. |
| `workouts[].exercises[].sets[]` | Une série : `weight` en kg (négatif : aide ; `null` : poids du corps), `reps` (répétitions, ou durée en secondes pour un exercice chronométré ou cardio), `distance` (cardio, dans l'unité de l'exercice), `feel` (`easy`, `medium`, `hard`, s'il a été noté), `doneAt`. |
| `bodyweights` | Les pesées : `date`, `weight` en kg. |
| `days` | Le journal, une entrée par jour noté : `date`, `lunch` et `dinner` (`clean`, `medium`, `cheat`), `steps` (palier atteint en milliers : `5`, `10`, `15` ou `20` pour 20K et plus), `pushups` (répétitions de chaque série), `rope` (secondes de chaque passage), `runs[]` (`seconds`, et `km` s'il a été noté). |
| `templates`, `settings` | Les séances types et les réglages. |

Dans `days`, une clé absente veut dire « non noté ». Un jour sans `steps` compte dans l'application pour moins de 5 000 pas à partir du premier jour noté ; un jour absent du journal n'a rien de noté.

## Installer sur le téléphone

Ouvre l'adresse de l'application (voir « Mise en ligne »), puis :

- **Pixel (Chrome)** : menu ⋮ → « Ajouter à l'écran d'accueil » → « Installer ».
- **iPhone (Safari)** : bouton Partager → « Sur l'écran d'accueil ».

## Développement

Il faut Node.js 22 ou 24 (versions LTS ; 22.12 au minimum).

```bash
npm install
npm run dev      # serveur de développement, accessible aussi depuis le téléphone sur le même Wi-Fi
npm test         # tests de la logique (records, pré-remplissage, sauvegarde…)
npm run build    # vérification des types puis build de production dans dist/
npm run preview  # sert le build de production
npm run icons    # régénère les icônes de public/ à partir de scripts/generate-icons.mjs
```

Le service worker n'est actif que sur le build de production (`npm run build` puis `npm run preview`), pas avec `npm run dev`.

## Mise en ligne (GitHub Pages)

Le workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) lance les tests, construit l'application et la publie à chaque push sur `main`.

1. Pousser le dépôt sur GitHub.
2. Dans le dépôt : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
3. Pousser sur `main` (ou lancer le workflow à la main depuis l'onglet Actions).

L'application est alors servie à `https://<compte>.github.io/<dépôt>/`. Aucun réglage de chemin n'est nécessaire : le build utilise des chemins relatifs.

GitHub Pages n'est disponible pour un dépôt privé qu'avec une offre payante ; dans tous les cas le site publié est public, mais il ne contient que le code, jamais tes données.

Après une mise à jour, l'application affiche un bandeau « Nouvelle version disponible » au lancement suivant.

## Organisation du code

| Dossier | Contenu |
|---|---|
| `src/lib/` | Logique sans interface : types, stockage IndexedDB, store, liste de base des exercices, records, séance, journal, sauvegarde, routeur, alerte sonore |
| `src/components/` | Composants partagés : éditeur de séance, choix d'exercice, barre de récup, graphique, éléments d'interface |
| `src/screens/` | Un fichier par écran : séance, historique, exercices, poids, journal, réglages, séance type |
| `src/styles.css` | Toute la feuille de style (thèmes sombre et clair) |
| `scripts/` | Génération des icônes |

Stack : React, Vite, TypeScript, vite-plugin-pwa. Pas de bibliothèque d'interface ni de routeur externe.
