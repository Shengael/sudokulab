import type { Difficulty, Puzzle } from "../contracts/game.ts";
import { generatePuzzle, seededShuffle } from "./generator.ts";
import { gradePuzzle } from "./logic.ts";

// Each entry names a generated grid whose level was verified. The same seed
// families are inexpensive to reproduce, even for the rare 6×6 hard patterns.
const references = {
  "6x2": { givens: 9, intermediate: [31, 210, 223], hard: [134, 423, 195, 38, 41, 89] },
  "8x2": { givens: 20, intermediate: [0, 41, 48], hard: [297, 365, 399, 133, 216, 239] },
  "8x4": { givens: 20, intermediate: [10, 25, 37], hard: [15, 18, 21, 29, 57, 62] },
  "9x3": { givens: 25, intermediate: [2, 3, 7], hard: [90, 259, 31, 43, 85, 95] },
} as const;

function permute(puzzle: Puzzle, shuffle: ReturnType<typeof seededShuffle>, seed: string) {
  function order(blockSize: number) {
    const blocks = Array.from({ length: puzzle.size / blockSize }, (_, index) => index);
    const offsets = Array.from({ length: blockSize }, (_, index) => index);
    return shuffle(blocks).flatMap((block) => shuffle([...offsets]).map((offset) => block * blockSize + offset));
  }
  const rows = order(puzzle.blockRows);
  const columns = order(puzzle.blockColumns);
  const digits = [0, ...shuffle(Array.from({ length: puzzle.size }, (_, index) => index + 1))];
  const initialGrid = rows.map((row) => columns.map((column) => digits[puzzle.initialGrid[row][column]]));
  return { ...puzzle, initialGrid, seed };
}

export function generateAtDifficulty(size: Puzzle["size"], seed: string, difficulty: Difficulty, rows = size === 9 ? 3 : 2): Puzzle | null {
  const budget = { remaining: 300_000 };
  if (difficulty === "easy") {
    for (let attempt = 0; attempt < 12 && budget.remaining > 0; attempt++) {
      const puzzle = generatePuzzle(size, attempt === 0 ? seed : `${seed}-${attempt}`, budget, rows);
      if (puzzle && gradePuzzle(puzzle, puzzle.initialGrid, "easy").solved) {
        return { ...puzzle, seed, difficulty };
      }
    }
    return null;
  }

  if (difficulty === "expert") return null;
  const key = `${size}x${rows}`;
  if (!Object.hasOwn(references, key)) return null;
  const catalogue = references[key as keyof typeof references];
  const shuffle = seededShuffle(seed);
  let fallback: Puzzle | null = null;
  for (const candidate of shuffle([...catalogue[difficulty]])) {
    const base = generatePuzzle(size, `niveau-${size}-${candidate}`, budget, rows, catalogue.givens);
    if (!base) continue;
    const variant = permute(base, shuffle, seed);
    if (gradePuzzle(variant, variant.initialGrid).level === difficulty) return { ...variant, difficulty };
    if (!fallback && gradePuzzle(base, base.initialGrid).level === difficulty) fallback = { ...base, seed, difficulty };
  }
  return fallback;
}
