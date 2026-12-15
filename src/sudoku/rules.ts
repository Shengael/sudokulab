export type Geometry = { size: number; blockRows: number; blockColumns: number };

export function validGeometry({ size, blockRows, blockColumns }: Geometry): boolean {
  return [size, blockRows, blockColumns].every((value) => Number.isInteger(value) && value > 0) &&
    size <= 16 && blockRows * blockColumns === size;
}

export function validGridShape(geometry: Geometry, grid: number[][]): boolean {
  const { size } = geometry;
  return validGeometry(geometry) && grid.length === size &&
    grid.every((row) => row.length === size && row.every((digit) =>
      Number.isInteger(digit) && digit >= 0 && digit <= size));
}

export function blockIndex({ size, blockRows, blockColumns }: Geometry, row: number, column: number) {
  return Math.floor(row / blockRows) * (size / blockColumns) + Math.floor(column / blockColumns);
}

export function sharesUnit(geometry: Geometry, row: number, column: number, otherRow: number, otherColumn: number) {
  return row === otherRow || column === otherColumn ||
    blockIndex(geometry, row, column) === blockIndex(geometry, otherRow, otherColumn);
}

export function conflictingCells(geometry: Geometry, grid: number[][]): Set<number> {
  const { size } = geometry;
  const conflicts = new Set<number>();
  const values = grid.flat();
  for (let index = 0; index < values.length; index++) {
    if (values[index] === 0) continue;
    for (let other = index + 1; other < values.length; other++) {
      if (values[index] === values[other] &&
          sharesUnit(geometry, Math.floor(index / size), index % size, Math.floor(other / size), other % size)) {
        conflicts.add(index);
        conflicts.add(other);
      }
    }
  }
  return conflicts;
}

export function structuralCandidates(geometry: Geometry, grid: number[][]): number[][][] {
  const { size } = geometry;
  const rows = new Uint32Array(size);
  const columns = new Uint32Array(size);
  const blocks = new Uint32Array(size);
  for (const [row, line] of grid.entries()) {
    for (const [column, value] of line.entries()) {
      if (!value) continue;
      const bit = 1 << (value - 1);
      rows[row] |= bit;
      columns[column] |= bit;
      blocks[blockIndex(geometry, row, column)] |= bit;
    }
  }
  return grid.map((line, row) => line.map((value, column) => {
    if (value) return [];
    const used = rows[row] | columns[column] | blocks[blockIndex(geometry, row, column)];
    const digits: number[] = [];
    for (let available = ((1 << size) - 1) & ~used; available; available &= available - 1) {
      digits.push(32 - Math.clz32(available & -available));
    }
    return digits;
  }));
}
