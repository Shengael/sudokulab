import { useState } from "react";
import type { Puzzle } from "../contracts/game.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { Grid } from "./board.tsx";
import { ReasoningOverlay } from "./reasoning.tsx";

const geometry = { size: 4, blockRows: 2, blockColumns: 2, generatorVersion: 1 } as const;

export const fundamentals = [
  {
    id: "candidat-unique",
    title: "Trouver le seul chiffre possible",
    explanation: "Un candidat est un chiffre encore possible dans une case. Écarte ceux déjà présents dans sa ligne, sa colonne ou son bloc. Si un seul candidat reste, tu peux le placer.",
    puzzle: {
      ...geometry, seed: "candidat-unique",
      initialGrid: [[1, 0, 3, 0], [3, 4, 0, 0], [0, 1, 4, 0], [0, 0, 0, 1]],
    } satisfies Puzzle,
    target: { row: 0, column: 1 },
    hint: "La ligne écarte 1 et 3. Le bloc écarte 4. Il reste 2.",
  },
  {
    id: "position-unique",
    title: "Trouver la seule place d’un chiffre",
    explanation: "Prends un chiffre qui manque dans une ligne. Regarde où ses colonnes et ses blocs lui interdisent d’aller. S’il ne reste qu’une place, le chiffre va dans cette case, même si d’autres chiffres y sont candidats.",
    puzzle: {
      ...geometry, seed: "position-unique",
      initialGrid: [[0, 0, 3, 4], [0, 4, 0, 1], [1, 0, 0, 0], [4, 0, 0, 2]],
    } satisfies Puzzle,
    target: { row: 0, column: 1 },
    hint: "Dans la ligne surlignée, L1C3 et L1C4 sont remplies. Le 1 de L3C1 bloque L1C1. Il reste L1C2, même si le 2 y est aussi candidat.",
  },
];

export function Fundamental({ lesson, close }: { lesson: typeof fundamentals[number]; close: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const position = lesson.id === "position-unique";
  const { puzzle, target } = lesson;
  const candidates = structuralCandidates(puzzle, puzzle.initialGrid);
  const digit = 1;
  const correct = picked !== null && (position ? candidates[0][picked - 1].includes(digit) :
    candidates[target.row][target.column].includes(picked));
  return <div className="workspace lesson-workspace">
    <section>
      <h2>{lesson.title}</h2>
      <div className="board-shell exercise-board">
        <Grid game={{
          puzzle,
          tiles: puzzle.initialGrid.map((line) => line.map((value) => ({ value, notes: [] }))),
          selection: position && !correct ? [] : [target], showConflicts: false, highlight: null,
        }} play={() => {}} readOnly />
        {position && <ReasoningOverlay game={{ puzzle }} player={[]} teacher={[]}
          engine={[{ id: "ligne-d-exemple", chain: { units: [{ kind: "row", index: 0 }] } }]} />}
      </div>
    </section>
    <aside className="panel">
      <section>
        <p>{lesson.explanation}</p>
        <h3>{position ? "Dans quelle colonne de la ligne surlignée peux-tu placer le 1 ?" : "Quel chiffre va dans la case L1C2 ?"}</h3>
        <div className="buttons">{[1, 2, 3, 4].map((choice) =>
          <button key={choice} aria-pressed={choice === picked} onClick={() => setPicked(choice)}>{position ? `Colonne ${choice}` : choice}</button>)}</div>
        {picked !== null && <p role="status">{correct ? `Bonne réponse. ${lesson.hint}` : "Essaie encore. Vérifie la ligne, les colonnes et les blocs."}</p>}
        <button onClick={close}>Retour aux cours</button>
      </section>
    </aside>
  </div>;
}
