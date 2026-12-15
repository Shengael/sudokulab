import { generatePuzzle } from "./generator.ts";
import { skyscraperPatterns, type Deduction } from "./logic.ts";
import { solveExact } from "./solver.ts";
import { structuralCandidates } from "./rules.ts";
import type { ExerciseAnswer } from "../contracts/learning.ts";
import type { Puzzle } from "../contracts/game.ts";

export type Exercise = {
  id: string;
  title: string;
  technique: "skyscraper";
  puzzle: Puzzle;
  pattern: Deduction;
};
export type PublicExercise = Omit<Exercise, "pattern"> & { pattern: Pick<Deduction, "cells" | "links"> };

export function buildExercise(id: string, title: string, seeds: string[], useful: boolean): Exercise | null {
  for (const seed of seeds) {
    const puzzle = generatePuzzle(9, seed);
    if (!puzzle) continue;
    const exercise = exerciseFromPuzzle(id, title, puzzle, useful);
    if (exercise) return exercise;
  }
  return null;
}

export function exerciseFromPuzzle(id: string, title: string, puzzle: Puzzle, useful: boolean): Exercise | null {
  const exact = solveExact(puzzle, puzzle.initialGrid, { budget: { remaining: 150_000 } });
  if (exact.kind !== "searched" || exact.count !== 1) return null;
  const marks = structuralCandidates(puzzle, puzzle.initialGrid);
  const pattern = skyscraperPatterns(puzzle, marks, true).find(({ eliminations }) => Boolean(eliminations.length) === useful);
  return pattern ? { id, title, technique: "skyscraper", puzzle, pattern } : null;
}

export function publicExercise(exercise: Exercise): PublicExercise {
  return { ...exercise, pattern: { cells: exercise.pattern.cells, links: exercise.pattern.links } };
}

export function exerciseHint(exercise: Exercise, level: number) {
  const pattern = exercise.pattern;
  return {
    level,
    text: [
      "Observe les deux sommets, aux extrémités de la chaîne.",
      "Une cible doit voir les deux sommets par une ligne, une colonne ou un bloc.",
      "Vérifie si le chiffre de la chaîne est encore candidat dans une telle case.",
    ][level - 1],
    ...(level >= 2 ? { roofs: [pattern.cells[0], pattern.cells.at(-1)!] } : {}),
    ...(level >= 3 ? { digit: pattern.links[0].from.digit } : {}),
  };
}

export function exerciseAnswer(exercise: Exercise, guess: boolean, hintLevel: number, elapsedMs: number): ExerciseAnswer {
  const { eliminations, explanation } = exercise.pattern;
  const useful = eliminations.length > 0;
  return { correct: guess === useful, useful, elapsedMs, hintLevel, eliminations, explanation };
}
