import { z } from "zod";
import { actionSchema, cell, chainSchema, digit, hintFailureSchema, puzzleSchema, sequence } from "../contracts/game.ts";
import { validGridShape, conflictingCells } from "../sudoku/rules.ts";
import { reduceEvent, revisionsAfter, type GameEvent, type GameState } from "./game.ts";
import { chainInGrid } from "./reasoning.ts";

const tile = z.strictObject({ value: z.number().int().min(0).max(16), notes: z.array(digit).max(16) });
const mark = cell.extend({ digit });
const edit = z.strictObject({ cell, before: tile, after: tile });
const hint = z.strictObject({
  level: z.number().int().min(1).max(6),
  details: z.strictObject({
    zone: chainSchema.shape.units.unwrap().element, digit: digit.optional(), technique: z.enum([
      "naked_single", "hidden_single", "pointing", "claiming", "skyscraper", "remote_pair", "naked_pair", "xy_wing",
    ]).optional(),
    name: z.string().optional(), cells: z.array(cell).optional(), links: chainSchema.shape.links,
    explanation: z.string().optional(), targets: z.array(cell).optional(),
    placements: z.array(mark).optional(), eliminations: z.array(mark).optional(),
  }),
});
const result = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("unchanged") }),
  z.strictObject({
    outcome: z.literal("rejected"),
    reason: z.enum(["stale_state", "outside_grid", "given_cell", "filled_cell", "game_paused", "game_completed",
      "inactive_session", "invalid_hypothesis", "invalid_targets", "event_not_found", ...hintFailureSchema.options]),
    cell: cell.optional(),
  }),
  z.strictObject({
    outcome: z.literal("applied"),
    edits: z.array(edit).max(256).optional(), historySequence: sequence.optional(),
    restoredView: z.strictObject({ selection: z.array(cell).max(256), highlight: digit.nullable() }).optional(),
    completed: z.boolean().optional(), hint: hint.optional(), verifiedEliminations: z.array(mark).max(4096).optional(),
  }),
]);
const header = z.strictObject({
  schemaVersion: z.literal(1), eventId: z.uuid(), sessionId: z.uuid(), sequence: sequence.min(1),
  timestamp: z.iso.datetime(), elapsedMs: sequence, boardRevision: sequence, editRevision: sequence,
});
const gameEvent = z.discriminatedUnion("type", [
  header.extend({
    type: z.literal("SESSION_STARTED"), source: z.literal("player"),
    data: z.strictObject({
      puzzle: puzzleSchema,
      settings: z.strictObject({ startNotes: z.boolean(), pruneNotes: z.boolean() }).optional(),
      initialNotes: z.array(z.array(z.array(digit).max(16))).optional(),
      fork: z.strictObject({ sessionId: z.uuid(), sequence: sequence.min(1), tiles: z.array(z.array(tile)), verifiedEliminations: z.array(mark).max(4096).optional() }).optional(),
      imported: z.literal(true).optional(),
    }),
  }),
  header.extend({
    type: z.literal("ACTION"), source: z.enum(["player", "system", "agent"]),
    data: z.strictObject({ action: actionSchema, result }),
  }),
]);
export const archiveCommand = z.strictObject({
  commandId: z.uuid(),
  archive: z.strictObject({
    schemaVersion: z.literal(1), sessionId: z.uuid(), through: sequence.min(1),
    puzzle: puzzleSchema, events: z.array(gameEvent).min(1).max(50_000),
  }),
});
export type ArchiveCommand = z.infer<typeof archiveCommand>;

function fail(): never {
  throw new Error("Inconsistent archived history");
}

export function verifyArchive(archive: ArchiveCommand["archive"]) {
  const { events, puzzle, sessionId, through } = archive;
  const start = events[0];
  if (start.type !== "SESSION_STARTED" || through !== events.length || start.elapsedMs !== 0 ||
      start.boardRevision !== 0 || start.editRevision !== 0 || JSON.stringify(start.data.puzzle) !== JSON.stringify(puzzle) ||
      !validGridShape(puzzle, puzzle.initialGrid) || conflictingCells(puzzle, puzzle.initialGrid).size > 0) fail();
  const validTile = (value: z.infer<typeof tile>) => value.value <= puzzle.size && (!value.value || !value.notes.length) &&
    value.notes.every((digit, index) => digit <= puzzle.size && (index === 0 || value.notes[index - 1] < digit));
  if (start.data.initialNotes) {
    const notes = start.data.initialNotes;
    if (notes.length !== puzzle.size || notes.some((line, row) => line.length !== puzzle.size ||
        line.some((items, column) => !validTile({ value: puzzle.initialGrid[row][column], notes: items })))) fail();
  }
  if (start.data.fork) {
    const { tiles, verifiedEliminations } = start.data.fork;
    if (!chainInGrid({ candidates: verifiedEliminations }, puzzle)) fail();
    if (tiles.length !== puzzle.size || tiles.some((line, row) => line.length !== puzzle.size || line.some((value, column) =>
      !validTile(value) || (puzzle.initialGrid[row][column] !== 0 && value.value !== puzzle.initialGrid[row][column])))) fail();
  }

  let state: GameState | undefined;
  const ids = new Set<string>();
  for (const event of events) {
    if (event.sessionId !== sessionId || ids.has(event.eventId)) fail();
    ids.add(event.eventId);
    if (state && event.type === "ACTION") {
      const { action, result: effect } = event.data;
      if (Date.parse(event.timestamp) < Date.parse(state.timestamp) || event.elapsedMs < state.elapsedMs ||
          (action.type === "SET_ANNOTATION") !== (event.source === "agent") ||
          (event.source === "system" && action.type !== "PAUSE")) fail();
      const revisions = revisionsAfter(state, action, effect);
      if (event.boardRevision !== revisions.boardRevision || event.editRevision !== revisions.editRevision) fail();
      if (effect.outcome === "applied") {
        if ("chain" in action && action.chain && !chainInGrid(action.chain, puzzle)) fail();
        if (effect.restoredView && (action.type !== "RESTORE_STATE" || action.at > state.sequence ||
            !chainInGrid({ cells: effect.restoredView.selection }, puzzle) || (effect.restoredView.highlight ?? 0) > puzzle.size)) fail();
        if (effect.hint && action.type !== "REQUEST_HINT") fail();
        if (effect.verifiedEliminations && !chainInGrid({ candidates: effect.verifiedEliminations }, puzzle)) fail();
        const edits = effect.edits ?? [];
        const keys = new Set<string>();
        for (const { cell: { row, column }, before, after } of edits) {
          const key = `${row},${column}`;
          if (keys.has(key) || !state.tiles[row]?.[column] || puzzle.initialGrid[row][column] !== 0 ||
              !validTile(after) || JSON.stringify(state.tiles[row][column]) !== JSON.stringify(before)) fail();
          keys.add(key);
        }
        if ("cell" in action && (action.cell.row >= puzzle.size || action.cell.column >= puzzle.size)) fail();
        if (effect.edits && !["PLACE_VALUE", "ERASE", "TOGGLE_NOTE", "UNDO", "REDO", "APPLY_HINT", "APPLY_HYPOTHESIS", "RESTORE_STATE"].includes(action.type)) fail();
        if (action.type === "UNDO" && effect.historySequence !== state.undo.at(-1)?.sequence) fail();
        if (action.type === "REDO" && effect.historySequence !== state.redo.at(-1)?.sequence) fail();
        if ((action.type === "UNDO" || action.type === "REDO") && (!effect.edits || effect.historySequence === undefined)) fail();
      }
    }
    state = reduceEvent(state, event as GameEvent);
  }
  return events as GameEvent[];
}
