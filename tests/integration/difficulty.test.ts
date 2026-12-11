import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";
import { gradePuzzle } from "../../src/sudoku/logic.ts";
import { solveExact } from "../../src/sudoku/solver.ts";

it.each(["easy", "intermediate", "hard"] as const)("livre et conserve le niveau demandé : %s", async (difficulty) => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    const start = () => app.inject({
      method: "POST", url: "/api/sessions", payload: {
        commandId: randomUUID(), seed: "difficulty-test", size: 9, difficulty,
      },
    });
    const first = await start();
    expect(first.statusCode).toBe(201);
    const { state } = first.json();
    const puzzle = state.puzzle;
    expect(puzzle.difficulty).toBe(difficulty);
    expect(solveExact(puzzle, puzzle.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
    expect(gradePuzzle(puzzle, puzzle.initialGrid)).toMatchObject({ solved: true, level: difficulty });
    if (difficulty === "hard") {
      const simpler = gradePuzzle(puzzle, puzzle.initialGrid, "intermediate");
      expect(simpler.solved).toBe(false);
    }
    const second = await start();
    expect(second.json().state.puzzle).toEqual(puzzle);
    expect(store.exportSession(state.sessionId).puzzle).toEqual(puzzle);
  } finally { await app.close(); }
});

it("garde les grilles historiques sans niveau et ne leur attribue pas une difficulté a posteriori", async () => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    const game = store.create({ commandId: randomUUID(), seed: "ancien-format", size: 6 });
    expect(game.puzzle).not.toHaveProperty("difficulty");
  } finally { await app.close(); }
});
