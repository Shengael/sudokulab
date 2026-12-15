import type { z } from "zod";
import type { createLesson } from "../contracts/learning.ts";
import { publicExercise, type Exercise } from "../sudoku/exercises.ts";

// Fixed, verified situations shared by the online catalog and the offline course.
export const defaultExercises: Exercise[] = [
  {
    id: "skyscraper-atelier-1", title: "Skyscraper · Situation 1", technique: "skyscraper",
    puzzle: {
      size: 9, blockRows: 3, blockColumns: 3, seed: "skyscraper-0", generatorVersion: 1,
      initialGrid: [
        [0, 0, 0, 2, 0, 4, 0, 0, 0],
        [2, 8, 0, 0, 0, 0, 7, 0, 0],
        [0, 0, 1, 0, 0, 0, 9, 0, 5],
        [0, 3, 7, 0, 2, 5, 0, 0, 1],
        [0, 0, 0, 8, 0, 3, 0, 0, 9],
        [0, 0, 6, 9, 0, 0, 0, 4, 0],
        [0, 2, 0, 5, 4, 7, 6, 0, 3],
        [0, 6, 3, 0, 0, 0, 0, 5, 0],
        [5, 0, 0, 3, 0, 6, 2, 0, 0],
      ],
    },
    pattern: {
      technique: "skyscraper",
      cells: [{"row":1,"column":3},{"row":7,"column":3},{"row":7,"column":6},{"row":0,"column":6}],
      explanation: "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.",
      placements: [],
      eliminations: [{"row":0,"column":4,"digit":1},{"row":1,"column":7,"digit":1}],
      links: [{"from":{"row":1,"column":3,"digit":1},"to":{"row":7,"column":3,"digit":1},"strength":"strong"},{"from":{"row":7,"column":3,"digit":1},"to":{"row":7,"column":6,"digit":1},"strength":"weak"},{"from":{"row":7,"column":6,"digit":1},"to":{"row":0,"column":6,"digit":1},"strength":"strong"}],
      units: [],
    },
  },
  {
    id: "skyscraper-atelier-2", title: "Skyscraper · Situation 2", technique: "skyscraper",
    puzzle: {
      size: 9, blockRows: 3, blockColumns: 3, seed: "skyscraper-1", generatorVersion: 1,
      initialGrid: [
        [0, 0, 0, 0, 4, 0, 0, 0, 3],
        [5, 3, 0, 0, 0, 0, 0, 6, 1],
        [0, 9, 8, 0, 1, 0, 5, 0, 7],
        [3, 4, 6, 9, 0, 5, 0, 0, 0],
        [0, 8, 7, 2, 0, 4, 6, 0, 5],
        [0, 0, 0, 1, 0, 0, 0, 0, 0],
        [0, 6, 0, 0, 9, 0, 0, 0, 0],
        [0, 5, 3, 0, 0, 1, 0, 0, 9],
        [8, 0, 0, 0, 5, 3, 0, 0, 0],
      ],
    },
    pattern: {
      technique: "skyscraper",
      cells: [{"row":3,"column":6},{"row":3,"column":7},{"row":4,"column":7},{"row":4,"column":0}],
      explanation: "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.",
      placements: [],
      eliminations: [],
      links: [{"from":{"row":3,"column":6,"digit":1},"to":{"row":3,"column":7,"digit":1},"strength":"strong"},{"from":{"row":3,"column":7,"digit":1},"to":{"row":4,"column":7,"digit":1},"strength":"weak"},{"from":{"row":4,"column":7,"digit":1},"to":{"row":4,"column":0,"digit":1},"strength":"strong"}],
      units: [],
    },
  },
  {
    id: "skyscraper-atelier-3", title: "Skyscraper · Situation 3", technique: "skyscraper",
    puzzle: {
      size: 9, blockRows: 3, blockColumns: 3, seed: "skyscraper-9", generatorVersion: 1,
      initialGrid: [
        [0, 0, 0, 0, 2, 0, 0, 4, 0],
        [8, 5, 0, 0, 3, 0, 2, 9, 0],
        [4, 7, 0, 0, 0, 1, 0, 0, 0],
        [0, 0, 7, 0, 0, 6, 0, 0, 9],
        [0, 1, 0, 0, 9, 2, 0, 3, 5],
        [0, 0, 0, 0, 0, 7, 8, 2, 6],
        [7, 8, 0, 0, 0, 3, 0, 0, 0],
        [1, 6, 5, 0, 0, 0, 0, 0, 0],
        [0, 2, 3, 0, 0, 8, 6, 0, 0],
      ],
    },
    pattern: {
      technique: "skyscraper",
      cells: [{"row":2,"column":2},{"row":2,"column":3},{"row":8,"column":3},{"row":8,"column":0}],
      explanation: "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.",
      placements: [],
      eliminations: [{"row":0,"column":0,"digit":9},{"row":6,"column":2,"digit":9}],
      links: [{"from":{"row":2,"column":2,"digit":9},"to":{"row":2,"column":3,"digit":9},"strength":"strong"},{"from":{"row":2,"column":3,"digit":9},"to":{"row":8,"column":3,"digit":9},"strength":"weak"},{"from":{"row":8,"column":3,"digit":9},"to":{"row":8,"column":0,"digit":9},"strength":"strong"}],
      units: [],
    },
  },
  {
    id: "skyscraper-atelier-4", title: "Skyscraper · Situation 4", technique: "skyscraper",
    puzzle: {
      size: 9, blockRows: 3, blockColumns: 3, seed: "skyscraper-3", generatorVersion: 1,
      initialGrid: [
        [0, 0, 0, 0, 0, 1, 5, 4, 7],
        [3, 0, 0, 0, 0, 0, 2, 0, 6],
        [0, 0, 7, 0, 0, 0, 1, 0, 0],
        [0, 0, 4, 1, 0, 5, 0, 8, 9],
        [8, 9, 0, 7, 0, 2, 0, 6, 5],
        [0, 6, 5, 0, 0, 8, 0, 0, 0],
        [9, 0, 2, 0, 0, 4, 0, 5, 0],
        [0, 0, 0, 5, 0, 0, 0, 2, 0],
        [5, 0, 0, 2, 0, 9, 0, 0, 0],
      ],
    },
    pattern: {
      technique: "skyscraper",
      cells: [{"row":3,"column":1},{"row":3,"column":0},{"row":5,"column":0},{"row":5,"column":8}],
      explanation: "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.",
      placements: [],
      eliminations: [],
      links: [{"from":{"row":3,"column":1,"digit":2},"to":{"row":3,"column":0,"digit":2},"strength":"strong"},{"from":{"row":3,"column":0,"digit":2},"to":{"row":5,"column":0,"digit":2},"strength":"weak"},{"from":{"row":5,"column":0,"digit":2},"to":{"row":5,"column":8,"digit":2},"strength":"strong"}],
      units: [],
    },
  },
  {
    id: "skyscraper-atelier-5", title: "Skyscraper · Situation 5", technique: "skyscraper",
    puzzle: {
      size: 9, blockRows: 3, blockColumns: 3, seed: "skyscraper-2", generatorVersion: 1,
      initialGrid: [
        [0, 9, 0, 7, 4, 2, 0, 0, 1],
        [5, 0, 0, 0, 9, 0, 3, 0, 0],
        [0, 4, 2, 5, 0, 0, 0, 7, 9],
        [0, 0, 0, 0, 2, 0, 1, 0, 8],
        [9, 0, 8, 0, 7, 4, 0, 0, 3],
        [0, 0, 0, 9, 6, 8, 0, 0, 0],
        [0, 0, 0, 0, 0, 7, 4, 0, 0],
        [6, 0, 0, 0, 3, 0, 0, 5, 0],
        [0, 2, 0, 8, 0, 0, 9, 0, 0],
      ],
    },
    pattern: {
      technique: "skyscraper",
      cells: [{"row":1,"column":8},{"row":1,"column":7},{"row":4,"column":7},{"row":4,"column":6}],
      explanation: "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.",
      placements: [],
      eliminations: [{"row":5,"column":8,"digit":2}],
      links: [{"from":{"row":1,"column":8,"digit":2},"to":{"row":1,"column":7,"digit":2},"strength":"strong"},{"from":{"row":1,"column":7,"digit":2},"to":{"row":4,"column":7,"digit":2},"strength":"weak"},{"from":{"row":4,"column":7,"digit":2},"to":{"row":4,"column":6,"digit":2},"strength":"strong"}],
      units: [],
    },
  },
];

export const defaultLessons: z.infer<typeof createLesson>[] = [
  {
    id: "skyscraper-lecon",
    title: "Repérer un Skyscraper",
    explanation: "Repère deux lignes où le chiffre n’a que deux positions possibles. Lorsque leurs bases partagent une colonne, au moins un sommet contient le chiffre. Une élimination est possible seulement dans une case qui voit les deux sommets et possède encore ce candidat. Le même raisonnement fonctionne en échangeant lignes et colonnes.",
    exerciseIds: defaultExercises.map(({ id }) => id),
  },
  {
    id: "skyscraper-revision",
    title: "Écarter un faux Skyscraper",
    explanation: "La forme d’un Skyscraper ne suffit pas pour barrer un chiffre. Cherche une case qui voit les deux sommets et vérifie que le chiffre y est encore candidat. S’il manque l’une de ces conditions, laisse la grille telle quelle. Compare les situations suivantes.",
    exerciseIds: ["skyscraper-atelier-2", "skyscraper-atelier-1", "skyscraper-atelier-4"],
  },
];

export const defaultCatalog = { exercises: defaultExercises.map(publicExercise), lessons: defaultLessons };
