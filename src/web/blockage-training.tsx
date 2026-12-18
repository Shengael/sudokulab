import { useEffect, useRef, useState } from "react";
import type { Cell, Puzzle } from "../contracts/game.ts";
import type { GameView, Tile } from "../session/game.ts";
import { findPracticePosition } from "../learning/blockage-training.ts";
import { inspectDeductions, progressiveHint, type Deduction, type Mark } from "../sudoku/logic.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { symbol } from "../sudoku/sizes.ts";
import { Grid } from "./board.tsx";
import { resolveIntent } from "./intent.ts";
import { HintDetails, hintLayer, hintProblem } from "./logic.tsx";
import { ReasoningOverlay } from "./reasoning.tsx";

type Position = { puzzle: Puzzle; tiles: Tile[][]; eliminated: Mark[] };
type Move = { effect: "place" | "eliminate"; mark: Mark };
const match = (a: Mark, b: Mark) => a.row === b.row && a.column === b.column && a.digit === b.digit;
const priority: Deduction["technique"][] = [
  "naked_single", "hidden_single", "pointing", "claiming", "naked_pair", "hidden_pair",
  "skyscraper", "remote_pair", "x_wing", "xy_wing",
];

export function BlockageTraining({ state, back }: { state: GameView; back: () => void }) {
  const [practice, setPractice] = useState<ReturnType<typeof findPracticePosition>>();
  const { puzzle, tiles, verifiedEliminations } = state;
  return <section aria-labelledby="blockage-training-title">
    <button onClick={back}>Retour au journal</button>
    <TrainingStep key={practice?.puzzle.seed ?? "blocage"} practice={practice}
      position={practice ? {
        puzzle: practice.puzzle,
        tiles: practice.puzzle.initialGrid.map((line) => line.map((value) => ({ value, notes: [] }))),
        eliminated: [],
      } : { puzzle, tiles, eliminated: verifiedEliminations }}
      next={(deduction) => setPractice(findPracticePosition(deduction.technique, tiles.map((line) => line.map(({ value }) => value))))} />
  </section>;
}

function TrainingStep({ position, practice, next }: {
  position: Position;
  practice: ReturnType<typeof findPracticePosition>;
  next: (deduction: Deduction) => void;
}) {
  const { puzzle, tiles, eliminated } = position;
  const [grid] = useState(() => tiles.map((line) => line.map(({ value }) => value)));
  const [analysis] = useState(() => inspectDeductions(puzzle, grid, eliminated));
  const [candidates, setCandidates] = useState(Boolean(practice));
  const [selection, setSelection] = useState<Cell[]>([]);
  const [digit, setDigit] = useState(1);
  const [effect, setEffect] = useState<Move["effect"]>("place");
  const [level, setLevel] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [answer, setAnswer] = useState<{ deduction: Deduction; moves: Move[] }>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const deductions = "deductions" in analysis
    ? analysis.deductions.filter(({ technique }) => !practice || technique === practice.deduction.technique) : [];
  const suggestion = priority.map((technique) => deductions.find((step) => step.technique === technique)).find(Boolean);
  const shown = answer?.deduction ?? suggestion;
  const hint = shown && (level || answer) ? { level: answer ? 6 : level, details: progressiveHint(shown, answer ? 6 : level) } : null;
  const layer = hintLayer({ hint });
  const result = grid.map((line) => line.slice());
  for (const { effect, mark } of answer?.moves ?? []) {
    if (effect === "place") result[mark.row][mark.column] = mark.digit;
  }
  const structural = candidates ? structuralCandidates(puzzle, result) : null;
  const excluded = [...(candidates ? eliminated : []), ...(answer?.moves.filter((move) => move.effect === "eliminate").map(({ mark }) => mark) ?? [])];
  const boardTiles = result.map((line, row) => line.map((value, column) => ({
    value,
    notes: value ? [] : (structural?.[row][column] ?? tiles[row][column].notes)
      .filter((digit) => !excluded.some((mark) => match(mark, { row, column, digit }))),
  })));

  return <>
    <h3 id="blockage-training-title" tabIndex={-1} ref={heading}>{practice ? "Même technique, autre grille" : "S’entraîner depuis ce blocage"}</h3>
    <div className="board-shell exercise-board">
      <Grid game={{ puzzle, tiles: boardTiles, selection, highlight: null, showConflicts: true }} readOnly={!suggestion || !!answer} rovingFocus={!!suggestion && !answer}
        play={(intent) => {
          const action = resolveIntent(intent, { puzzle, selection, inputMode: "value", multiple: false, status: "running" });
          if (action.type === "SELECT_CELL") setSelection([action.cell]);
        }} />
      <ReasoningOverlay game={{ puzzle }} player={[]} teacher={[]} engine={layer ? [{ id: "training-hint", chain: layer }] : []} />
    </div>
    <label className="check"><input type="checkbox" checked={candidates} onChange={(event) => setCandidates(event.target.checked)} /> Afficher les candidats</label>
    {!suggestion ? <p role="status">{"issue" in analysis && analysis.issue ? hintProblem({ reason: analysis.issue, cell: analysis.cell }) :
      "Le moteur ne trouve aucune déduction avec les techniques disponibles."}</p> : !answer && <>
      <p>{practice ? "Trouve un coup avec la même technique." : "Choisis une case et propose un placement ou une élimination."}</p>
      <form className="buttons" onSubmit={(event) => {
        event.preventDefault();
        if (!selection[0]) return;
        const mark = { ...selection[0], digit };
        const deduction = deductions.find((step) => (effect === "place" ? step.placements : step.eliminations).some((target) => match(mark, target)));
        if (deduction) {
          setAnswer({ deduction, moves: [{ effect, mark }] });
          setFeedback("Coup validé.");
        } else setFeedback(practice ? "Cherche un coup qui utilise la technique travaillée." : "Le moteur ne valide pas ce coup avec les techniques disponibles.");
      }}>
        <label>Coup <select value={effect} onChange={(event) => setEffect(event.target.value === "place" ? "place" : "eliminate")}>
          <option value="place">Placer</option><option value="eliminate">Éliminer</option>
        </select></label>
        <label>Chiffre <select value={digit} onChange={(event) => setDigit(Number(event.target.value))}>
          {Array.from({ length: puzzle.size }, (_, index) => <option key={index} value={index + 1}>{symbol(index + 1)}</option>)}
        </select></label>
        <button disabled={!selection.length || !!grid[selection[0].row][selection[0].column]}>Vérifier le coup</button>
      </form>
      {level < 6 ? <button onClick={() => setLevel(level + 1)}>{level ? "Indice suivant" : "Demander un indice"}</button> :
        <button onClick={() => {
          setAnswer({ deduction: suggestion, moves: [
            ...suggestion.placements.map((mark) => ({ effect: "place" as const, mark })),
            ...suggestion.eliminations.map((mark) => ({ effect: "eliminate" as const, mark })),
          ] });
          setFeedback("Indice appliqué à la grille d’entraînement.");
        }}>Appliquer l’indice</button>}
    </>}
    {feedback && <p role="status">{feedback}</p>}
    {hint && <HintDetails hint={hint} />}
    {answer && !practice && <button onClick={() => next(answer.deduction)}>Essayer une autre grille</button>}
  </>;
}
