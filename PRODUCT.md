# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Utilisateur

Sudoku Lab est un jeu de Sudoku et un atelier d’apprentissage installé comme PWA. Le joueur résout ses grilles au toucher sur iPhone ou au clavier et à la souris sur Mac. Chaque appareil conserve ses parties. Un lien permet d’envoyer la grille de départ à un autre joueur.

## Objectif

Aider le joueur à résoudre des sudokus, à comprendre ses déductions et à progresser à son rythme. Pendant la partie, la grille est prioritaire et la saisie des chiffres et des notes reste rapide. Le joueur peut ajouter un commentaire ou demander un indice en cours de jeu. Il peut ensuite revoir les coups ou en copier le contexte horodaté pour le partager.

## Positionnement

Le journal enregistre placements, notes, sélections, commentaires et actions refusées ou sans effet. Un export JSON permet de vérifier et reconstruire la partie. Le résumé copié contient la grille et les coups utiles pour demander un conseil à un agent externe.

## Parcours principaux

- **Jouer.** Choisir une grille et sa difficulté, placer des chiffres, prendre des notes, mettre en pause et reprendre. Le repérage des chiffres, le retrait des notes incompatibles et le remplissage initial des notes sont des aides indépendantes et facultatives.
- **Comprendre en cours de partie.** Noter une observation avec son contexte ou demander un indice progressif. Les aides laissent au joueur le temps de chercher avant de révéler le coup.
- **Revoir et expérimenter.** Consulter les actions et les messages du joueur avec leur temps actif, revoir la grille à une étape précise et lire le replay à vitesse variable. Reprendre à une étape ajoute un événement à l’historique.
- **Apprendre.** Lire les cours et pratiquer une technique sur des exercices ciblés, y compris des configurations qui ne permettent aucune élimination.

## Contraintes

- Le jeu, les indices et les cours fonctionnent hors ligne après la première ouverture sur un hébergement statique HTTPS.
- Le moteur déterministe vérifie les déductions. Les notes du joueur, les candidats autorisés par les règles et les éliminations prouvées restent distincts. Une conclusion correcte peut reposer sur une justification invalide. Une technique que le moteur ne couvre pas est signalée comme non évaluée.
- Le partage d’une grille donne à chacun sa propre partie. Le temps de jeu déduit les pauses et la mise en arrière-plan.
- Les grilles, le journal et les parties sauvegardées restent exploitables au fil des évolutions. Le temps affiché correspond au temps actif, hors pauses.

## Principes produit

1. **Donner la priorité à la résolution.** Garder la grille lisible et les actions fréquentes accessibles. Afficher les champs de commentaire ou de réflexion au moment de leur utilisation.
2. **Laisser le joueur choisir son niveau d’aide.** Rendre le repérage et l’automatisation facultatifs. Dévoiler les indices progressivement.
3. **Rendre le raisonnement consultable.** Préserver les commentaires et les retours à un état pour permettre une analyse fidèle de la partie.
4. **Justifier les déductions.** Ancrer les explications dans des éléments vérifiables de la grille. Attribuer au joueur les raisonnements qu’il a formulés et identifier séparément ceux reconstruits après coup.

## Accessibilité et ergonomie

- L’écran de jeu doit être utilisable au doigt sur iPhone et au clavier ou à la souris sur Mac. Les raccourcis personnalisables doivent notamment permettre les modes de saisie, l’effacement, l’annulation, le rétablissement et la pause sur un clavier Mac français.
- Préserver la lisibilité des chiffres et des notes sur petits écrans, la visibilité du focus et une distinction claire entre les états de la grille.

## Références

- [Cahier des charges](SUDOKU_LAB.md)
- [Fonctionnalités et utilisation de la version actuelle](README.md)
