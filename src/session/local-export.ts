import type { Cell } from "../contracts/game.ts";
import { symbol } from "../sudoku/sizes.ts";
import { reduceEvent, type GameEvent, type GameState, type Tile } from "./game.ts";
import { elapsedLabel } from "./journal.ts";

const address = ({ row, column }: Cell) => `L${row + 1}C${column + 1}`;
const formatGrid = (grid: number[][]) => grid.map((row) => row.map((digit) => digit ? symbol(digit) : ".").join("")).join(" / ");
const notes = (digits: number[]) => `{${digits.map(symbol).join(",")}}`;
function tileText(tile: Tile) {
  return tile.value ? symbol(tile.value) : tile.notes.length ? `notes ${notes(tile.notes)}` : "vide";
}

export function fullArchive(events: GameEvent[]) {
  const first = events[0];
  if (first?.type !== "SESSION_STARTED") throw new Error("Missing session start");
  return { schemaVersion: 1 as const, puzzle: first.data.puzzle, sessionId: first.sessionId, through: events.length, events };
}

export function compactJournal(events: GameEvent[], elapsedMs: number) {
  const { puzzle } = fullArchive(events);
  const lines: string[] = [];
  let state: GameState | undefined;
  for (const event of events) {
    const selection = state?.selection ?? [];
    const priorEliminations = state?.verifiedEliminations ?? [];
    state = reduceEvent(state, event);
    if (event.type !== "ACTION" || event.data.result.outcome !== "applied") continue;
    const { action, result } = event.data;
    let entry = "";
    if (action.type === "COMMENT") {
      const context = selection.length ? ` [${selection.map(address).join(",")}]` : "";
      entry = `Commentaire${context} : ${action.text.replace(/\s*\n\s*/g, " ")}`;
    } else if (result.edits?.length || result.verifiedEliminations?.length) {
      const edits = result.edits?.map(({ cell, after }) => `${address(cell)}=${tileText(after)}`) ?? [];
      const eliminated = result.verifiedEliminations?.filter((mark) => !priorEliminations.some((previous) =>
        previous.row === mark.row && previous.column === mark.column && previous.digit === mark.digit)) ?? [];
      edits.push(...eliminated.map((mark) => `${address(mark)}≠${symbol(mark.digit)}`));
      const label = action.type === "UNDO" ? "Annulation" : action.type === "REDO" ? "Rétablissement" :
        action.type === "RESTORE_STATE" ? "Reprise" : action.type === "APPLY_HINT" ? "Indice appliqué" : "";
      if (edits.length) entry = (label ? `${label} · ` : "") + edits.join(" · ");
    }
    if (entry) lines.push(`${elapsedLabel(event.elapsedMs)}  ${entry}`);
  }
  if (!state) throw new Error("Missing game state");
  const filled = state.tiles.map((row) => row.map(({ value }) => value));
  const playerNotes = state.tiles.flatMap((line, row) => line.flatMap(({ notes: digits }, column) =>
    digits.length ? [`${address({ row, column })}=${notes(digits)}`] : []));
  const validated = state.verifiedEliminations.map((mark) => `${address(mark)}≠${symbol(mark.digit)}`);
  return [
    `Sudoku ${puzzle.size}×${puzzle.size} · blocs ${puzzle.blockRows}×${puzzle.blockColumns} · . = case vide`,
    ...(puzzle.size === 16 ? ["Symboles : 1–9, A–G (10 à 16)"] : []),
    `Initiale : ${formatGrid(puzzle.initialGrid)}`,
    `Courante : ${formatGrid(filled)}`,
    ...(playerNotes.length ? [`Notes du joueur : ${playerNotes.join(" ")}`] : []),
    ...(validated.length ? [`Éliminations validées : ${validated.join(" ")}`] : []),
    `Temps de jeu : ${elapsedLabel(Math.max(elapsedMs, state.elapsedMs))}`,
    ...(lines.length ? ["", ...lines] : []),
  ].join("\n");
}
