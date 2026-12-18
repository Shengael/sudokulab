import { expect, test } from "vitest";
import { findPracticePosition } from "../../src/learning/blockage-training.ts";
import { findDeductions } from "../../src/sudoku/logic.ts";

test("propose une autre position vérifiée pour chaque technique du moteur", () => {
  for (const technique of [
    "naked_single", "hidden_single", "pointing", "claiming", "naked_pair",
    "hidden_pair", "skyscraper", "remote_pair", "x_wing", "xy_wing",
  ] as const) {
    const practice = findPracticePosition(technique, []);
    expect(practice, technique).toBeDefined();
    if (!practice) continue;
    const { puzzle, deduction } = practice;
    expect(deduction.technique).toBe(technique);
    expect(findDeductions(puzzle, puzzle.initialGrid)).toContainEqual(deduction);
    const alternative = findPracticePosition(technique, puzzle.initialGrid);
    expect(alternative, technique).toBeDefined();
    expect(alternative?.puzzle.initialGrid).not.toEqual(puzzle.initialGrid);
  }
});
