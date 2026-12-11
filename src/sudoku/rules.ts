export type Geometry = { size: number; blockRows: number; blockColumns: number };

export function validGeometry({ size, blockRows, blockColumns }: Geometry): boolean {
  return [size, blockRows, blockColumns].every((value) => Number.isInteger(value) && value > 0) &&
    size <= 9 && blockRows * blockColumns === size;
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
  return grid.map((line, row) => line.map((value, column) => {
    if (value) return [];
    const used = new Set<number>();
    for (let otherRow = 0; otherRow < geometry.size; otherRow++) {
      for (let otherColumn = 0; otherColumn < geometry.size; otherColumn++) {
        if (sharesUnit(geometry, row, column, otherRow, otherColumn)) {
          used.add(grid[otherRow][otherColumn]);
        }
      }
    }
    return Array.from({ length: geometry.size }, (_, index) => index + 1).filter((digit) => !used.has(digit));
  }));
}
