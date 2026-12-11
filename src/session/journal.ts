import type { Cell } from "../contracts/game.ts";
import type { ActionResult, GameEvent } from "./game.ts";

const address = ({ row, column }: Cell) => `L${row + 1}C${column + 1}`;
const enabled = (value: boolean) => value ? "activé" : "désactivé";
const mode = { value: "chiffre", note: "note", highlight: "surlignage" };
const faults: Record<Extract<ActionResult, { outcome: "rejected" }>["reason"], string> = {
  outside_grid: "case ou chiffre hors grille", given_cell: "chiffre initial", filled_cell: "case déjà remplie",
  stale_state: "la grille a changé entre-temps", inactive_session: "partie inactive", game_paused: "partie en pause",
  game_completed: "partie terminée", event_not_found: "état introuvable", invalid_hypothesis: "hypothèse indisponible",
  invalid_targets: "cibles incompatibles", hint_unavailable: "aucune déduction disponible", hint_conflict: "doublon dans la grille",
  hint_contradiction: "grille insoluble", hint_search_limit: "limite de calcul atteinte",
};

export function describeEvent(event: GameEvent): { title: string; detail?: string; authored?: boolean; minor?: boolean } {
  if (event.type === "SESSION_STARTED") {
    return { title: event.data.fork ? "Copie de travail créée" : "Début de la partie",
      detail: event.data.initialNotes ? "Notes initiales remplies automatiquement." : undefined };
  }
  const { action, result } = event.data;
  if (result.outcome === "rejected") {
    return { title: action.type === "REQUEST_HINT" ? "Indice indisponible" : "Action refusée", detail: faults[result.reason] };
  }
  if (result.outcome === "unchanged") return { title: "Action sans effet", minor: true };

  switch (action.type) {
    case "COMMENT": return { title: "Commentaire", detail: action.text, authored: true };
    case "MARK_STUCK": return { title: "Je suis bloqué", detail: action.text, authored: true };
    case "SAVE_HYPOTHESIS": {
      const chain = action.chain.candidates?.map((mark) => `${address(mark)} = ${mark.digit}`).join(" → ");
      return { title: action.technique ? `Hypothèse · ${action.technique}` : "Hypothèse enregistrée",
        detail: [action.comment, chain].filter(Boolean).join("\n") || undefined, authored: true };
    }
    case "ABANDON_HYPOTHESIS": return { title: "Hypothèse abandonnée", detail: action.comment, authored: true };
    case "APPLY_HYPOTHESIS": return { title: "Hypothèse appliquée", detail: action.comment, authored: true };
    case "SET_ANNOTATION": return { title: "Annotation du professeur", detail: action.comment };
    case "RESTORE_STATE": return { title: `Reprise de la grille à l’événement ${action.at}` };
    case "SELECT_CELL": return { title: `Sélection de ${address(action.cell)}`, minor: true };
    case "CLEAR_SELECTION": return { title: "Sélection effacée", minor: true };
    case "HIGHLIGHT_DIGIT": return { title: `Repérage du chiffre ${action.digit}`, minor: true };
    case "SET_AUTO_HIGHLIGHT": return { title: `Repérage automatique ${enabled(action.enabled)}`, minor: true };
    case "SET_INPUT_MODE": return { title: `Passage en mode ${mode[action.mode]}`, minor: true };
    case "SET_SELECTION_MODE": return { title: action.multiple ? "Sélection multiple activée" : "Sélection simple activée", minor: true };
    case "SET_CONFLICTS": return { title: `Signalement des conflits ${enabled(action.enabled)}`, minor: true };
    case "SET_START_NOTES": return { title: `Remplissage initial des notes ${enabled(action.enabled)}`, minor: true };
    case "SET_PRUNE_NOTES": return { title: `Nettoyage automatique des notes ${enabled(action.enabled)}`, minor: true };
    case "PAUSE": return { title: "Partie mise en pause" };
    case "RESUME": return { title: "Partie reprise" };
    case "REQUEST_HINT": return { title: `Indice ${result.hint?.level ?? ""} demandé`.replace("  ", " ") };
    default: {
      const descriptions = result.edits?.flatMap(({ cell, before, after }) => {
        const name = address(cell);
        const changes: string[] = [];
        if (before.value !== after.value) changes.push(after.value ? `${after.value} placé en ${name}` : `Chiffre effacé en ${name}`);
        if (!after.value) for (const digit of after.notes) {
          if (!before.notes.includes(digit)) changes.push(`${digit} ajouté en note en ${name}`);
        }
        if (!after.value) for (const digit of before.notes) {
          if (!after.notes.includes(digit)) changes.push(`${digit} retiré des notes en ${name}`);
        }
        return changes;
      }) ?? [];
      const header = action.type === "UNDO" ? "Coup annulé" : action.type === "REDO" ? "Coup rétabli" : action.type === "APPLY_HINT" ? "Indice appliqué" : undefined;
      return { title: header ?? descriptions[0] ?? "Grille mise à jour", detail: (header ? descriptions : descriptions.slice(1)).join("\n") || undefined };
    }
  }
}

export function elapsedLabel(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
