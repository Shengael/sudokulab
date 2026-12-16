import type { Puzzle } from "../contracts/game.ts";
import { findDeductions, techniqueName, type Deduction } from "../sudoku/logic.ts";
import { gameGeometry } from "../sudoku/sizes.ts";

type Technique = Extract<Deduction["technique"], "pointing" | "claiming" | "naked_pair" | "hidden_pair" | "x_wing" | "xy_wing">;
type LessonSize = 6 | 9;
type Situation = {
  technique: Technique;
  name: string;
  example: string;
  exercise: string;
  prompt: string;
  explanation: [string, string, string];
};

export const techniqueLessons = [
  {
    id: "candidats-verrouilles", title: "Candidats verrouillés", summary: "Relier un bloc à une ligne ou à une colonne",
    size: 6, practice: "..2..6....5.3..6...1....2..3..6....2",
    situations: [
      {
        technique: "pointing", name: "Partir du bloc",
        example: "..2..14.1......314.3..2..1.24...51..",
        exercise: ".6.2..3..4..........2..6.1.64.....13",
        prompt: "Dans le bloc 2, où le 1 peut-il aller ? Retire les candidats 1 que cela rend impossibles dans la colonne commune, en dehors du bloc.",
        explanation: [
          "Cherche les 5 possibles dans le bloc 4.",
          "Les deux places du 5 dans ce bloc, L4C4 et L4C6, appartiennent à la ligne 4.",
          "Le bloc placera son 5 sur la ligne 4. Retire le 5 de L4C1, hors du bloc.",
        ],
      },
      {
        technique: "claiming", name: "Partir d’une ligne ou d’une colonne",
        example: "32...6..6....6..455....1...524.5...3",
        exercise: ".6.23.32.46.....2...2.56513642.4.513",
        prompt: "Dans la colonne 4, où le 1 peut-il aller ? Retire les candidats 1 rendus impossibles dans le bloc commun, en dehors de la colonne.",
        explanation: [
          "Cherche les 1 possibles sur la ligne 5.",
          "Les trois places possibles du 1, de L5C1 à L5C3, se trouvent dans le bloc 5.",
          "La ligne 5 placera son 1 dans ce bloc. Retire le 1 de L6C1 et L6C3.",
        ],
      },
    ],
  },
  {
    id: "paire-nue", title: "Paire nue", summary: "Deux cases se partagent deux chiffres",
    size: 6, practice: ".5.4..1..3...3..5....6...16...3.....",
    situations: [{
      technique: "naked_pair", name: "La paire et son unité",
      example: "32......6....6..4.5....1....24.5....",
      exercise: ".6.2..3..4..........2..6.1.64.....13",
      prompt: "Repère la paire {1, 5} sur la ligne 2. Dans les autres cases de la ligne, retire les candidats de la paire qui y figurent encore.",
      explanation: [
        "Sur la ligne 2, cherche deux cases qui ont chacune les mêmes deux candidats.",
        "L2C1 et L2C2 contiennent seulement 1 et 4. Elles se partagent ces deux chiffres, dans l’un ou l’autre ordre.",
        "Retire 1 et 4 de L2C4, puis 1 de L2C5. La paire garde ses deux candidats.",
      ],
    }],
  },
  {
    id: "paire-cachee", title: "Paire cachée", summary: "Deux chiffres réservés à deux cases",
    size: 6, practice: "4..3....6...3...6....4...2.1....5...",
    situations: [{
      technique: "hidden_pair", name: "Les deux seules places",
      example: "4.26..1...2.54.......1..25...4...5..",
      exercise: ".3...25..6.16...5.3.5.....1..3....2.",
      prompt: "Dans la colonne 2, le 5 et le 6 n’ont que deux places possibles. Sélectionne les deux cases qui les accueillent.",
      explanation: [
        "Sur la ligne 1, repère toutes les cases où le 1 ou le 5 est candidat.",
        "Le 1 et le 5 ne peuvent aller qu’en L1C5 et L1C6. Il faut donc réserver ces deux cases pour ces deux chiffres.",
        "Retire le 3 des deux cases de la paire. Chacune garde le 1 et le 5.",
      ],
    }],
  },
  {
    id: "x-wing", title: "X-Wing", summary: "Un même chiffre aux quatre coins d’un rectangle",
    size: 9, practice: "78.......4....29..25...3..4..5.8..1.....3.7..8..9.7.4.....41...5.4....86...3...5.",
    situations: [{
      technique: "x_wing", name: "Les deux diagonales du rectangle",
      example: ".2.6..5.7......4.27......1....8.......8..52...91..73....653.1.....1.68....5.7..3.",
      exercise: ".........6.17..2.3...14....86....1..94.53..6...2...7...8......1.24.8.6.75........",
      prompt: "Cherche les deux places du 1 dans chacune des colonnes 2 et 5. Retire les 1 des mêmes lignes en dehors du rectangle.",
      explanation: [
        "Cherche le 7 dans les lignes 5 et 7. Dans chacune, il n’a que deux places, dans les colonnes 2 et 8.",
        "Si L5C2 vaut 7, L7C8 vaut 7. Si L5C8 vaut 7, L7C2 vaut 7. Quelle que soit la diagonale, les deux colonnes reçoivent un 7.",
        "Les colonnes 2 et 8 ont chacune leur 7 dans le rectangle. Retire le 7 des autres cases de ces deux colonnes.",
      ],
    }],
  },
  {
    id: "xy-wing", title: "XY-Wing", summary: "Un pivot, deux ailes et un candidat commun",
    size: 9, practice: ".8.6...5.961.5........4......2..69..8..7..23...7.1.8....49.........2.5...1..67..2",
    situations: [{
      technique: "xy_wing", name: "Les deux choix du pivot",
      example: "1......2.2....8...6.8..1..5.3..4....5..1...978....9.....2.....47..35.61..612...59",
      exercise: "93.761..87..2.59616..489.3.........6.....6.741.654.3.246..5..193..19.6...196...2.",
      prompt: "Pars du pivot L7C4 et des ailes L9C5 et L7C7. Retire leur candidat commun des cases qui partagent une ligne, une colonne ou un bloc avec chacune des deux ailes.",
      explanation: [
        "Le pivot L7C1 contient {3, 9}. Il voit deux ailes : {3, 4} en L9C1 et {4, 9} en L8C3.",
        "Si le pivot vaut 3, L9C1 vaut 4. S’il vaut 9, L8C3 vaut 4. Au moins une des deux ailes vaut donc 4.",
        "L8C2 partage un bloc avec les deux ailes. Tu peux y retirer le candidat 4.",
      ],
    }],
  },
] as const satisfies readonly {
  id: string; title: string; summary: string; size: LessonSize; practice: string; situations: readonly Situation[];
}[];

export type TechniqueLesson = typeof techniqueLessons[number];

export const mixedPositions = [
  { size: 6, technique: "hidden_pair", digits: "..4.......54...365.6.2...5...3..25.." },
  { size: 6, technique: "pointing", digits: "..14...24.612...1....234.6.........5" },
  { size: 9, technique: "x_wing", digits: "............28.5....1....7.8..1.........6..2..97.4.831..9.5..4....8..35..54..3..7" },
  { size: 6, technique: "naked_pair", digits: ".6.1...2.3.4246.1...1......4....2..5" },
  { size: 9, technique: "xy_wing", digits: ".21..8436.6..4...59.7.6....3..924.5......7...79.......6853....1..921..........6.3" },
] as const satisfies readonly { size: LessonSize; technique: Technique; digits: string }[];

export function lessonTechniqueName(technique: Deduction["technique"]) {
  if (technique === "pointing") return "Candidats verrouillés · du bloc vers la ligne ou la colonne";
  if (technique === "claiming") return "Candidats verrouillés · de la ligne ou de la colonne vers le bloc";
  return techniqueName(technique);
}

export function lessonPuzzle(size: LessonSize, id: string, digits: string): Puzzle {
  return {
    ...gameGeometry(size), seed: id, generatorVersion: 1,
    initialGrid: Array.from({ length: size }, (_, row) =>
      Array.from(digits.slice(row * size, (row + 1) * size), (digit) => digit === "." ? 0 : Number(digit))),
  };
}

export function lessonDeduction(puzzle: Puzzle, technique: Technique) {
  const deduction = findDeductions(puzzle, puzzle.initialGrid).find((step) => step.technique === technique);
  if (!deduction) throw new Error(`Missing course deduction: ${puzzle.seed}`);
  return deduction;
}
