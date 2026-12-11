import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { Action } from "../../src/contracts/game.ts";
import { gameView, replay } from "../../src/session/game.ts";
import { openStore } from "../../src/server/sqlite/store.ts";
import { solveExact } from "../../src/sudoku/solver.ts";

function openGame(store: ReturnType<typeof openStore>) {
  const started = store.create({ commandId: randomUUID(), seed: "journal", size: 6 });
  const locate = (value: boolean) => {
    const index = started.puzzle.initialGrid.flat().findIndex((digit) => Boolean(digit) === value);
    return { row: Math.floor(index / 6), column: index % 6 };
  };
  return {
    id: started.sessionId,
    given: locate(true),
    empty: locate(false),
    act(action: Action) {
      return store.act(started.sessionId, {
        commandId: randomUUID(), expectedEditRevision: store.board(started.sessionId).editRevision, action,
      });
    },
  };
}

describe("journal SQLite", () => {
  const resources: (() => void)[] = [];
  afterEach(() => {
    for (const release of resources.splice(0).reverse()) release();
  });

  it("garde les sélections, réglages, refus, notes, commentaires, blocages et annulations", () => {
    const store = openStore(":memory:");
    resources.push(store.close);
    const game = openGame(store);
    const { empty, given } = game;
    game.act({ type: "SELECT_CELL", cell: empty, extend: false });
    game.act({ type: "SET_SELECTION_MODE", multiple: true });
    game.act({ type: "SELECT_CELL", cell: given, extend: true });
    game.act({ type: "HIGHLIGHT_DIGIT", digit: 4 });
    game.act({ type: "SET_INPUT_MODE", mode: "note" });
    const refused = game.act({ type: "PLACE_VALUE", cell: given, digit: 3 });
    expect(refused.event.data).toMatchObject({ result: { outcome: "rejected", reason: "given_cell" } });
    game.act({ type: "TOGGLE_NOTE", cells: [empty, empty], digit: 5 });
    const before = store.board(game.id);
    game.act({ type: "COMMENT", text: "Deux candidats possibles" });
    const marker = game.act({ type: "MARK_STUCK", text: "Je teste la colonne" });
    const placement = game.act({ type: "PLACE_VALUE", cell: empty, digit: 4 });
    expect(placement.state.tiles[empty.row][empty.column]).toEqual({ value: 4, notes: [] });
    expect(game.act({ type: "UNDO" }).state.tiles[empty.row][empty.column]).toEqual({ value: 0, notes: [5] });
    expect(game.act({ type: "REDO" }).state.tiles[empty.row][empty.column].value).toBe(4);
    game.act({ type: "UNDO" });
    game.act({ type: "TOGGLE_NOTE", cells: [empty], digit: 6 });
    expect(game.act({ type: "REDO" }).event.data).toMatchObject({ result: { outcome: "unchanged" } });

    const blockage = store.lastBlockage(game.id)!;
    expect(blockage.event).toEqual(marker.event);
    expect(blockage.state.selection).toEqual([empty, given]);
    expect(blockage.state.highlight).toBe(4);
    expect(blockage.state.tiles).toEqual(before.tiles);
    expect(blockage.state.structuralCandidates).toEqual(before.structuralCandidates);
    expect(before.boardRevision).toBe(0);
    expect(blockage.eventsThrough).toBe(marker.event.sequence);

    const data = store.exportSession(game.id);
    expect(data.events).toHaveLength(16);
    const first = store.list(game.id, { limit: 3 });
    game.act({ type: "CLEAR_SELECTION" });
    const next = store.list(game.id, { after: first.nextAfter!, through: first.through });
    expect([...first.events, ...next.events]).toEqual(data.events);
    expect(store.board(game.id, data.through)).toMatchObject(gameView(replay(data.events)));
  });

  it("déduplique une action et journalise une écriture concurrente refusée", () => {
    const store = openStore(":memory:");
    resources.push(store.close);
    const game = openGame(store);
    const command = {
      commandId: randomUUID(), expectedEditRevision: 0,
      action: { type: "TOGGLE_NOTE", cells: [game.empty], digit: 4 } as const,
    };
    const request = { ...command, action: { ...command.action, cells: [...command.action.cells] } };
    const first = store.act(game.id, request);
    expect(store.act(game.id, request).event).toEqual(first.event);
    const conflict = store.act(game.id, { ...request, commandId: randomUUID() });
    expect(conflict.event.data).toMatchObject({ result: { outcome: "rejected", reason: "stale_state" } });
    expect(conflict.state.tiles[game.empty.row][game.empty.column].notes).toEqual([4]);
    expect(conflict.event.sequence).toBe(3);
  });

  it("fige le chrono pendant la pause et reprend depuis le journal après redémarrage", () => {
    const dir = mkdtempSync(join(tmpdir(), "sudoku-store-"));
    resources.push(() => rmSync(dir, { recursive: true, force: true }));
    const dbPath = join(dir, "game.sqlite");
    let now = Date.parse("2026-12-07T09:00:00Z");
    const store = openStore(dbPath, () => now);
    const game = openGame(store);
    now += 1_500;
    game.act({ type: "PAUSE" });
    now += 8_000;
    expect(store.board(game.id).elapsedMs).toBe(1_500);
    game.act({ type: "RESUME" });
    now += 3_000;
    store.close();
    const restarted = openStore(dbPath, () => now);
    resources.push(restarted.close);
    expect(restarted.activeId()).toBe(game.id);
    expect(restarted.board(game.id).elapsedMs).toBe(4_500);
    restarted.create({ commandId: randomUUID(), size: 9 });
    expect(restarted.board(game.id).status).toBe("paused");
    expect(restarted.board(game.id).elapsedMs).toBe(4_500);
  });

  it("termine une grille valide, permet l’undo et conserve les horodatages", () => {
    const store = openStore(":memory:");
    resources.push(store.close);
    const game = openGame(store);
    const { puzzle } = store.board(game.id);
    const result = solveExact(puzzle, puzzle.initialGrid);
    if (result.kind !== "searched" || !result.solution) throw new Error("Missing test solution");
    result.solution.forEach((row, r) => row.forEach((digit, c) => {
      if (!puzzle.initialGrid[r][c]) game.act({ type: "PLACE_VALUE", digit, cell: { row: r, column: c } });
    }));
    expect(store.board(game.id)).toMatchObject({ status: "completed", timerRunning: false });
    expect(game.act({ type: "UNDO" }).state.status).toBe("paused");
    expect(game.act({ type: "REDO" }).state.status).toBe("completed");
  });

  it("restaure une sauvegarde cohérente pendant que la base source reste ouverte", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sudoku-backup-"));
    resources.push(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "live.sqlite");
    const copy = join(dir, "copy.sqlite");
    const store = openStore(path);
    resources.push(store.close);
    const game = openGame(store);
    game.act({ type: "MARK_STUCK", text: "Sauvegarde" });
    const source = new DatabaseSync(path, { readOnly: true });
    resources.push(() => source.close());
    await backup(source, copy);
    game.act({ type: "COMMENT", text: "Après sauvegarde" });
    const restored = openStore(copy);
    resources.push(restored.close);
    expect(restored.activeId()).toBe(game.id);
    expect(restored.exportSession(game.id).events).toEqual(store.list(game.id, { through: 2 }).events);
  });
});
