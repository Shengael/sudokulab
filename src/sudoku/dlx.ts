import { blockIndex, validGridShape, type Geometry } from "./rules.ts";

/** Exact cover. Count at most two solutions, or return null if the search is cut off. */
export function createSolutionCounter(geometry: Geometry) {
  const { size } = geometry;
  const cells = size * size;
  const headers = 1 + 4 * cells;
  const capacity = headers + 4 * size * cells;
  const left = new Int32Array(capacity);
  const right = new Int32Array(capacity);
  const up = new Int32Array(capacity);
  const down = new Int32Array(capacity);
  const column = new Int32Array(capacity);
  const counts = new Int32Array(headers);

  return function countSolutions(grid: number[][], budget = { remaining: 30_000 }): number | null {
    if (!validGridShape(geometry, grid)) return 0;
    const rows = new Uint32Array(size);
    const columns = new Uint32Array(size);
    const blocks = new Uint32Array(size);
    for (const [row, line] of grid.entries()) {
      for (const [col, digit] of line.entries()) {
        if (!digit) continue;
        const block = blockIndex(geometry, row, col);
        const bit = 1 << (digit - 1);
        if ((rows[row] | columns[col] | blocks[block]) & bit) return 0;
        rows[row] |= bit;
        columns[col] |= bit;
        blocks[block] |= bit;
      }
    }

    counts.fill(0);
    for (let i = 0; i < headers; i++) {
      left[i] = i - 1;
      right[i] = i + 1;
      up[i] = down[i] = i;
    }
    left[0] = headers - 1;
    right[headers - 1] = 0;
    let length = headers;
    for (const [row, line] of grid.entries()) {
      for (const [col, digit] of line.entries()) {
        const block = blockIndex(geometry, row, col);
        for (let d = 0; d < size; d++) {
          if (digit ? digit !== d + 1 : (rows[row] | columns[col] | blocks[block]) & (1 << d)) continue;
          const keys = [1 + row * size + col, 1 + cells + row * size + d,
            1 + 2 * cells + col * size + d, 1 + 3 * cells + block * size + d];
          const first = length;
          for (const [offset, key] of keys.entries()) {
            const node = length++;
            left[node] = first + ((offset + 3) & 3);
            right[node] = first + ((offset + 1) & 3);
            column[node] = key;
            up[node] = up[key];
            down[node] = key;
            down[up[key]] = node;
            up[key] = node;
            counts[key]++;
          }
        }
      }
    }

    function cover(key: number) {
      right[left[key]] = right[key];
      left[right[key]] = left[key];
      for (let row = down[key]; row !== key; row = down[row]) {
        for (let node = right[row]; node !== row; node = right[node]) {
          down[up[node]] = down[node];
          up[down[node]] = up[node];
          counts[column[node]]--;
        }
      }
    }
    function uncover(key: number) {
      for (let row = up[key]; row !== key; row = up[row]) {
        for (let node = left[row]; node !== row; node = left[node]) {
          counts[column[node]]++;
          down[up[node]] = node;
          up[down[node]] = node;
        }
      }
      right[left[key]] = key;
      left[right[key]] = key;
    }

    let solutions = 0;
    function search() {
      if (--budget.remaining < 0) return;
      if (!right[0]) {
        solutions++;
        return;
      }
      let key = right[0];
      for (let other = right[key]; other && counts[key] > 1; other = right[other]) {
        if (counts[other] < counts[key]) key = other;
      }
      if (!counts[key]) return;
      cover(key);
      for (let row = down[key]; row !== key; row = down[row]) {
        for (let node = right[row]; node !== row; node = right[node]) cover(column[node]);
        search();
        for (let node = left[row]; node !== row; node = left[node]) uncover(column[node]);
        if (solutions >= 2 || budget.remaining < 0) break;
      }
      uncover(key);
    }
    search();
    return budget.remaining < 0 ? null : solutions;
  };
}
