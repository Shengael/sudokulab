import { describe, expect, it } from "vitest";
import { archiveCommand, verifyArchive } from "../../src/session/archive.ts";
import { fullArchive, compactJournal } from "../../src/session/local-export.ts";
import { replay, reduceEvent, resolveAction, revisionsAfter, type GameEvent } from "../../src/session/game.ts";
import { challengeLevel, fullGrid, generateChallenge } from "../../src/sudoku/browser-generator.ts";
import { createSolutionCounter } from "../../src/sudoku/dlx.ts";
import { seededShuffle } from "../../src/sudoku/generator.ts";
import { decodeGrid, encodeGrid } from "../../src/sudoku/share-code.ts";
import { gameGeometry, gameSizes, levels } from "../../src/sudoku/sizes.ts";
import { solveExact } from "../../src/sudoku/solver.ts";
import type { Action } from "../../src/contracts/game.ts";

describe("grilles et liens autonomes", () => {
  it.each(gameSizes)("produit les quatre niveaux du format %i à solution unique", (size) => {
    const count = createSolutionCounter(gameGeometry(size));
    for (const level of levels) {
      const puzzle = generateChallenge(size, level, `verification-${size}-${level}`);
      expect(challengeLevel(puzzle)).toBe(level);
      expect(count(puzzle.initialGrid, { remaining: 250_000 })).toBe(1);
      const code = encodeGrid(puzzle);
      expect(code).toMatch(/^[a-zA-Z0-9_-]+$/);
      expect(decodeGrid(code)?.initialGrid).toEqual(puzzle.initialGrid);
      expect(decodeGrid(`${code}A`)).toBeNull();
    }
  });

  it("termine la grille pleine avec le repli déterministe quand la recherche est épuisée", () => {
    const expected = fullGrid(16, seededShuffle("repli"), { remaining: 0 });
    expect(fullGrid(16, seededShuffle("repli"), { remaining: 0 })).toEqual(expected);
    expect(solveExact(gameGeometry(16), expected)).toMatchObject({ kind: "searched", count: 1 });
  });
});

it("reconstruit un journal 16 × 16 et copie seulement les coups et commentaires utiles avec leur temps actif", () => {
  const puzzle = generateChallenge(16, "hard", "archive-16");
  const sessionId = "44a43f98-048a-4240-a172-729935e4aeab";
  const timestamp = "2026-12-15T12:00:00.000Z";
  const first: GameEvent = {
    type: "SESSION_STARTED", source: "player", schemaVersion: 1, sessionId, sequence: 1,
    timestamp, elapsedMs: 0, boardRevision: 0, editRevision: 0, eventId: crypto.randomUUID(), data: { puzzle },
  };
  const events = [first] as GameEvent[];
  let state = reduceEvent(undefined, first);
  const index = puzzle.initialGrid.flat().indexOf(0);
  const cell = { row: Math.floor(index / 16), column: index % 16 };
  function add(action: Action, elapsedMs: number) {
    const result = resolveAction(state, action, state.editRevision);
    const event: GameEvent = {
      type: "ACTION", source: "player", schemaVersion: 1, sessionId, sequence: state.sequence + 1,
      timestamp: new Date(Date.parse(timestamp) + elapsedMs).toISOString(), elapsedMs,
      eventId: crypto.randomUUID(), ...revisionsAfter(state, action, result), data: { action, result },
    };
    state = reduceEvent(state, event);
    events.push(event);
  }
  add({ type: "SELECT_CELL", cell, extend: false }, 700);
  add({ type: "ERASE", cells: [cell] }, 800);
  add({ type: "PLACE_VALUE", cell, digit: 16 }, 1_000);
  add({ type: "COMMENT", text: "Je teste G." }, 4_000);
  const archive = archiveCommand.parse({ commandId: crypto.randomUUID(), archive: fullArchive(events) }).archive;
  expect(replay(verifyArchive(archive))).toEqual(replay(events));
  const text = compactJournal(events, 4000);
  const address = `L${cell.row + 1}C${cell.column + 1}`;
  expect(text).toContain(`00:01  ${address}=G`);
  expect(text).toContain(`00:04  Commentaire [${address}] : Je teste G.`);
  expect(text.match(/\n00:/g)).toHaveLength(2);
});
