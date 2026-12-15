import type { Difficulty, Puzzle } from "../contracts/game.ts";
import { createSolutionCounter } from "./dlx.ts";
import { seededShuffle } from "./generator.ts";
import { scoreChallenge } from "./logic.ts";
import { solveExact } from "./solver.ts";
import { gameGeometry, levels, symbol, type GameSize } from "./sizes.ts";
import { challengeThresholds, referenceGrids } from "./challenge-grids.ts";

export function fullGrid(size: GameSize, shuffle: ReturnType<typeof seededShuffle>, budget = { remaining: 20_000 }) {
  const geometry = gameGeometry(size);
  const empty = Array.from({ length: size }, () => Array<number>(size).fill(0));
  const result = solveExact(geometry, empty, { limit: 1, budget, order: shuffle });
  if (result.kind === "searched" && result.solution) return result.solution;
  const canonical = empty.map((line, row) => line.map((_, column) =>
    (column + (row % geometry.blockRows) * geometry.blockColumns + Math.floor(row / geometry.blockRows)) % size + 1));
  return permute(size, canonical, shuffle);
}

function permute(size: GameSize, grid: number[][], shuffle: ReturnType<typeof seededShuffle>) {
  function order(blockSize: number) {
    return shuffle(Array.from({ length: size / blockSize }, (_, index) => index)).flatMap((group) =>
      shuffle(Array.from({ length: blockSize }, (_, index) => group * blockSize + index)));
  }
  const { blockRows, blockColumns } = gameGeometry(size);
  const rows = order(blockRows);
  const columns = order(blockColumns);
  const digits = [0, ...shuffle(Array.from({ length: size }, (_, index) => index + 1))];
  return rows.map((row) => columns.map((col) => digits[grid[row][col]]));
}

export function puzzleFromRemoval(size: GameSize, seed: string, target: number): Puzzle {
  const geometry = gameGeometry(size);
  const shuffle = seededShuffle(seed);
  const initialGrid = fullGrid(size, shuffle);
  const dlx = size === 16 ? createSolutionCounter(geometry) : undefined;
  let given = size * size;
  for (const index of shuffle(Array.from({ length: given }, (_, index) => index))) {
    const row = Math.floor(index / size), col = index % size;
    const digit = initialGrid[row][col];
    initialGrid[row][col] = 0;
    const exact = dlx ? dlx(initialGrid) : solveExact(geometry, initialGrid, { budget: { remaining: 20_000 } });
    if ((typeof exact === "object" && exact !== null ? (exact.kind === "searched" ? exact.count : null) : exact) !== 1) {
      initialGrid[row][col] = digit;
    } else if (--given <= target) {
      break;
    }
  }
  return { ...geometry, initialGrid, seed, generatorVersion: 1 };
}

export function challengeLevel(puzzle: Puzzle): Difficulty | null {
  if (puzzle.size === 8) return null;
  const score = scoreChallenge(puzzle, puzzle.initialGrid);
  if (score === null) return null;
  const limits = challengeThresholds[puzzle.size];
  const index = limits.findIndex((limit) => score <= limit);
  return levels[index === -1 ? levels.length - 1 : index];
}

export function generateChallenge(size: GameSize, difficulty: Difficulty, seed: string): Puzzle {
  const targets = {
    4: [12, 9, 6, 4], 6: [25, 16, 12, 9], 9: [48, 36, 30, 25], 16: [175, 150, 135, 120],
  };
  if (difficulty === "easy" || difficulty === "intermediate") {
    const target = targets[size][levels.indexOf(difficulty)];
    for (let attempt = 0; attempt < 4; attempt++) {
      const grid = puzzleFromRemoval(size, attempt ? `${seed}-${attempt}` : seed, target);
      if (challengeLevel(grid) === difficulty) return { ...grid, difficulty };
    }
  }
  const shuffle = seededShuffle(seed);
  const candidates = shuffle([...referenceGrids[size][difficulty]]);
  for (const encoded of candidates) {
    const given = Array.from(encoded, (value) => value === "." ? 0 : parseInt(value, 17));
    const grid = Array.from({ length: size }, (_, row) => given.slice(row * size, (row + 1) * size));
    const puzzle = { ...gameGeometry(size), initialGrid: permute(size, grid, shuffle), difficulty, seed, generatorVersion: 1 } as const;
    if (challengeLevel(puzzle) === difficulty) return puzzle;
    const original = { ...puzzle, initialGrid: grid };
    if (challengeLevel(original) === difficulty) return original;
  }
  throw new Error("Missing verified puzzle for this level");
}

export function encodeReference(puzzle: Puzzle) {
  return puzzle.initialGrid.flat().map((digit) => digit ? symbol(digit) : ".").join("");
}
