import { describe, expect, it } from "vitest";
import { generatePuzzle } from "../../src/sudoku/generator.ts";
import { blockIndex, conflictingCells, structuralCandidates, validGeometry } from "../../src/sudoku/rules.ts";
import { solveExact } from "../../src/sudoku/solver.ts";

const geometry = { size: 6, blockRows: 2, blockColumns: 3 };
const empty = () => Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
const example = [
  [5, 0, 2, 0, 3, 1],
  [3, 1, 0, 0, 2, 0],
  [0, 3, 0, 0, 0, 2],
  [2, 5, 1, 3, 4, 6],
  [0, 2, 5, 0, 0, 3],
  [1, 0, 3, 2, 0, 0],
];

describe("grille et recherche exacte", () => {
  it("utilise la bonne géométrie pour les blocs rectangulaires", () => {
    expect(validGeometry({ size: 8, blockRows: 4, blockColumns: 2 })).toBe(true);
    expect(validGeometry({ size: 8, blockRows: 3, blockColumns: 3 })).toBe(false);
    expect(blockIndex(geometry, 1, 2)).toBe(0);
    expect(blockIndex(geometry, 1, 3)).toBe(1);
    expect(blockIndex(geometry, 2, 0)).toBe(2);
    expect(structuralCandidates(geometry, example)[0][1]).toEqual([4, 6]);
  });

  it("distingue contrainte invalide, absence de solution et solutions multiples", () => {
    const invalid = empty();
    invalid[1][0] = 4;
    invalid[0][1] = 4;
    expect(conflictingCells(geometry, invalid).size).toBe(2);
    expect(solveExact(geometry, invalid)).toEqual({ kind: "invalid" });

    const impossible = structuredClone(example);
    impossible[4][3] = 4;
    expect(conflictingCells(geometry, impossible).size).toBe(0);
    expect(solveExact(geometry, impossible)).toMatchObject({ kind: "searched", count: 0 });
    expect(solveExact(geometry, empty())).toMatchObject({ kind: "searched", count: 2 });
    expect(solveExact(geometry, example)).toMatchObject({ kind: "searched", count: 1 });
  });

  it("ne donne aucun résultat d’unicité lorsque le budget est épuisé", () => {
    expect(solveExact(geometry, empty(), { budget: { remaining: 1 } })).toEqual({ kind: "budget_exhausted" });
    expect(generatePuzzle(6, "lab", { remaining: 1 })).toBeNull();
  });
});

describe.each([6, 9] as const)("génération %i×%i", (size) => {
  it("produit une grille reproductible, incomplète et à solution unique", () => {
    for (const seed of ["lab", "sudoku", "11", "géométrie"]) {
      const puzzle = generatePuzzle(size, seed)!;
      expect(puzzle.initialGrid.flat()).toContain(0);
      expect(puzzle.initialGrid.flat().some(Boolean)).toBe(true);
      expect(generatePuzzle(size, seed)).toEqual(puzzle);
      expect(solveExact(puzzle, puzzle.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
    }
  });
});
