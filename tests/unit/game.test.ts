import { expect, it } from "vitest";
import type { Action } from "../../src/contracts/game.ts";
import { reduceEvent, resolveAction, revisionsAfter, type GameEvent } from "../../src/session/game.ts";

const start: GameEvent = {
  schemaVersion: 1, eventId: "start", sessionId: "game", sequence: 1,
  timestamp: "2026-12-07T09:00:00Z", elapsedMs: 0, boardRevision: 0, editRevision: 0,
  type: "SESSION_STARTED", source: "player",
  data: { puzzle: {
    size: 6, blockRows: 2, blockColumns: 3, seed: "fixture", generatorVersion: 1,
    initialGrid: Array.from({ length: 6 }, (_, row) => [row === 0 ? 1 : 0, 0, 0, 0, 0, 0]),
  } },
};

it("protège les givens et conserve les refus et gestes sans effet dans la chronologie", () => {
  const view = reduceEvent(undefined, start);
  const given = { row: 0, column: 0 };
  const blank = { row: 0, column: 1 };
  const examples = [
    [{ type: "SELECT_CELL", cell: { row: 0, column: 6 }, extend: false }, { outcome: "rejected", reason: "outside_grid" }],
    [{ type: "TOGGLE_NOTE", cells: [blank], digit: 7 }, { outcome: "rejected", reason: "outside_grid" }],
    [{ type: "ERASE", cells: [blank, given] }, { outcome: "rejected", reason: "given_cell" }],
    [{ type: "ERASE", cells: [] }, { outcome: "unchanged" }],
    [{ type: "UNDO" }, { outcome: "unchanged" }],
    [{ type: "CLEAR_SELECTION" }, { outcome: "unchanged" }],
  ] as const;
  for (const [command, expected] of examples) {
    const action = structuredClone(command) as Action;
    const result = resolveAction(view, action, 0);
    expect(result).toEqual(expected);
    const next = reduceEvent(view, {
      ...start, eventId: "action", sequence: 2, ...revisionsAfter(view, action, result),
      type: "ACTION", data: { action, result },
    });
    expect(next).toEqual({ ...view, sequence: 2 });
  }
});

it("distingue séquence, révision des notes et révision de la grille", () => {
  const view = reduceEvent(undefined, start);
  const cell = { row: 0, column: 1 };
  const selection: Action = { type: "SELECT_CELL", cell, extend: false };
  const note: Action = { type: "TOGGLE_NOTE", cells: [cell], digit: 3 };
  const digit: Action = { type: "PLACE_VALUE", cell, digit: 1 };
  expect(revisionsAfter(view, selection, resolveAction(view, selection, 0))).toEqual({ boardRevision: 0, editRevision: 0 });
  expect(revisionsAfter(view, note, resolveAction(view, note, 0))).toEqual({ boardRevision: 0, editRevision: 1 });
  expect(resolveAction(view, digit, 0)).toMatchObject({ outcome: "applied", completed: false });
  expect(revisionsAfter(view, digit, resolveAction(view, digit, 0))).toEqual({ boardRevision: 1, editRevision: 1 });
  expect(resolveAction({ ...view, status: "paused" }, digit, 0)).toEqual({ outcome: "rejected", reason: "game_paused" });
});

it("rejette un début de journal dupliqué, une séquence trouée et une session mélangée", () => {
  const state = reduceEvent(undefined, start);
  expect(() => reduceEvent(state, start)).toThrow("Invalid session start");
  const pause = { ...start, type: "ACTION", data: { action: { type: "PAUSE" }, result: { outcome: "applied" } } } as const;
  expect(() => reduceEvent(state, { ...pause, sequence: 3 })).toThrow("Unexpected event sequence");
  expect(() => reduceEvent(state, { ...pause, sequence: 2, sessionId: "another" })).toThrow("Unexpected event sequence");
});

it("journalise le repérage sans faire avancer les révisions d’édition et de grille", () => {
  let state = reduceEvent(undefined, start);
  const given = { row: 0, column: 0 };
  const blank = { row: 0, column: 1 };

  function send(action: Action) {
    const result = resolveAction(state, action, state.editRevision);
    const sequence = state.sequence + 1;
    state = reduceEvent(state, {
      ...start, eventId: `action-${sequence}`, sequence, ...revisionsAfter(state, action, result),
      type: "ACTION", data: { action, result },
    });
  }
  send({ type: "SELECT_CELL", cell: given, extend: false });
  expect(state.highlight).toBeNull();
  send({ type: "SET_AUTO_HIGHLIGHT", enabled: true });
  expect(state).toMatchObject({ autoHighlight: true, highlight: 1, boardRevision: 0, editRevision: 0 });
  send({ type: "SELECT_CELL", cell: blank, extend: false });
  expect(state.highlight).toBe(1);
  send({ type: "TOGGLE_NOTE", cells: [blank], digit: 3 });
  expect(state.highlight).toBe(3);
  send({ type: "SET_AUTO_HIGHLIGHT", enabled: false });
  expect(state).toMatchObject({ autoHighlight: false, highlight: null, boardRevision: 0, editRevision: 1 });
  expect(state.tiles[0][1].notes).toEqual([3]);
});
