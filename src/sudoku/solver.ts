import { blockIndex, validGridShape, type Geometry } from "./rules.ts";

export type SearchBudget = { remaining: number };
export type SolveResult =
  | { kind: "invalid" | "budget_exhausted" }
  | { kind: "searched"; count: 0 | 1 | 2; solution: number[][] | null };

export function solveExact(
  geometry: Geometry,
  grid: number[][],
  { limit = 2, budget = { remaining: Number.POSITIVE_INFINITY }, order, allowed }:
  { limit?: 1 | 2; budget?: SearchBudget; order?: (digits: number[]) => number[]; allowed?: number[][][] } = {},
): SolveResult {
  if (!validGridShape(geometry, grid)) return { kind: "invalid" };
  const { size } = geometry;
  const mask = (1 << size) - 1;
  const rows = new Array<number>(size).fill(0);
  const columns = rows.slice();
  const blocks = rows.slice();
  const values = grid.map((row) => row.slice());
  const empty: [number, number, number][] = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const block = blockIndex(geometry, row, column);
      const digit = values[row][column];
      if (digit === 0) {
        empty.push([row, column, block]);
        continue;
      }
      const bit = 1 << (digit - 1);
      if ((rows[row] | columns[column] | blocks[block]) & bit) return { kind: "invalid" };
      rows[row] |= bit;
      columns[column] |= bit;
      blocks[block] |= bit;
    }
  }

  let count = 0;
  let solution: number[][] | null = null;
  let exhausted = false;
  function search(remaining: number) {
    if (budget.remaining <= 0) {
      exhausted = true;
      return;
    }
    budget.remaining--;
    if (remaining === 0) {
      count++;
      solution ??= values.map((row) => row.slice());
      return;
    }

    let bestIndex = -1;
    let choices: number[] = [];
    for (let index = 0; index < remaining; index++) {
      const [row, column, block] = empty[index];
      const allowedMask = allowed?.[row][column]?.reduce((bits, digit) => bits | (1 << (digit - 1)), 0) ?? mask;
      const available = allowedMask & ~(rows[row] | columns[column] | blocks[block]);
      if (available === 0) return;
      const digits: number[] = [];
      for (let bits = available; bits; bits &= bits - 1) {
        digits.push(32 - Math.clz32(bits & -bits));
      }
      if (bestIndex < 0 || digits.length < choices.length) {
        bestIndex = index;
        choices = digits;
      }
    }

    const lastIndex = remaining - 1;
    const [row, column, block] = empty[bestIndex];
    [empty[bestIndex], empty[lastIndex]] = [empty[lastIndex], empty[bestIndex]];
    for (const digit of order ? order(choices) : choices) {
      const bit = 1 << (digit - 1);
      values[row][column] = digit;
      rows[row] |= bit;
      columns[column] |= bit;
      blocks[block] |= bit;
      search(lastIndex);
      rows[row] ^= bit;
      columns[column] ^= bit;
      blocks[block] ^= bit;
      if (count >= limit || exhausted) break;
    }
    values[row][column] = 0;
    [empty[bestIndex], empty[lastIndex]] = [empty[lastIndex], empty[bestIndex]];
  }

  search(empty.length);
  if (exhausted) return { kind: "budget_exhausted" };
  return { kind: "searched", count: count as 0 | 1 | 2, solution };
}
