import { describe, expect, it } from "vitest";
import { inspectDeductions, findDeductions, validateReasoning, progressiveHint, gradePuzzle } from "../../src/sudoku/logic.ts";
import { structuralCandidates } from "../../src/sudoku/rules.ts";
import { solveExact } from "../../src/sudoku/solver.ts";
import type { Chain } from "../../src/contracts/game.ts";

const geometry = { size: 6, blockRows: 2, blockColumns: 3 };
const grid = [
  [5, 0, 2, 0, 3, 1],
  [3, 1, 0, 0, 2, 0],
  [0, 3, 0, 0, 0, 2],
  [2, 5, 1, 3, 4, 6],
  [0, 2, 5, 0, 0, 3],
  [1, 0, 3, 2, 0, 0],
];

const chain: Chain = {
  candidates: [{ row: 0, column: 3, digit: 4 }, { row: 0, column: 1, digit: 6 },
    { row: 5, column: 1, digit: 4 }, { row: 4, column: 0, digit: 6 }],
  targets: [{ row: 4, column: 3, digit: 4, effect: "eliminate" }, { row: 4, column: 3, digit: 6, effect: "eliminate" }],
};

describe("déductions déterministes du moteur logique", () => {
  it("trouve des singles et une paire distante utile, avec preuves stables", () => {
    const deductions = findDeductions(geometry, grid);
    expect(deductions).toEqual(findDeductions(geometry, grid));
    const solution = solveExact(geometry, grid);
    if (solution.kind !== "searched" || !solution.solution) throw new Error("Missing test fixture solution");
    solution.solution[0][0] = 0;
    expect(findDeductions(geometry, solution.solution)[0].technique).toBe("naked_single");
    const remote = deductions.find((item) => item.technique === "remote_pair" &&
      item.eliminations.some(({ row, column, digit }) => row === 4 && column === 3 && digit === 4));
    expect(remote).toMatchObject({ technique: "remote_pair" });
    expect(remote?.links.length).toBeGreaterThanOrEqual(3);
  });

  it("évalue la preuve indépendamment de la vérité de la conclusion", () => {
    expect(validateReasoning(geometry, grid, "remote_pair", chain)).toMatchObject({ proof: "valid", conclusion: "valid" });
    expect(validateReasoning(geometry, grid, "remote_pair", { ...chain, candidates: chain.candidates!.slice(0, 3) }))
      .toMatchObject({ proof: "invalid", conclusion: "valid" });
    expect(validateReasoning(geometry, grid, "unknown_technique", chain)).toMatchObject({ proof: "not_evaluated", conclusion: "valid" });
  });

  it("rejette une grille insoluble sans valider une conséquence par vacuité", () => {
    const conflicting = structuredClone(grid);
    conflicting[4][3] = 4;
    expect(findDeductions(geometry, conflicting)).toEqual([]);
    expect(validateReasoning(geometry, conflicting, "remote_pair", chain))
      .toMatchObject({ proof: "not_evaluated", conclusion: "inconsistent_board" });
  });

  it("révèle progressivement un indice et trace les techniques réellement utilisées", () => {
    const early = progressiveHint(findDeductions(geometry, grid)[0], 1);
    expect(early).not.toHaveProperty("placements");
    expect(early).not.toHaveProperty("eliminations");
    expect(progressiveHint(findDeductions(geometry, grid)[0], 6)).toHaveProperty("placements");
    expect(gradePuzzle(geometry, grid)).toMatchObject({ solved: true });
  });
});

it("ne supprime aucune solution compatible sur des grilles uniques ou à solutions multiples", () => {
  const multiple = grid.map((line, row) => line.map((value, column) => (row + column) % 4 === 0 ? 0 : value));
  for (const board of [grid, multiple]) {
    const deductions = findDeductions(geometry, board);
    for (const deduction of deductions) {
      const current = structuralCandidates(geometry, board);
      const constrained = (row: number, column: number, allowed: number[]) =>
        current.map((line, r) => line.map((digits, c) => r === row && c === column ? allowed : digits));
      for (const { row, column, digit } of deduction.eliminations) {
        expect(solveExact(geometry, board, { limit: 1, allowed: constrained(row, column, [digit]) }))
          .toMatchObject({ kind: "searched", count: 0 });
      }
      for (const { row, column, digit } of deduction.placements) {
        const others = current[row][column].filter((value) => value !== digit);
        expect(solveExact(geometry, board, { limit: 1, allowed: constrained(row, column, others) }))
          .toMatchObject({ kind: "searched", count: 0 });
      }
    }
  }
});


it("distingue un doublon, une case sans candidat et une contradiction globale", () => {
  const duplicate = structuredClone(grid);
  duplicate[0][1] = 5;
  expect(inspectDeductions(geometry, duplicate)).toMatchObject({ issue: "hint_conflict" });

  const blockedCell = [
    [1, 2, 3, 0, 5, 6],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 4, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];
  expect(inspectDeductions(geometry, blockedCell)).toEqual({ issue: "hint_contradiction", cell: { row: 0, column: 3 } });

  const global = structuredClone(grid);
  global[4][3] = 4;
  expect(inspectDeductions(geometry, global)).toMatchObject({ issue: "hint_contradiction" });
  expect(inspectDeductions(geometry, grid)).toHaveProperty("deductions");
});
