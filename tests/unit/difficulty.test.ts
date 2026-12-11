import { expect, it } from "vitest";
import { generateAtDifficulty } from "../../src/sudoku/difficulty.ts";
import { gradePuzzle } from "../../src/sudoku/logic.ts";
import { solveExact } from "../../src/sudoku/solver.ts";

it.each([[6, 2], [8, 2], [8, 4], [9, 3]] as const)(
  "livre des variantes difficiles distinctes en %i avec des blocs de %i lignes",
  (size, rows) => {
    const variants = new Set<string>();
    for (const seed of ["une", "deux", "trois"]) {
      const puzzle = generateAtDifficulty(size, seed, "hard", rows);
      expect(puzzle).not.toBeNull();
      if (!puzzle) return;
      expect(puzzle).toMatchObject({ difficulty: "hard", size, blockRows: rows, seed });
      expect(gradePuzzle(puzzle, puzzle.initialGrid, "intermediate").solved).toBe(false);
      expect(gradePuzzle(puzzle, puzzle.initialGrid).level).toBe("hard");
      expect(solveExact(puzzle, puzzle.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
      variants.add(JSON.stringify(puzzle.initialGrid));
    }
    expect(variants.size).toBe(3);
  },
);
