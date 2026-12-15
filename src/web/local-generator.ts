import type { Difficulty, Puzzle } from "../contracts/game.ts";
import { challengeLevel, generateChallenge } from "../sudoku/browser-generator.ts";
import { createSolutionCounter } from "../sudoku/dlx.ts";
import { solveExact } from "../sudoku/solver.ts";
import type { GameSize } from "../sudoku/sizes.ts";

export type PuzzleRequest = { type: "generate"; size: GameSize; difficulty: Difficulty; seed: string } |
  { type: "import"; puzzle: Puzzle };

self.onmessage = ({ data }: MessageEvent<PuzzleRequest>) => {
  try {
    if (data.type === "generate") {
      self.postMessage({ puzzle: generateChallenge(data.size, data.difficulty, data.seed) });
      return;
    }
    const { puzzle } = data;
    const result = puzzle.size === 16 ? createSolutionCounter(puzzle)(puzzle.initialGrid, { remaining: 250_000 }) :
      solveExact(puzzle, puzzle.initialGrid, { budget: { remaining: 250_000 } });
    const count = typeof result === "object" && result !== null ? (result.kind === "searched" ? result.count : null) : result;
    const difficulty = count === 1 ? challengeLevel(puzzle) : null;
    self.postMessage(count === 1 ? { puzzle: { ...puzzle, ...(difficulty ? { difficulty } : {}) } } : {
      error: count === null ? "Impossible de vérifier l’unicité de cette grille." : "Cette grille doit avoir exactement une solution.",
    });
  } catch {
    self.postMessage({ error: "Impossible de préparer cette grille." });
  }
};
