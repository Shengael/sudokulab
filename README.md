# Sudoku Lab

Application personnelle de sudoku pour le Mac, l’iPhone et le homelab. La V0.5 réunit le jeu, les hypothèses, le replay, les déductions logiques, les exercices et l’analyse des blocages via MCP.

## Lancer en local

Node.js 24 et npm sont nécessaires.

```sh
npm ci
npm run build
npm start
```

Ouvrir [Sudoku Lab](http://127.0.0.1:3000). La base se trouve dans `data/sudoku.sqlite`. Pour développer avec rechargement à chaud, lancer `npm run dev` et `npm run dev:web` dans deux terminaux.

## Jouer et comprendre

- Sous la grille, choisir le mode de saisie puis utiliser le pavé numérique. Sur petit écran, le pavé 8 × 8 ou 9 × 9 tient sur deux rangées. Sur Mac, **Tab** entre dans la grille ou en sort et les flèches passent d’une case à l’autre. Le chronomètre met la partie en pause et la reprend.
- **Partie** regroupe la nouvelle partie, les réglages, le replay, les exports et les liens vers **Apprendre** et **Progresser**. **Indice**, **Je suis bloqué** et **Journal** sont accessibles depuis l’écran de jeu. Déplier **Raisonnement** pour ajouter une réflexion ou un commentaire.
- Grilles uniques en 4×4, 6×6, 8×8 et 9×9. Les blocs 8×8 acceptent les deux orientations. Choisir **Facile**, **Intermédiaire** ou **Difficile** avant de créer la grille. Le 4×4 est disponible en Facile. Le solveur logique se limite aux singles en Facile, utilise aussi Pointing et Claiming en Intermédiaire, et doit recourir à un Skyscraper ou à une paire distante en Difficile. Le niveau décrit le parcours du moteur. Les grilles difficiles et intermédiaires sont des variantes reproductibles de grilles vérifiées. Un échec de génération est explicite.
- Toucher une case, puis choisir un chiffre ou une note. Sur Mac, utiliser les flèches et les chiffres. C, N et S choisissent les modes Chiffre, Note et Surlignage. Z annule et Y rétablit, comme Cmd+Z et Cmd+Maj+Z. P met en pause ou reprend. Retour arrière efface la sélection. Maj étend la sélection. Sur un clavier Mac français, `&é"'(§è!ç` saisit 1 à 9 sans Maj et `à` efface. Les touches se modifient dans **Réglages → Raccourcis clavier**. Pour associer la touche Supprimer ou Retour arrière, appuyer dessus dans le champ **Effacer**. Quand une touche est déjà attribuée, les deux commandes échangent leurs touches si possible. Le réglage est enregistré dans ce navigateur.
- Dans **Réglages**, activer **Repérage des chiffres** pour colorer les occurrences et les notes du chiffre sélectionné. Une case vide garde le dernier chiffre repéré. Désactiver le bouton efface le repère sans modifier la grille ni les notes. Le repérage automatique est désactivé au début de chaque partie.
- Cliquer sur **Ajouter une réflexion**, sélectionner une case et ajouter un candidat, un lien, une unité ou une cible. Ouvrir **Commenter la réflexion** pour ajouter un titre de technique, un niveau de confiance et un commentaire. Son historique est conservé. Pour une paire distante, le moteur vérifie les paires bivaleurs et les unités partagées. Les liens candidats déclarés doivent relier le même chiffre dans deux cases adjacentes de la chaîne.
- **Indices logiques** révèle successivement la zone, le chiffre, la technique, les éléments de preuve, les cibles et l’action. Les techniques disponibles sont les singles nus et cachés, Pointing, Claiming, Skyscraper et la paire distante. Le moteur distingue la conclusion et la justification. Une technique absente est signalée comme non évaluée.
- Les notes libres, les candidats structurels et les éliminations prouvées restent distincts. L’application manuelle d’une hypothèse peut modifier les valeurs et les notes, tandis que les indices appliqués inscrivent les éliminations prouvées. Le changement manuel d’un chiffre réinitialise ces dernières. Undo et redo restaurent l’état associé. Dans **Réglages**, les options de notes permettent de nettoyer les notes incompatibles lors des changements de grille et de remplir les notes structurelles au lancement des nouvelles parties. Ces options sont indépendantes.
- Le journal conserve les sélections et les actions, y compris les refus et les actions sans effet. Le temps court jusqu’à **Pause** ou la fin de partie, y compris si l’app passe en arrière-plan.

## Blocages, archives et exercices

**Je suis bloqué** ancre la grille, la sélection, les notes et les hypothèses dans le journal. **Journal** affiche les actions en français, les commentaires et les hypothèses, avec une miniature et le temps actif. **Voir cet état** ouvre le replay. **Reprendre ici** restaure la grille et les notes, avec un nouvel événement qui conserve tous les coups précédents. **Rejouer** propose lecture, pause, vitesse et navigation par événement, jalon ou temps actif. Les temps d’attente sont raccourcis pendant la lecture. Une copie de travail créée depuis le replay permet d’essayer une piste tout en gardant la partie active ouverte. Les couches joueur et professeur sont indépendantes.

- L’export JSON complet contient la grille et tous les événements. Le replay peut exporter le préfixe jusqu’à la séquence affichée. L’API accepte aussi `/api/sessions/<id>/export?from=<séquence>&through=<séquence>` avec un état initial complet pour les intervalles.
- L’export Markdown décrit la chronologie, les candidats, les notes et les raisonnements. Un export JSON complet de moins de 2 Mo peut être importé depuis **Progresser**, comme archive de replay. Les archives restent séparées de la partie active et des statistiques.
- **Apprendre** propose une leçon Skyscraper, des contre-exemples sans élimination et des modes guidé, autonome, reconnaissance et vitesse. Les grilles importées par MCP doivent avoir une solution unique et contenir la configuration demandée.
- **Progresser** ouvre les derniers blocages, les feedbacks, l’historique et les exercices réussis ou à revoir. La révision se fait de suite après une erreur ou une réponse assistée, puis après 1, 3, 7, 14 et 30 jours de réussites consécutives sans indice.

Les interfaces ouvertes reçoivent les nouvelles actions par SSE. Après reconnexion le navigateur relit l’état courant. Une action en attente peut être renvoyée après rechargement du même onglet avec son identifiant original. Attendre **À jour** avant de fermer l’onglet ou de passer à un autre appareil.

## Connecter Codex

Définir `MCP_TOKEN` dans `.env` côté serveur, puis redémarrer. Le jeton, d’au moins 16 caractères, reste dans l’environnement du client ou dans un gestionnaire de secrets. Dans la configuration Codex :

```toml
[mcp_servers.sudoku_lab]
url = "http://127.0.0.1:3000/mcp"
bearer_token_env_var = "SUDOKU_MCP_TOKEN"
```

En homelab, remplacer l’URL par l’origine HTTPS privée suivie de `/mcp`. Fournir le même jeton dans `SUDOKU_MCP_TOKEN` à l’environnement qui lance le client. Le mode `teacher` autorise les annotations et la création de ressources pédagogiques. Régler `MCP_MODE=observer` pour limiter les outils à la lecture. Les outils MCP ne modifient pas les chiffres ou les notes.

| Besoin | Outils |
| --- | --- |
| Retrouver la partie, la grille ou le journal | `get_active_session`, `get_board_state`, `get_events` |
| Examiner un ou plusieurs blocages | `get_last_blockage`, `get_last_blockages` |
| Étudier la logique | `get_available_deductions`, `validate_deduction` |
| Dessiner sur la grille | `set_annotations`, avec la révision lue et assez de contexte pour une explication progressive |
| Suivre la pratique | `get_session_stats`, `get_skill_stats`, `get_past_mistakes`, `get_learning_history` |
| Préparer la révision | `create_exercise`, `create_lesson`, `save_feedback` |

Exemple de demande à l’agent : « Analyse mes trois derniers blocages. Prépare deux exercices ciblés et explique ton choix dans un feedback. »

## Déployer sur le homelab

Configurer dans `.env` les variables `PUBLIC_ORIGIN` (par exemple `https://sudoku.lan`), `WEB_PASSWORD` et `MCP_TOKEN`. Choisir deux secrets distincts d’au moins 16 caractères. Le nom d’utilisateur web est `player`.

```sh
docker compose up -d --build
```

Le port hôte écoute sur la boucle locale. Configurer le proxy HTTPS privé pour transmettre les requêtes à `127.0.0.1:3000`, préserver le nom d’hôte et diffuser `/api/live` sans mise en tampon. Utiliser un certificat approuvé par le Mac et l’iPhone. Garder l’accès sur le réseau privé ou le VPN. Le volume nommé `sudoku-data` conserve SQLite entre les redémarrages.

### Sauvegarde SQLite

Utiliser la sauvegarde en ligne de SQLite. La destination doit être un nouveau fichier.

```sh
node src/server/sqlite/backup.ts data/sudoku.sqlite data/sudoku-backup.sqlite
```

Sous Compose, exécuter le script dans le conteneur puis copier le fichier hors du volume, par exemple :

```sh
docker compose exec sudoku node src/server/sqlite/backup.ts /data/sudoku.sqlite /data/sudoku-backup.sqlite
docker compose cp sudoku:/data/sudoku-backup.sqlite ./sudoku-backup.sqlite
```

Pour tester la restauration, copier cette sauvegarde vers un nouveau fichier et démarrer une instance de test avec `DATABASE_PATH` pointant vers cette copie. L’instance doit retrouver la partie et son journal. Pour restaurer le service principal, arrêter le service et sélectionner le nouveau fichier avec `DATABASE_PATH`. Conserver l’ancienne base jusqu’à validation de la restauration.

## Vérifications

```sh
npm run lint
npm run build
npm run test:unit
npm run test:integration
npm run test:coverage
npx playwright install chromium webkit
npm run test:e2e
npm run test:ui
```

Vitest vérifie les règles, les déductions, le reducer et les intégrations SQLite, REST et MCP. Le rapport `coverage/index.html` mesure les tests Vitest. Playwright démarre le site compilé sur une base en mémoire. Lancer `npx playwright test` pour exécuter les suites E2E et UI ensemble.
