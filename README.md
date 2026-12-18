# Sudoku Lab

PWA autonome pour jouer et apprendre le Sudoku. Le build web fonctionne sur un hébergement statique. Les parties et les résultats des exercices restent dans le navigateur, dans IndexedDB.

## Lancer

```sh
npm ci
npm run dev
```

Pour essayer l’installation et la réouverture hors ligne, utiliser le build de production sur HTTPS ou sur `localhost`.

```sh
npm run build
npm start
```

Sur iPhone, ouvrir l’app une première fois dans Safari, puis l’ajouter à l’écran d’accueil. Le service worker met en cache les cours, les fichiers de l’interface et le générateur. L’historique est propre à chaque appareil et peut être effacé avec les données du navigateur.

## Jouer

- Formats **4 × 4**, **6 × 6**, **9 × 9** et **16 × 16**. Chaque taille propose **Débutant**, **Intermédiaire**, **Difficile** et **Expert**. La difficulté est relative à la taille et tient compte du parcours logique. En 4 × 4, les niveaux se différencient surtout par les placements disponibles à chaque étape.
- En 16 × 16, les valeurs vont de **1–9 à A–G**. Le pavé alterne entre **1–8** et **9–G**. **Agrandir** permet de déplacer la grille à l’intérieur de l’écran. Au clavier, les lettres majuscules **A à G** saisissent les valeurs 10 à 16.
- Le chrono mesure le temps de jeu actif. Il s’arrête lorsque la page passe en arrière-plan ou quand tu mets la partie en pause. Le bouton du chrono reprend le jeu.
- **Ajouter un commentaire** enregistre un texte, l’état de la grille, la sélection et le temps de jeu via le journal. Le journal permet de revoir ou de reprendre un état précédent. Les notes du joueur, les candidats structurels et les éliminations prouvées restent distincts.
- **Apprendre** regroupe les cours et exercices hors ligne. Les cours sur les candidats verrouillés, les paires nues et cachées, X-Wing et XY-Wing proposent un exemple guidé, un coup à jouer et une grille d’entraînement. Dans **Exercices**, l’entraînement mixte propose cinq situations sans annoncer la technique. Les indices donnent successivement une zone à examiner, le motif et les éliminations. **Historique** permet de reprendre une ancienne grille et affiche le bilan des essais.

Si tu bloques, clique sur **Je suis bloqué** pour garder la position dans le journal. **S’entraîner depuis ce blocage** ouvre une copie où tu peux proposer un coup ou demander des indices. Après le coup, tu peux essayer une autre grille où la même technique est utile. Ce parcours fonctionne hors ligne.

## Importer une grille depuis une image

**Importer une grille** accepte le collage d’une capture d’écran et les fichiers image. Sur téléphone, **Prendre une photo** propose la caméra si le navigateur la rend disponible. Le prototype lit les chiffres imprimés des grilles classiques 9 × 9. Si le contour proposé ne suit pas la grille, utilise **Replacer les coins** et touche les quatre coins dans l’ordre indiqué.

Après **Lire les chiffres**, compare la grille modifiable avec l’image. Les cases jaunes sont à vérifier en priorité. **Jouer cette grille** crée la partie lorsque le solveur confirme une solution unique. Le traitement se fait dans le navigateur, y compris hors ligne après la mise en cache de la PWA.

## Copier, exporter ou partager

Dans **Partie**, sur l’écran de résultat ou depuis une entrée de l’**Historique** :

- **Copier la partie** prépare un texte compact avec les grilles, les notes et les coups et commentaires horodatés. Les sélections apparaissent comme contexte des commentaires. Si la copie automatique est refusée, le texte est affiché pour être sélectionné.
- **Exporter le journal** télécharge un JSON complet avec les sélections et les actions appliquées, refusées ou sans effet. Les schémas et le reducer permettent de vérifier et reconstruire ce fichier.
- **Partager la grille** propose de copier un lien ou d’ouvrir le menu de partage du système. Le lien transporte les chiffres de départ dans `#g=`, via un format Base64 URL-safe versionné. Son destinataire crée sa propre partie après la validation de la grille. L’adresse de la PWA doit lui être accessible.

## GitHub Pages

Dans **Settings → Pages**, sélectionner **GitHub Actions** comme source. Le workflow **Publier la PWA** compile et publie `dist/` à chaque mise à jour de `main`, après la fusion d’une pull request ou lors d’un push direct. Il peut aussi être lancé manuellement depuis l’onglet **Actions**. Les chemins relatifs permettent de servir la même compilation à la racine d’un domaine ou sous le chemin du dépôt. Le navigateur stocke les parties indépendamment de l’hébergement statique.

## Génération et vérifications

Le générateur produit une grille pleine par backtracking borné, avec construction déterministe de repli, puis retire des valeurs en vérifiant l’unicité. En 16 × 16, le comptage utilise Exact Cover et Dancing Links. Le score tient compte des déductions et du nombre de placements disponibles à chaque étape. Un catalogue de grilles prévalidées couvre tous les formats et niveaux. Le générateur mélange les références en préservant les règles et revérifie leur niveau.

```sh
npm run lint
npm run build
npm test
npx playwright install chromium webkit
npm run test:e2e
npm run test:ui
```

Playwright utilise le build statique sous `/sudoku-lab/`. Les sources REST, SQLite et MCP historiques restent dans le dépôt avec leurs tests d’intégration. Le build de la PWA utilise uniquement le moteur et le stockage du navigateur.
