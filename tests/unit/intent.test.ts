import { describe, expect, it } from "vitest";
import type { GameView } from "../../src/session/game.ts";
import { resolveIntent } from "../../src/web/intent.ts";

const first = { row: 1, column: 2 };
const last = { row: 3, column: 5 };
function view(overrides: Partial<GameView> = {}): GameView {
  return {
    sessionId: "fixture",
    puzzle: { size: 6, blockRows: 2, blockColumns: 3, initialGrid: [], seed: "fixture", generatorVersion: 1 },
    tiles: [], selection: [first, last], highlight: null, autoHighlight: false, startNotes: false, pruneNotes: false, inputMode: "value", multiple: false, showConflicts: false,
    status: "running", elapsedMs: 0, timestamp: "2026-12-07T09:00:00Z", sequence: 1, boardRevision: 0,
    editRevision: 0, canUndo: false, canRedo: false, timerRunning: true, lastBlockageSequence: null, hypotheses: [], annotations: [], hint: null, hintIssue: null, verifiedEliminations: [],
    ...overrides,
  };
}

describe("commandes de l’interface", () => {
  it("applique un chiffre à la dernière case, les notes et la gomme à la sélection", () => {
    const digit = { type: "USE_DIGIT", digit: 3 } as const;
    expect(resolveIntent(digit, view())).toEqual({ type: "PLACE_VALUE", cell: last, digit: 3 });
    expect(resolveIntent(digit, view({ inputMode: "note" }))).toEqual({ type: "TOGGLE_NOTE", cells: [first, last], digit: 3 });
    expect(resolveIntent(digit, view({ inputMode: "highlight" }))).toEqual({ type: "HIGHLIGHT_DIGIT", digit: 3 });
    expect(resolveIntent(digit, view({ selection: [] }))).toEqual({ type: "HIGHLIGHT_DIGIT", digit: 3 });
    expect(resolveIntent({ type: "ERASE_SELECTION" }, view())).toEqual({ type: "ERASE", cells: [first, last] });
  });

  it("déplace la sélection dans la géométrie active et préserve le mode multiple", () => {
    expect(resolveIntent({ type: "MOVE_SELECTION", direction: "arrowright", extend: true }, view())).toEqual({
      type: "SELECT_CELL", cell: last, extend: true, toggle: false,
    });
    expect(resolveIntent({ type: "MOVE_SELECTION", direction: "arrowup", extend: false }, view({ multiple: true }))).toEqual({
      type: "SELECT_CELL", cell: { row: 2, column: 5 }, extend: true, toggle: false,
    });
    expect(resolveIntent({ type: "MOVE_SELECTION", direction: "arrowleft", extend: false }, view({ selection: [] })))
      .toMatchObject({ cell: { row: 0, column: 0 }, extend: false });
    expect(resolveIntent({ type: "PICK_CELL", cell: first, extend: false }, view({ multiple: true })))
      .toMatchObject({ cell: first, extend: true });
  });

  it("bascule le chronomètre selon l’état confirmé", () => {
    expect(resolveIntent({ type: "TOGGLE_CLOCK" }, view())).toEqual({ type: "PAUSE" });
    expect(resolveIntent({ type: "TOGGLE_CLOCK" }, view({ status: "paused" }))).toEqual({ type: "RESUME" });
  });
});
