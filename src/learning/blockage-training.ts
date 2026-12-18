import { defaultExercises } from "./catalog.ts";
import { lessonPuzzle, mixedPositions, techniqueLessons } from "./techniques.ts";
import { findDeductions, type Deduction } from "../sudoku/logic.ts";

const practicePuzzles = [
  ...mixedPositions.map(({ size, digits }, index) => lessonPuzzle(size, `blocage-mixte-${index}`, digits)),
  ...techniqueLessons.flatMap(({ id, size, practice, situations }) => [
    lessonPuzzle(size, id, practice),
    ...situations.flatMap(({ example, exercise }, index) => [
      lessonPuzzle(size, `${id}-exemple-${index}`, example),
      lessonPuzzle(size, `${id}-exercice-${index}`, exercise),
    ]),
  ]),
  ...defaultExercises.map(({ puzzle }) => puzzle),
  lessonPuzzle(6, "paire-distante", "5.2.3131..2..3...2251346.25..31.32.."),
];

export function findPracticePosition(technique: Deduction["technique"], previousGrid: number[][]) {
  const previous = previousGrid.join(";");
  for (const puzzle of practicePuzzles) {
    if (puzzle.initialGrid.join(";") === previous) continue;
    const deduction = findDeductions(puzzle, puzzle.initialGrid).find((step) => step.technique === technique);
    if (deduction) return { puzzle, deduction };
  }
  return undefined;
}
