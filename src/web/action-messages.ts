import type { ActionResult } from "../session/game.ts";

export const actionMessages: Record<Exclude<Extract<ActionResult, { outcome: "rejected" }>["reason"], `hint_${string}`>, string> = {
  event_not_found: "Cet état est introuvable dans le journal.",
  invalid_hypothesis: "Cette hypothèse ne peut plus être modifiée.",
  invalid_targets: "Les cibles ne produisent aucune modification applicable.",
  given_cell: "Ce chiffre fait partie de la grille initiale.",
  filled_cell: "Efface le chiffre pour ajouter une note.",
  outside_grid: "Cette action est en dehors de la grille.",
  game_paused: "Reprends la partie pour modifier la grille.",
  game_completed: "La grille est terminée. Tu peux annuler le dernier coup.",
  stale_state: "La partie a changé sur un autre appareil. L’état a été rechargé.",
  inactive_session: "Les actions précédentes visaient une partie qui n’est plus active.",
};
