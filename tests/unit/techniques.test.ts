import { expect, it } from "vitest";
import { lessonDeduction, lessonPuzzle, mixedPositions, techniqueLessons } from "../../src/learning/techniques.ts";
import { findDeductions, type Mark } from "../../src/sudoku/logic.ts";
import { solveExact } from "../../src/sudoku/solver.ts";

it.each(techniqueLessons)("vérifie les positions et les grilles d’entraînement de $title", (lesson) => {
  const practice = lessonPuzzle(lesson.size, lesson.id, lesson.practice);
  expect(solveExact(practice, practice.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
  const practiceGrid = practice.initialGrid.map((line) => line.slice());
  const techniques = new Set<string>();
  const eliminated: Mark[] = [];
  for (let turn = 0; turn < 150; turn++) {
    const steps = findDeductions(practice, practiceGrid, eliminated);
    const next = steps.find(({ placements }) => placements.length)
      ?? steps.find(({ technique }) => lesson.situations.some((situation) => situation.technique === technique))
      ?? steps[0];
    if (!next) break;
    techniques.add(next.technique);
    for (const { row, column, digit } of next.placements) practiceGrid[row][column] = digit;
    eliminated.push(...next.eliminations);
  }
  expect(practiceGrid.flat().every(Boolean)).toBe(true);
  expect(lesson.situations.some(({ technique }) => techniques.has(technique))).toBe(true);

  for (const situation of lesson.situations) {
    for (const position of [situation.example, situation.exercise]) {
      const puzzle = lessonPuzzle(lesson.size, lesson.id, position);
      const deduction = lessonDeduction(puzzle, situation.technique);
      expect(deduction.eliminations.length).toBeGreaterThan(0);
      expect(solveExact(puzzle, puzzle.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
      for (const { row, column, digit } of deduction.eliminations) {
        const alternative = puzzle.initialGrid.map((line) => line.slice());
        alternative[row][column] = digit;
        const impossible = solveExact(puzzle, alternative, { limit: 1 });
        expect(impossible.kind === "invalid" || (impossible.kind === "searched" && impossible.count === 0)).toBe(true);
      }
    }
  }
});

it.each(mixedPositions)("contient une élimination justifiée pour la situation $technique", ({ size, digits, technique }) => {
  const puzzle = lessonPuzzle(size, "entrainement-mixte", digits);
  expect(solveExact(puzzle, puzzle.initialGrid)).toMatchObject({ kind: "searched", count: 1 });
  const deduction = lessonDeduction(puzzle, technique);
  expect(deduction.eliminations.length).toBeGreaterThan(0);
  for (const { row, column, digit } of deduction.eliminations) {
    const grid = puzzle.initialGrid.map((line) => line.slice());
    grid[row][column] = digit;
    expect(solveExact(puzzle, grid, { limit: 1 })).toMatchObject({ kind: "searched", count: 0 });
  }
});

it("retire les candidats en excès uniquement dans les cases de la paire cachée", () => {
  const puzzle = lessonPuzzle(6, "paire-cachee", "4.26..1...2.54.......1..25...4...5..");
  const deduction = findDeductions(puzzle, puzzle.initialGrid).find(({ technique, cells }) =>
    technique === "hidden_pair" && cells.every(({ row }) => row === 0));
  expect(deduction).toMatchObject({
    units: [{ kind: "row", index: 0 }],
    cells: [{ row: 0, column: 4 }, { row: 0, column: 5 }],
    eliminations: [{ row: 0, column: 4, digit: 3 }, { row: 0, column: 5, digit: 3 }],
  });
});

it("transpose le X-Wing et limite les éliminations aux unités de couverture", () => {
  const puzzle = lessonPuzzle(9, "x-wing", ".2.6..5.7......4.27......1....8.......8..52...91..73....653.1.....1.68....5.7..3.");
  for (const kind of ["row", "column"] as const) {
    const grid = kind === "row" ? puzzle.initialGrid : puzzle.initialGrid.map((line, row) =>
      line.map((_, column) => puzzle.initialGrid[column][row]));
    const targets = [[3, 1], [3, 7], [7, 1], [7, 7]].map(([row, column]) =>
      kind === "row" ? { row, column, digit: 7 } : { row: column, column: row, digit: 7 });
    const deductions = findDeductions(puzzle, grid).filter(({ technique }) => technique === "x_wing");
    expect(deductions).toContainEqual(expect.objectContaining({
      units: [{ kind, index: 4 }, { kind, index: 6 }],
      eliminations: expect.arrayContaining(targets),
    }));
    expect(deductions.find(({ units }) => units[0].kind === kind && units[0].index === 4 && units[1].index === 6)
      ?.eliminations).toHaveLength(4);
  }
});
