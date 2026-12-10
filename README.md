# Forge

Application de suivi de séances de musculation, pensée pour le téléphone (PWA installable, utilisable sans réseau).

- **Séance en direct** : chrono de séance, ajout d'un exercice par son nom, séries poids × répétitions, chrono de récup avec bip et vibration.
- **Quatre types de séries** : charge × reps (sans charge : poids du corps), assisté (la charge est une aide, comptée en négatif : moins il y en a, mieux c'est), durée (un chrono par série, pour le gainage) et cardio (durée en minutes et distance en km, en mètres ou en étages, avec un chrono qui signale la durée visée : vélo, tapis, rameur, escalier…).
- **Pré-remplissage** : un exercice ajouté reprend ce qui a été fait la dernière fois.
- **Objectif du jour** : pour chaque exercice, une rep de plus ou la charge au-dessus, d'après tes dernières séances ; en cardio, la distance et le temps de la dernière fois à battre.
- **Notes** : un texte libre par exercice (réglages de la machine, prise…), affiché pendant la séance.
- **Bilan de séance** : à la fin, chaque exercice est comparé à la fois précédente.
- **Bibliothèque d'exercices** : historique, records, graphique de progression et tendance pour chaque exercice.
- **Suivi** : calendrier des groupes musculaires avec le repos restant (repère de 48 h), et séances par semaine.
- **Séances types** : modèles pour démarrer une séance déjà remplie.
- **Poids du corps** : pesées et courbe d'évolution.
- **Sauvegarde** : export et import d'un fichier JSON, avec un rappel quand des séances ne sont dans aucune sauvegarde.

## Données

Tout est enregistré sur le téléphone (IndexedDB). Il n'y a ni compte ni serveur : chaque téléphone a ses propres données, et rien n'est synchronisé entre deux appareils.

Conséquences à connaître :

- Désinstaller l'application ou effacer les données du navigateur supprime tout. Pense à exporter une sauvegarde de temps en temps (Réglages → Exporter). Sur téléphone, l'export ouvre le menu de partage : on peut y choisir Google Drive, ou « Enregistrer dans Fichiers » sur iPhone. L'import relit le fichier depuis le même endroit.
- Sur iPhone, installe l'application sur l'écran d'accueil : Safari peut effacer les données d'un site resté longtemps sans visite, pas celles d'une application installée.
- Pour changer de téléphone : exporter sur l'ancien, importer sur le nouveau.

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
| `src/lib/` | Logique sans interface : types, stockage IndexedDB, store, records, séance, sauvegarde, routeur, alerte sonore |
| `src/components/` | Composants partagés : éditeur de séance, choix d'exercice, barre de récup, graphique, éléments d'interface |
| `src/screens/` | Un fichier par écran : séance, historique, exercices, poids, réglages, séance type |
| `src/styles.css` | Toute la feuille de style (thèmes sombre et clair) |
| `scripts/` | Génération des icônes |

Stack : React, Vite, TypeScript, vite-plugin-pwa. Pas de bibliothèque d'interface ni de routeur externe.
