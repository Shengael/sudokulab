# Sudoku Lab

- Lire `SUDOKU_LAB.md` pour la vision et la roadmap. Suivre la version demandée.
- Garder le moteur `src/sudoku` et le reducer `src/session` indépendants des transports et de l’interface.
- Journaliser les actions du jeu dans l’ordre, y compris les sélections et les actions refusées ou sans effet. Persister l’événement avant d’accuser réception. Conserver des fixtures de reconstruction pour tout changement de contrat.
- Préserver la distinction entre notes du joueur, candidats structurels et déductions validées.
- REST et MCP partagent les mêmes lectures métier. Le mode observateur reste en lecture seule. Le professeur annote et crée des ressources pédagogiques. Les valeurs et notes sont réservées au joueur.
- Ajouter d’abord un test reproductible pour le comportement demandé, vérifier son échec, puis implémenter et relancer.
- Vérifier les changements avec `npm run lint`, `npm run build` et `npm test`. Vérifier les parcours web avec `npm run test:e2e` et `npm run test:ui`.
