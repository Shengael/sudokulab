import { structuralCandidates } from "../sudoku/rules.ts";
import type { Chain } from "../contracts/game.ts";
import type { GameEvent } from "./game.ts";
import { replay } from "./game.ts";

const safe = (value: string) => value.replace(/[\r\n]+/g, " ").replace(/[\\`*_<>\[\]#]/g, "\\$&");

export function exportMarkdown(events: GameEvent[]) {
  const state = replay(events);
  const grid = (rows: number[][]) => rows.map((row) => row.map((digit) => digit || ".").join(" ")).join("\n");
  const notes = state.tiles.flatMap((line, row) => line.flatMap(({ notes }, column) =>
    notes.length ? [`- L${row + 1}C${column + 1} · ${notes.join(", ")}`] : []));
  const history = events.flatMap((event) => {
    if (event.type !== "ACTION" || ["SELECT_CELL", "HIGHLIGHT_DIGIT", "CLEAR_SELECTION"].includes(event.data.action.type)) return [];
    const { action, result } = event.data;
    const comment = "text" in action ? action.text : "comment" in action ? action.comment : undefined;
    return [`- ${event.sequence} · ${event.source} · ${action.type} · ${result.outcome}${comment ? ` · ${safe(comment)}` : ""}`];
  });
  const spot = ({ row, column }: { row: number; column: number }) => `L${row + 1}C${column + 1}`;
  function reasoning(chain: Chain) {
    return [
      ...(chain.candidates?.length ? [`  - Chaîne · ${chain.candidates.map((mark) => `${spot(mark)}=${mark.digit}`).join(" → ")}`] : []),
      ...(chain.links ?? []).map(({ from, to, strength }) => `  - Lien ${strength} · ${spot(from)}=${from.digit} → ${spot(to)}=${to.digit}`),
      ...(chain.targets ?? []).map((target) => `  - ${target.effect === "place" ? "Placer" : "Éliminer"} ${target.digit} · ${spot(target)}`),
    ];
  }
  const structural = structuralCandidates(state.puzzle, state.tiles.map((line) => line.map(({ value }) => value)))
    .flatMap((line, row) => line.flatMap((digits, column) => digits.length ? [`- ${spot({ row, column })} · ${digits.join(", ")}`] : []));
  const verified = state.verifiedEliminations.map((mark) => `- ${spot(mark)} · ${mark.digit}`);
  const hypotheses = state.hypotheses.flatMap((item) => [
    `- ${item.status} · révision ${item.boardRevision}${item.technique ? ` · ${safe(item.technique)}` : ""}${item.comment ? ` · ${safe(item.comment)}` : ""}`,
    ...reasoning(item.chain),
  ]);
  const annotations = state.annotations.flatMap((item) => [
    `- révision ${item.boardRevision}${item.comment ? ` · ${safe(item.comment)}` : ""}`, ...reasoning(item.chain),
  ]);
  return [
    `# Sudoku ${state.puzzle.size} × ${state.puzzle.size}`, "",
    `Partie ${state.sessionId} · événement ${state.sequence} · ${Math.round(state.elapsedMs / 1000)} s`, "",
    "## Grille initiale", "", "```", grid(state.puzzle.initialGrid), "```", "",
    "## État de la grille", "", "```", grid(state.tiles.map((line) => line.map(({ value }) => value))), "```", "",
    "## Notes", "", ...notes, "", "## Candidats structurels", "", ...structural, "", "## Éliminations validées", "", ...verified, "", "## Hypothèses", "", ...hypotheses, "",
    "## Annotations professeur", "", ...annotations, "", "## Chronologie", "", ...history, "",
  ].join("\n");
}
