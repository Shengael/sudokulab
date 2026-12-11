# Sudoku Lab — Cahier des charges pour Codex

## 1. Vision et périmètre

Construire une application personnelle d'apprentissage du sudoku, centrée sur la compréhension du raisonnement, la résolution logique et la rapidité. Elle doit permettre de jouer, d'expérimenter, de documenter sa réflexion et de la faire analyser par un agent externe (Codex, Claude Code ou autre client MCP).

Le besoin vient d'une difficulté concrète : des captures d'écran successives montrent les changements de grille, mais pas les hypothèses, les liens entre candidats, les erreurs de raisonnement ni les pistes abandonnées. L'application doit capturer ces informations sans rendre le jeu laborieux.

**Principes non négociables :**
- Jouer et apprendre sans dépendance à une API d'IA.
- Capturer les actions et raisonnements, même incorrects ou abandonnés.
- Pouvoir reconstruire et rejouer une partie à tout instant.
- Permettre à un agent externe de consulter la partie et de montrer directement des raisonnements sur la grille via API/MCP.
- Utiliser un moteur déterministe comme source de vérité mathématique ; l'IA explique et accompagne, mais ne fait pas foi à elle seule.
- Préférer une solution simple, maintenable, adaptée à un seul utilisateur.

Hors périmètre : commercialisation, abonnement, facturation, communauté, classement public, marketplace, chatbot IA intégré, multi-tenant, infrastructure distribuée. La synchronisation entre appareils reste souhaitée. La V0.5 peut constituer une version finale suffisante.

## 2. Modes de jeu et d'apprentissage

| Mode | Fonction |
|---|---|
| Partie libre | Grille complète, niveau configurable, résolution sans assistance imposée. |
| Leçon | Explication d'une technique, démonstration visuelle, exercice guidé, exercice autonome. |
| Entraînement ciblé | Situations où une technique donnée permet une déduction utile. |
| Reconnaissance | Identifier une configuration valide ou non, sans nécessairement finir la grille. |
| Vitesse | Exercices courts chronométrés pour automatiser la détection. |
| Révision | Rejouer un ancien blocage ou une erreur, sans révéler immédiatement la solution. |

Tailles souhaitées : 4×4, 6×6, 8×8 et 9×9 ; commencer par 6×6 (blocs de 2 lignes × 3 colonnes) et 9×9 (3×3). Le 8×8 nécessite des dimensions de blocs configurables (par exemple 2×4 ou 4×2). Ne pas coder en dur les dimensions 9×9. Les chiffres vont de 1 à N ; zéro représente une case vide dans les échanges techniques.

## 3. Interface de résolution

Interface responsive, utilisable confortablement au doigt sur iPhone et à la souris/clavier sur Mac. Application web installable si pertinent. Priorité à la lisibilité et à la fluidité plutôt qu'à la décoration.

### Jeu
- Grille, chiffres initiaux non modifiables, valeurs saisies, notes par candidat.
- Sélection simple ou multiple, surlignage du chiffre choisi, mise en évidence des unités associées.
- Saisie de valeur, ajout/suppression de notes, gomme, undo/redo.
- Notes manuelles ou automatiques ; suppression automatique des candidats incompatibles configurable.
- Chronomètre, pause/reprise, sauvegarde automatique, reprise de partie.
- Paramètres d'assistance : aucune correction immédiate, signalement des conflits, validation explicite, indices progressifs.
- Coordonnées affichables, thème clair/sombre, couleurs d'annotation accessibles.

### Annotation du raisonnement
- Sélection de cases et de candidats précis (pas seulement des cellules).
- Sélection ordonnée pour représenter une chaîne ; liens graphiques entre candidats, liens forts/faibles distinguables.
- Surlignage de lignes, colonnes et blocs ; couleurs, flèches, groupes et cibles d'élimination.
- Commentaire libre associé à une sélection et à l'état de la grille ; dictée facultative, sans dépendance obligatoire à un service externe.
- Technique supposée facultative (y compris « inconnue »), confiance facultative (incertain/probable/certain).
- Raccourcis ergonomiques ; ne jamais obliger à remplir un formulaire pour chaque action.

### Hypothèses
Une hypothèse est indépendante des modifications réelles de la grille. Elle contient un identifiant, la révision de référence, une technique supposée, des cases/candidats ordonnés, des liens, des cibles, les placements/éliminations envisagés, des commentaires et un niveau de confiance.

Cycle : création → annotation → test facultatif → application, abandon ou conservation en brouillon. Une hypothèse abandonnée reste consultable. Le test doit utiliser un bac à sable ou une copie, sans altérer la partie réelle. Les scénarios comparatifs peuvent servir à démontrer pourquoi une chaîne fonctionne ou échoue.

### Bouton « Je suis bloqué »
Enregistre un marqueur avec la révision courante, l'état de la grille, les notes, les sélections/hypothèses, les événements depuis le dernier progrès et un commentaire facultatif. Permet de demander ensuite à un agent : « Analyse mon dernier blocage sans me donner la solution directement. »

## 4. Journalisation et replay

Approche Event Sourcing pragmatique : journal append-only SQLite, état courant reconstruit par un reducer déterministe, snapshots facultatifs. Pas de Kafka ni de CQRS distribué. Les actions annulées restent dans l'historique ; undo/redo génèrent des événements explicites.

Distinguer les interactions brutes (sélection, surlignage, etc.) des décisions logiques (hypothèse, placement, élimination, validation). Les interactions brutes peuvent être regroupées dans les exports synthétiques, mais doivent rester disponibles dans le journal complet lorsqu'activées. Ne pas enregistrer des données système sans rapport avec le jeu.

### Événements envisagés

- `SESSION_STARTED`, `SESSION_PAUSED`, `SESSION_RESUMED`, `SESSION_COMPLETED`
- `CELL_SELECTED`, `DIGIT_HIGHLIGHTED`, `SELECTION_CHANGED`
- `VALUE_PLACED`, `VALUE_REMOVED`, `CANDIDATE_ADDED`, `CANDIDATE_REMOVED`
- `HYPOTHESIS_CREATED`, `HYPOTHESIS_UPDATED`, `HYPOTHESIS_COMMITTED`, `HYPOTHESIS_ABANDONED`, `CHAIN_UPDATED`, `TARGET_SELECTED`
- `COMMENT_ADDED`, `STUCK_MARKED`, `UNDO`, `REDO`, `HINT_REQUESTED`
- `ANNOTATION_CREATED`, `ANNOTATION_UPDATED`, `ANNOTATION_REMOVED`, `FEEDBACK_SAVED`
- `SETTINGS_CHANGED` et événements nécessaires aux modifications automatiques ou aux exercices.

Les noms exacts sont des propositions. Formaliser les payloads par union discriminée TypeScript et schémas de validation ; versionner le format et prévoir les migrations. Chaque événement comporte un ID, sessionId, sequence monotone, timestamp UTC, temps actif écoulé, type, source (player/agent/engine/system), données et révision pertinente. Corréler les actions d'un même raisonnement via hypothesisId ou correlationId. Enregistrer les changements automatiques avec leur origine, sans double application lors du replay.

### Exemple JSON (illustratif, extrait d'une session)

```json
{
  "schemaVersion": 1,
  "sessionId": "session-001",
  "puzzle": {
    "size": 6,
    "blockRows": 2,
    "blockColumns": 3,
    "seed": "837291",
    "difficulty": "extreme",
    "initialGrid": [[5,0,2,0,3,1],[3,1,0,0,2,0],[0,3,0,0,0,2],[2,5,1,3,4,6],[0,2,5,0,0,3],[1,0,3,2,0,0]]
  },
  "events": [
    {
      "id": "evt-124",
      "sequence": 124,
      "timestamp": "2026-12-06T21:31:00Z",
      "elapsedMs": 212000,
      "source": "player",
      "boardRevision": 18,
      "type": "HYPOTHESIS_CREATED",
      "data": {
        "hypothesisId": "h-12",
        "technique": "remote_pair",
        "confidence": "medium",
        "chain": ["R1C4", "R1C2", "R6C2", "R5C1"],
        "targets": [{"cell": "R5C4", "eliminate": [4,6]}],
        "comment": "Les extrémités devraient avoir des valeurs opposées."
      }
    }
  ]
}
```

Cet extrait est une illustration du contrat et non un historique authentique complet. Dans une vraie session, tous les événements nécessaires et les paramètres initiaux sont présents. Les références de cellules doivent suivre une convention unique documentée (ex. R1C1 côté API, L1C1 dans l'interface française).

### Replay et export
- Navigation par événement, décision logique, hypothèse, blocage ou temps ; lecture pas à pas.
- Replay non destructif, possibilité de créer une copie (fork) d'une situation.
- Export JSON complet versionné, Markdown lisible par un humain/LLM, PNG/SVG d'une situation si utile.
- Export ciblé : session entière, intervalle, blocage ou hypothèse. Inclure un état initial de l'intervalle afin de permettre sa reconstruction autonome.
- Markdown synthétique : grille initiale, état au blocage, candidats, chronologie, raisonnements, annotations, éventuelles validations et temps actifs.
- Import et validation des exports ; sauvegarde/restauration de la base.

## 5. Moteur sudoku

Séparer les règles communes, le solveur exact, le générateur et le solveur humain. Aucun de ces modules ne doit dépendre de React, de l'API ou du MCP.

### Trois types de candidats
1. Candidats structurellement possibles selon les chiffres placés et les contraintes.
2. Candidats restant après des déductions logiquement validées.
3. Notes du joueur, potentiellement incomplètes ou erronées.

Ne jamais confondre ces trois ensembles. Une élimination manuelle ne constitue pas une preuve. La validation doit distinguer une conclusion compatible avec la solution d'une justification effectivement valide ; ne pas valider une chaîne uniquement parce que son résultat est correct. Si une technique n'est pas implémentée, signaler « non évaluée » plutôt que déclarer le raisonnement faux.

### Solveur exact
Backtracking avec propagation de contraintes ou méthode équivalente. Compter les solutions (arrêt à deux pour le contrôle d'unicité), détecter les grilles invalides et vérifier les conséquences mathématiques. Ne pas utiliser la solution cachée comme indice pédagogique par défaut.

### Solveur humain
Chaque technique détecte les déductions applicables et retourne des preuves structurées, déterministes et visualisables. Détecter uniquement les configurations exploitables lorsqu'on cherche un progrès ; les configurations sans élimination restent utiles pour les exercices de reconnaissance.

```ts
interface SolvingTechnique {
  id: string;
  name: string;
  difficulty: number;
  findDeductions(state: SudokuState): Deduction[];
}
interface Deduction {
  techniqueId: string;
  placements: Placement[];
  eliminations: CandidateElimination[];
  involvedCells: CellRef[];
  links: CandidateLink[];
  explanation: ExplanationStep[];
}
```

Le contrat devra inclure les préconditions/proofs et les références aux candidats si nécessaire. Dédupliquer les résultats et imposer un ordre stable pour rendre les tests et la classification reproductibles.

Catalogue progressif (classement indicatif, configurable) :
- Fondamentales : Naked Single, Hidden Single.
- Interactions bloc-ligne : Pointing, Claiming (lignes et colonnes).
- Sous-ensembles : Naked/Hidden Pair, triplets, éventuellement quadruplets.
- Motifs : X-Wing, Skyscraper, Two-String Kite.
- Chaînes : Remote Pair, XY-Wing, XYZ-Wing, XY-Chain.
- Extensions ultérieures si utiles : Swordfish, Simple Coloring, AIC.

Tester les cas positifs ET négatifs : liens valides, candidats supplémentaires invalidant un lien fort, cibles ne voyant qu'une extrémité, chaînes de paires distantes de longueur impaire, motifs sans élimination, symétries et différentes tailles de blocs.

### Générateur et difficulté
Générer une solution complète valide, retirer des chiffres, vérifier l'unicité. Évaluer la difficulté selon les techniques nécessaires, leur nombre et leur coût estimé, pas simplement le nombre de cases vides. Documenter les limites : un solveur humain incomplet ne peut pas garantir la difficulté réelle de toutes les grilles.

Paramètres : taille/blocs, difficulté, seed reproductible, nombre de givens facultatif, symétrie facultative, techniques autorisées/interdites, technique ciblée, longueur de chaîne, nombre de déductions ciblées, point de départ (grille entière ou état d'exercice).

Distinguer « technique disponible », « technique avec élimination utile » et « aucune technique plus simple implémentée ne permet d'avancer à cet état ». Ne pas prétendre prouver qu'une technique est absolument obligatoire dans tous les parcours si ce n'est pas vérifié. Prévoir un budget de génération et un retour explicite en cas d'échec. Les exercices peuvent partir d'états vérifiés ou de fixtures, sans exiger une génération aléatoire coûteuse dès le MVP.

## 6. API REST et MCP — fonctionnalité centrale

L'agent externe est le professeur. Aucun appel LLM intégré requis. Un utilisateur peut jouer sur iPhone et demander à Codex sur Mac d'inspecter son état actuel, de consulter son raisonnement et de dessiner directement une explication sur la grille. L'accès temps réel signifie état actualisé à la demande et annotations synchronisées ; il n'implique pas que l'agent surveille en permanence le joueur.

REST et MCP appellent les mêmes services métier et validations. Utiliser un transport MCP HTTP compatible avec les clients cibles (Streamable HTTP à vérifier dans leurs documentations au moment de l'implémentation). Un adaptateur stdio local est facultatif. Ne pas dupliquer la logique métier.

### Outils MCP cibles (à livrer progressivement)

| Groupe | Outils proposés |
|---|---|
| Observation | `get_active_session`, `get_board_state`, `get_selection`, `get_events`, `get_hypotheses`, `get_session_stats`, `get_last_blockage` |
| Logique | `get_available_deductions`, `validate_deduction` |
| Annotation | `highlight_cells`, `highlight_candidates`, `highlight_unit`, `draw_links`, `draw_chain`, `add_annotation`, `clear_annotations`, `create_demonstration` |
| Manipulation | `generate_puzzle`, `load_puzzle`, `place_value`, `remove_candidates`, `replay_to_event`, `fork_session`, `start_exercise` |
| Apprentissage | `get_skill_stats`, `get_past_mistakes`, `get_learning_history`, `create_lesson`, `create_exercise`, `save_feedback` |

Commencer avec quelques outils génériques et composables, éventuellement regrouper les annotations dans un seul outil `set_annotations` avec primitives structurées. Les noms ne sont pas un contrat figé. Décrire précisément les entrées/sorties, utiliser des schémas stricts, pagination/filtrage des événements et erreurs structurées.

### Séparer les interventions
- Couche joueur : sélections, notes, chaînes, hypothèses personnelles.
- Couche professeur : annotations, explications, démonstrations de l'agent.
- Couche moteur : résultats et validations déterministes.

Ces couches sont indépendantes, affichables/masquables ; l'agent ne doit pas écraser les annotations personnelles. Chaque action identifie sa source.

Modes simples : observateur (lecture seule), professeur (lecture + annotations, par défaut), démonstrateur (modifications autorisées explicitement, préférer une copie). Appliquer les permissions côté serveur. Les réponses et annotations ne dévoilent pas la solution sauf demande explicite ; les outils de solution complète doivent être distingués des outils d'indice. L'agent ne place pas de chiffres dans la partie réelle sans autorisation.

### Révisions et synchronisation
Toutes les commandes ciblent une session explicite et une révision attendue de grille si nécessaire. Rejeter une action devenue obsolète et demander au client de relire l'état. Les annotations liées à une ancienne révision doivent être signalées/masquées ou recalculées, pas présentées comme toujours valides. Distinguer révision de grille et séquence globale d'événements pour éviter des conflits inutiles lors des sélections.

Utiliser SSE pour diffuser les changements aux interfaces ouvertes. Reconnexion avec reprise depuis le dernier événement ou resynchronisation complète. Commandes idempotentes si répétées après un échec réseau. Persister les mutations et leurs événements atomiquement. Prévoir un état visible de connexion et ne pas perdre silencieusement les actions.

Exemple de flux : joueur bloque → marqueur enregistré → agent lit état et événements → interroge le moteur si nécessaire → envoie une annotation avec révision attendue → backend persiste/publie → iPhone affiche la chaîne → joueur poursuit sa résolution.

### Exemples de demandes à supporter
- « Analyse mon dernier blocage, sans donner la solution. »
- « Montre-moi sur la grille les deux sommets de ce Skyscraper. »
- « Vérifie ma chaîne et explique-moi pourquoi elle ne fonctionne pas. »
- « Rejoue ma partie d'hier et arrête-toi à chaque erreur. »
- « Prépare cinq exercices sur les paires distantes, dont des faux positifs. »
- « Compare mon raisonnement à une déduction plus simple disponible. »

## 7. Pédagogie et statistiques

Indices progressifs : attirer l'attention sur une zone ou famille de techniques, indiquer le chiffre/les candidats, nommer la technique, montrer les cellules/liens, montrer la cible, puis seulement révéler l'action. Adapter les étapes à la technique. Enregistrer le niveau maximal demandé et l'origine de l'assistance.

Analyser : validité de la conclusion et de sa preuve, opportunités plus simples, erreurs de notes, hypothèses abandonnées, temps entre décisions, blocages, confiance déclarée, assistance utilisée. Une technique complexe valide n'est pas une erreur simplement parce qu'une plus simple existe. Le temps de détection est une estimation à partir des événements ; ne pas prétendre connaître la réflexion non exprimée.

Statistiques : temps actif de résolution par taille/niveau, nombre de parties, réussite sans indice, historique des erreurs, utilisation et maîtrise par technique, taux de réussite et temps de détection estimé sur exercices ciblés. Distinguer une technique déclarée par le joueur d'une technique confirmée par le moteur. Commencer avec des métriques transparentes plutôt qu'un score opaque.

Révision des erreurs et répétition espacée simple : proposer des exercices sur les techniques récemment ratées ou peu pratiquées. Les exercices de contre-exemples doivent apprendre à refuser des configurations non exploitables. L'agent peut créer des leçons/exercices structurés et enregistrer son feedback dans l'application, sans générateur de cours IA embarqué.

## 8. Architecture technique proposée

Monolithe TypeScript, déployable sur un homelab en un conteneur applicatif avec volume persistant. Client web responsive, backend centralisé, SQLite. Les décisions de stack ci-dessous sont des préférences proposées, pas des exigences immuables.

| Composant | Proposition |
|---|---|
| Frontend | React + Vite + TypeScript, Tailwind facultatif |
| État UI | Zustand ou solution simple équivalente |
| Backend | Fastify + TypeScript |
| Contrats | Zod ou équivalent |
| Persistance | SQLite, migrations, sauvegardes |
| Temps réel | SSE |
| MCP | SDK TypeScript officiel |
| Annotations | SVG superposé à la grille |
| Calcul lourd | Worker si la génération bloque le serveur/UI |
| Tests | Vitest, Playwright |
| Déploiement | Docker Compose, volume SQLite, réseau privé/VPN |

```mermaid
flowchart TD
  UI[Web iPhone / Mac] --> REST[API REST]
  Agent[Codex / Claude Code] --> MCP[Serveur MCP]
  REST --> Services[Services métier]
  MCP --> Services
  Services --> Core[Moteur Sudoku]
  Services --> Store[Journal / SQLite]
  Services --> Pub[Diffusion SSE]
  Pub --> UI
  Store --> Export[Replay / Export / Statistiques]
```

Organisation indicative : `apps/web`, `apps/server`, `packages/sudoku-core`, `packages/contracts`, modules de génération/solveur/session/annotations/export/analytics. Regrouper les modules au départ si cela évite trop de packages vides. Les frontières métier importent davantage que le nombre de dossiers.

Sécurité minimale : accès via réseau privé ou VPN, authentification simple adaptée à un utilisateur (jeton côté agent, session web protégée si nécessaire), contrôle des permissions serveur, validation des entrées, restriction des origines, aucun secret dans le code ou les exports. Ne pas exposer un MCP non authentifié sur Internet. Pas de gestion complexe des comptes. Sauvegarder la base via une méthode cohérente avec SQLite (pas une copie naïve en cours d'écriture).

La synchronisation multi-appareils passe par le serveur central ; le mode hors ligne intégral avec fusion de conflits n'est pas exigé initialement. Une PWA installable peut être ajoutée sans imposer cette complexité.

## 9. Roadmap retenue

### V0.1 — Jouer et enregistrer
- Grilles 6×6 et 9×9, générateur et solveur exact avec unicité.
- Interface de jeu, notes, sélection, surlignage, chronomètre, sauvegarde, undo/redo.
- Commentaires simples, marqueur de blocage, journal structuré, export JSON.
- API REST, MCP lecture seule (session, grille, événements, dernier blocage).
- Déploiement local/homelab reproductible.

Critère : jouer une partie sur téléphone, la reprendre sur Mac et permettre à Codex de lire/reconstruire son état sans capture d'écran. La reprise peut initialement passer par un rechargement ; la diffusion live arrive en V0.2. Difficulté avancée fiable en V0.3 ; ne pas afficher de faux classement logique en V0.1.

### V0.2 — Représenter le raisonnement
- Chaînes/candidats/liens, couleurs, cibles, commentaires contextualisés, hypothèses et scénarios en copie.
- Replay non destructif, export Markdown, couches joueur/professeur.
- Outils MCP d'annotation et synchronisation SSE multi-appareils.

Critère : dessiner une chaîne personnelle, l'abandonner, puis demander à l'agent de superposer sa propre explication sans écraser la partie. Rejouer exactement les étapes.

### V0.3 — Comprendre et valider
- Solveur humain et preuves structurées, techniques fondamentales puis avancées selon besoins.
- Validation des conclusions et raisonnements, indices progressifs, difficulté basée sur la logique.
- Outils MCP permettant de consulter et valider les déductions.

Critère : le moteur distingue une Remote Pair valide d'une chaîne impaire qui ne justifie pas les deux éliminations ; il peut montrer une alternative plus simple et expliquer ses limites.

### V0.4 — Apprendre
- Leçons interactives, exercices ciblés, reconnaissance et vitesse, contre-exemples.
- Génération d'états vérifiés, création/import d'exercices et leçons via MCP.
- Ajouter 4×4/8×8 si pas déjà pris en charge.

Critère : lancer une série d'exercices Skyscraper valides/non exploitables ou reprendre un blocage passé ; recevoir des indices graduels.

### V0.5 — Progresser
- Historique, statistiques par technique, révision des erreurs et répétition espacée.
- Feedback des agents sauvegardé, comparaisons entre sessions, entraînement personnalisé.
- Finaliser la synchronisation, les sauvegardes et la documentation.

Critère : demander à l'agent d'analyser les trois derniers blocages et retrouver dans l'application les exercices ciblés qu'il a créés.

Aucune V1 commerciale ni coach intégré prévu. Les nouvelles fonctionnalités doivent répondre à un besoin personnel réel.

## 10. Stratégie de tests et critères transverses

- Règles des grilles et dimensions de blocs, conflits, notes, immutabilité des givens.
- Solveur exact : grilles sans solution, solution unique, solutions multiples ; génération reproductible et valide.
- Techniques : fixtures positives/négatives, preuves vérifiables, symétries, absence d'élimination abusive. Vérifier indépendamment que les déductions ne suppriment aucune solution compatible avec l'état logique validé.
- Event store : replay identique à l'état courant, undo/redo, reprise après redémarrage, imports versionnés, snapshots, temps actif.
- API/MCP : validation des contrats, permissions, protection des données de jeu, conflits de révision, idempotence, pagination.
- E2E : jouer sur interface mobile, reprendre sur autre client, recevoir une annotation externe, exporter et importer, rejouer une hypothèse abandonnée.
- Tester également que les notes erronées du joueur ne contaminent pas les déductions de référence du moteur.

## 11. Instructions pour Codex / Claude Code

Ce document décrit le produit cible ; il ne demande pas de tout implémenter en une seule passe.

1. Inspecter le dépôt existant s'il y en a un, respecter ses conventions et signaler les incompatibilités avec ce document.
2. Proposer un plan d'implémentation V0.1 découpé en incréments testables ; identifier les décisions techniques et les risques.
3. Garder l'architecture modulaire mais monolithique. Pas de services supplémentaires, frameworks lourds ou abstraction spéculative sans justification.
4. Concevoir les contrats du moteur, du journal et des annotations pour l'évolution MCP/replay, sans implémenter prématurément toutes les techniques.
5. Implémenter et tester les incréments ; vérifier réellement les commandes de test/build/lint et rapporter les résultats et limitations.
6. Maintenir une documentation concise (`README.md`, `AGENTS.md`, contrats/architecture si nécessaire). Documenter l'installation, le déploiement, la configuration MCP et un scénario de test concret.
7. Traiter les erreurs de logique comme des bugs prioritaires. Ne pas inventer une technique ni approuver un raisonnement sans preuve.
8. Privilégier la simplicité d'usage et la friction minimale de la prise de notes. Ne pas transformer le jeu en formulaire de saisie obligatoire.
9. Demander une décision utilisateur seulement si une ambiguïté bloque réellement ou engage un choix important et difficilement réversible ; sinon expliciter les hypothèses retenues.
10. Ne pas présenter une maquette, un outil MCP factice ou un solveur incomplet comme une fonctionnalité achevée.

**Première tâche proposée :** établir le plan V0.1, le modèle métier minimal, le format versionné des événements et le squelette applicatif. Construire ensuite un parcours vertical complet : génération d'une grille 6×6 → jeu et notes → persistance → export JSON → lecture de la session via MCP. Étendre après validation de ce parcours.
