import type { Puzzle } from "../contracts/game.ts";
import { solveExact, type SearchBudget } from "./solver.ts";

export function seededShuffle(seed: string) {
  let randomState = 2166136261;
  for (const character of seed) {
    randomState = Math.imul(randomState ^ character.codePointAt(0)!, 16777619);
  }
  return function shuffle<T>(values: T[]): T[] {
    for (let index = values.length - 1; index > 0; index--) {
      randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
      const swap = Math.floor(randomState / 2 ** 32 * (index + 1));
      [values[index], values[swap]] = [values[swap], values[index]];
    }
    return values;
  };
}

export function generatePuzzle(
  size: Puzzle["size"],
  seed: string,
  budget: SearchBudget = { remaining: 150_000 },
  rows = size === 16 ? 4 : size === 9 ? 3 : 2,
  targetGivens = { 4: 6, 6: 16, 8: 27, 9: 32, 16: 140 }[size],
): Puzzle | null {
  const geometry = { size, blockRows: rows, blockColumns: size / rows };
  const shuffle = seededShuffle(seed);

  const empty = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const result = solveExact(geometry, empty, { limit: 1, budget, order: shuffle });
  if (result.kind !== "searched" || !result.solution) return null;
  const initialGrid = result.solution;
  let givens = size * size;
  for (const index of shuffle(Array.from({ length: givens }, (_, cell) => cell))) {
    const row = Math.floor(index / size);
    const column = index % size;
    const digit = initialGrid[row][column];
    initialGrid[row][column] = 0;
    const uniqueness = solveExact(geometry, initialGrid, { budget });
    if (uniqueness.kind !== "searched") return null;
    if (uniqueness.count !== 1) {
      initialGrid[row][column] = digit;
      continue;
    }
    if (--givens === targetGivens) break;
  }
  return { ...geometry, initialGrid, seed, generatorVersion: 1 };
}
