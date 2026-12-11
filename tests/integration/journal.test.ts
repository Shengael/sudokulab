import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { archiveCommand, verifyArchive } from "../../src/session/archive.ts";
import type { Action } from "../../src/contracts/game.ts";
import { openStore } from "../../src/server/sqlite/store.ts";
import { structuralCandidates, sharesUnit } from "../../src/sudoku/rules.ts";

it("garde les anciennes parties accessibles depuis l’historique", () => {
  const store = openStore(":memory:");
  try {
    const first = store.create({ commandId: randomUUID(), seed: "premiere-partie", size: 4 });
    for (let index = 0; index < 30; index++) {
      store.create({ commandId: randomUUID(), seed: "partie-suivante", size: 4 });
    }
    expect(store.progress().sessions.at(-1)?.sessionId).toBe(first.sessionId);
  } finally { store.close(); }
});

it("ajoute un retour dans le journal et restaure les notes du point choisi", () => {
  const store = openStore(":memory:");
  try {
    const { sessionId, tiles } = store.create({ commandId: randomUUID(), seed: "journal-retour", size: 6 });
    const row = tiles.findIndex((line) => line.some(({ value }) => !value));
    const cell = { row, column: tiles[row].findIndex(({ value }) => !value) };
    const play = (action: Action) => store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: store.board(sessionId).editRevision, action });
    const marked = play({ type: "TOGGLE_NOTE", cells: [cell], digit: 6 }).state;
    const played = play({ type: "PLACE_VALUE", cell, digit: 1 }).state;
    const reverted = play({ type: "RESTORE_STATE", at: marked.sequence });
    expect(reverted.event.data).toMatchObject({ action: { type: "RESTORE_STATE", at: marked.sequence }, result: { outcome: "applied" } });
    expect(reverted.state.tiles).toEqual(marked.tiles);
    expect(reverted.state.sequence).toBe(played.sequence + 1);
    expect(store.board(sessionId, played.sequence).tiles).toEqual(played.tiles);
    expect(play({ type: "UNDO" }).state.tiles).toEqual(played.tiles);
    const archive = archiveCommand.parse({ commandId: randomUUID(), archive: store.exportSession(sessionId) });
    expect(verifyArchive(archive.archive)).toHaveLength(5);
  } finally { store.close(); }
});

it("remplit les notes au départ et annule le nettoyage avec le placement", () => {
  const store = openStore(":memory:");
  try {
    const initial = store.create({ commandId: randomUUID(), seed: "journal-notes", size: 6 });
    const play = (sessionId: string, action: Action) =>
      store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: store.board(sessionId).editRevision, action });
    play(initial.sessionId, { type: "SET_START_NOTES", enabled: true });
    play(initial.sessionId, { type: "SET_PRUNE_NOTES", enabled: true });
    const game = store.create({ commandId: randomUUID(), seed: "journal-notes", size: 6 });
    const candidates = structuralCandidates(game.puzzle, game.puzzle.initialGrid);
    expect(game.tiles.map((line) => line.map(({ notes }) => notes))).toEqual(candidates);
    const marks = candidates.flatMap((line, row) => line.flatMap((digits, column) => digits.map((digit) => ({ row, column, digit }))));
    const [first, peer] = marks.flatMap((a) => marks.filter((b) => a.digit === b.digit &&
      (a.row !== b.row || a.column !== b.column) && sharesUnit(game.puzzle, a.row, a.column, b.row, b.column))
      .map((b) => [a, b]))[0];
    const { digit, ...cell } = first;
    const result = play(game.sessionId, { type: "PLACE_VALUE", cell, digit });
    expect(result.state.tiles[peer.row][peer.column].notes).not.toContain(digit);
    expect(play(game.sessionId, { type: "UNDO" }).state.tiles).toEqual(game.tiles);
    const archive = archiveCommand.parse({ commandId: randomUUID(), archive: store.exportSession(game.sessionId) });
    expect(verifyArchive(archive.archive)).toHaveLength(3);
  } finally { store.close(); }
});
