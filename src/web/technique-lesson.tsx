import { useEffect, useMemo, useRef, useState } from "react";
import type { Cell, Chain, Puzzle } from "../contracts/game.ts";
import { lessonDeduction, lessonPuzzle, lessonTechniqueName, mixedPositions, techniqueLessons, type TechniqueLesson } from "../learning/techniques.ts";
import { findDeductions, type Deduction, type Mark } from "../sudoku/logic.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { Grid } from "./board.tsx";
import { resolveIntent } from "./intent.ts";
import { savePractice, startGame } from "./local-store.ts";
import { ReasoningOverlay } from "./reasoning.tsx";

const cellLabel = ({ row, column }: Cell) => `L${row + 1}C${column + 1}`;
const markLabel = (mark: Mark) => `${cellLabel(mark)} : ${mark.digit}`;
const sameCell = (a: Cell, b: Cell) => a.row === b.row && a.column === b.column;
const sameMark = (a: Mark, b: Mark) => sameCell(a, b) && a.digit === b.digit;
const toTargets = (marks: Mark[]) => marks.map((mark) => ({ ...mark, effect: "eliminate" as const }));
const unitLabel = ({ kind, index }: NonNullable<Chain["units"]>[number]) =>
  `${{ row: "la ligne", column: "la colonne", block: "le bloc" }[kind]} ${index + 1}`;
type Situation = TechniqueLesson["situations"][number];

function patternLayer(deduction: Deduction): Chain {
  const { technique, units, cells, links, eliminations } = deduction;
  const digit = eliminations[0].digit;
  const showDigit = ["pointing", "claiming", "x_wing"].includes(technique);
  return { units, cells, links, candidates: showDigit ? cells.map((cell) => ({ ...cell, digit })) : [] };
}

function LessonBoard({ puzzle, candidates, selection = [], pick, layers = [], focusOnly = false }: {
  puzzle: Puzzle;
  candidates?: number[][][];
  selection?: Cell[];
  pick?: (cell: Cell) => void;
  layers?: { id: string; chain: Chain }[];
  focusOnly?: boolean;
}) {
  const tiles = useMemo(() => puzzle.initialGrid.map((line, row) => line.map((value, column) =>
    ({ value, notes: candidates?.[row][column] ?? [] }))), [puzzle, candidates]);
  return <div className="board-shell exercise-board">
    <Grid game={{ puzzle, tiles, selection, highlight: null, showConflicts: false }} readOnly={!pick} rovingFocus={!!pick} focusOnly={focusOnly}
      play={(intent) => {
        const action = resolveIntent(intent, { puzzle, selection, inputMode: "value", multiple: false, status: "running" });
        if (action.type === "SELECT_CELL") pick?.(action.cell);
      }} />
    <ReasoningOverlay game={{ puzzle }} player={[]} teacher={[]} engine={layers} />
  </div>;
}

function Guide({ situation, puzzle, deduction, next }: {
  situation: Situation; puzzle: Puzzle; deduction: Deduction; next: () => void;
}) {
  const [detail, setDetail] = useState(0);
  const [diagonal, setDiagonal] = useState<number | null>(null);
  const [after, setAfter] = useState(false);
  const copy = useRef<HTMLDivElement>(null);
  const candidates = useMemo(() => structuralCandidates(puzzle, puzzle.initialGrid), [puzzle]);
  const last = detail === situation.explanation.length - 1;
  const compareDiagonals = situation.technique === "x_wing" && detail === 1;
  const pattern = patternLayer(deduction);
  const chain: Chain = detail === 0
    ? { units: deduction.units, cells: deduction.units.length ? [] : deduction.cells.slice(0, 1) }
    : { ...pattern, targets: last && !after ? toTargets(deduction.eliminations) : [] };
  if (compareDiagonals && diagonal !== null) {
    chain.candidates = pattern.candidates?.filter((_, index) => diagonal === 0 ? index === 0 || index === 3 : index === 1 || index === 2);
  }
  const visibleCandidates = last && after ? candidates.map((line, row) => line.map((digits, column) =>
    digits.filter((digit) => !deduction.eliminations.some((mark) => sameMark(mark, { row, column, digit }))))) : candidates;

  function showDetail(index: number) {
    setDetail(index);
    setDiagonal(null);
    setAfter(false);
    if (copy.current) copy.current.scrollTop = 0;
  }

  return <div className="workspace lesson-workspace technique-workspace">
    <LessonBoard puzzle={puzzle} candidates={visibleCandidates} layers={[{ id: "guide", chain }]} />
    <section className="technique-instructions">
      <div className="technique-copy" ref={copy}>
        <h3>{situation.name}</h3>
        <div aria-live="polite">
          <p className="technique-step">Étape {detail + 1} sur {situation.explanation.length}</p>
          <p>{situation.explanation[detail]}</p>
        </div>
        {compareDiagonals && <div className="buttons" aria-label="Diagonales du X-Wing">
          <button aria-pressed={diagonal === 0} onClick={() => setDiagonal(0)}>Diagonale descendante</button>
          <button aria-pressed={diagonal === 1} onClick={() => setDiagonal(1)}>Diagonale montante</button>
        </div>}
        {last && <div className="buttons">
          <button onClick={() => setAfter(!after)}>{after ? "Revoir les candidats barrés" : "Voir la grille après le coup"}</button>
        </div>}
      </div>
      <div className="buttons technique-actions">
        {detail > 0 && <button aria-label="Explication précédente" onClick={() => showDetail(detail - 1)}>Précédente</button>}
        <button className="primary" aria-label={last ? undefined : "Explication suivante"}
          onClick={last ? next : () => showDetail(detail + 1)}>
          {last ? "Continuer" : "Suivante"}
        </button>
      </div>
    </section>
  </div>;
}

function Move({ situation, puzzle, deduction, alternatives, next, nextLabel = "Continuer" }: {
  situation?: Situation; puzzle: Puzzle; deduction: Deduction; alternatives?: Deduction[];
  next: () => void; nextLabel?: string;
}) {
  const [cell, setCell] = useState<Cell | null>(null);
  const [pair, setPair] = useState<Cell[]>([]);
  const [pairFound, setPairFound] = useState(false);
  const [pairError, setPairError] = useState(false);
  const [choices, setChoices] = useState<Mark[]>([]);
  const [hint, setHint] = useState(0);
  const [result, setResult] = useState<Deduction | false | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(performance.now());
  const copy = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const candidateControls = useRef<HTMLDivElement>(null);
  const candidates = useMemo(() => structuralCandidates(puzzle, puzzle.initialGrid), [puzzle]);
  const mixed = !!alternatives;
  const pickingPair = situation?.technique === "hidden_pair" && !pairFound;
  const layers: { id: string; chain: Chain }[] = [];
  const visiblePattern = result || (hint >= 2 || pairFound ? deduction : null);
  const units = deduction.units.slice(0, 1);
  const zone = units.length ? units : [{ kind: "row" as const, index: deduction.cells[0].row }];
  if (visiblePattern) layers.push({ id: "pattern", chain: patternLayer(visiblePattern) });
  else if (hint === 1) layers.push({ id: "zone", chain: { units: zone } });
  if (choices.length) layers.push({ id: "choices", chain: { color: "orange", targets: toTargets(choices) } });
  if (result || hint >= 3) layers.push({ id: "correction", chain: { targets: toTargets((result || deduction).eliminations) } });
  const selectedDigits = cell ? candidates[cell.row][cell.column] : [];

  function reveal(target: HTMLDivElement | null) {
    const pane = copy.current;
    if (!pane || !target || pane.scrollHeight <= pane.clientHeight) return;
    const bounds = pane.getBoundingClientRect();
    const area = target.getBoundingClientRect();
    if (area.top < bounds.top || area.bottom > bounds.bottom) pane.scrollTop += area.top - bounds.top;
  }

  useEffect(() => reveal(feedback.current), [hint, result, pairError]);
  useEffect(() => reveal(candidateControls.current), [cell]);

  function pickCell(cell: Cell) {
    if (!pickingPair) {
      setCell(cell);
      return;
    }
    if (!candidates[cell.row][cell.column].length) return;
    setPairError(false);
    setPair((current) => current.some((item) => sameCell(item, cell))
      ? current.filter((item) => !sameCell(item, cell))
      : [...current.slice(-1), cell]);
  }

  function checkPair() {
    const correct = pair.length === 2 && pair.every((cell) => deduction.cells.some((item) => sameCell(cell, item)));
    setPairFound(correct);
    setPairError(!correct);
  }

  function toggle(digit: number) {
    if (!cell) return;
    const mark = { ...cell, digit };
    setChoices((current) => current.some((choice) => sameMark(choice, mark))
      ? current.filter((choice) => !sameMark(choice, mark))
      : [...current, mark]);
    setResult(null);
  }

  async function check() {
    if (busy || !choices.length) return;
    const accepted = (alternatives ?? [deduction]).find((step) =>
      (mixed || choices.length === step.eliminations.length) &&
      choices.every((choice) => step.eliminations.some((mark) => sameMark(choice, mark))));
    setBusy(true);
    setError("");
    try {
      await savePractice(crypto.randomUUID(), {
        correct: !!accepted, useful: true, elapsedMs: Math.max(0, Math.round(performance.now() - started.current)), hintLevel: hint,
        eliminations: accepted?.eliminations ?? deduction.eliminations, explanation: (accepted ?? deduction).explanation,
        exerciseId: puzzle.seed, mode: mixed ? "recognition" : "guided", at: Date.now(),
      });
      setResult(accepted ?? false);
    } catch {
      setError("Impossible d’enregistrer la réponse sur cet appareil.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="workspace lesson-workspace technique-workspace">
    <LessonBoard puzzle={puzzle} candidates={candidates} selection={pickingPair ? pair : cell ? [cell] : []}
      pick={result || busy ? undefined : pickCell} layers={layers} focusOnly={pickingPair} />
    <section className="technique-instructions">
      <div className="technique-copy" ref={copy}>
        {situation && <h3>{situation.name}</h3>}
        <p>{pairFound ? "La paire est repérée. Sélectionne chacune de ses cases et marque les candidats à retirer."
          : situation?.prompt ?? "Trouve une déduction. Sélectionne une case et marque au moins un candidat que cette déduction permet de retirer."}</p>
        {!result && !pickingPair && <>
          {(cell || (situation && !pairFound)) && <p className="candidate-label">{cell ? `Candidats de ${cellLabel(cell)}`
            : "Sélectionne une case pour choisir ses candidats."}</p>}
          {!!selectedDigits.length && <div ref={candidateControls} className="buttons candidate-buttons" aria-label="Candidats de la case">
            {selectedDigits.map((digit) => <button key={digit} disabled={busy} aria-label={`Retirer ${digit}`}
              aria-pressed={!!cell && choices.some((mark) => sameMark(mark, { ...cell, digit }))}
              onClick={() => toggle(digit)}>{digit}</button>)}
          </div>}
          {cell && !selectedDigits.length && <p>Cette case est déjà remplie.</p>}
          {!!choices.length && <p className="muted">À retirer · {choices.map(markLabel).join(" · ")}</p>}
        </>}
        {(result !== null || hint > 0 || pairError) && <div className="technique-feedback" role="status" ref={feedback}>
          {result ? <p><strong>Bonne réponse{mixed ? ` · ${lessonTechniqueName(result.technique)}` : ""}.</strong> {result.explanation}</p> : <>
            {pairError && <p>Vérifie que les deux chiffres de la paire sont candidats dans chacune des deux cases.</p>}
            {result === false && <p>{mixed ? "Vérifie qu’une même déduction justifie tous les candidats marqués."
              : "Vérifie les candidats choisis et marque toutes les éliminations du motif."}</p>}
            {hint === 1 && <p>Regarde {unitLabel(zone[0])}.</p>}
            {hint >= 2 && <p><strong>{lessonTechniqueName(deduction.technique)}.</strong> Observe {deduction.cells.map(cellLabel).join(", ")}. {deduction.explanation}</p>}
            {hint >= 3 && !pickingPair && <p>Tu peux retirer {deduction.eliminations.map(markLabel).join(" · ")}.</p>}
          </>}
        </div>}
        {error && <p role="alert">{error} Réessaie de vérifier le coup.</p>}
      </div>
      <div className="buttons technique-actions">
        {result ? <button className="primary" onClick={next}>{nextLabel}</button> : <>
          <button disabled={busy || hint >= (pickingPair ? 2 : 3)} onClick={() => setHint(hint + 1)}>Afficher un indice</button>
          {pickingPair ? <button className="primary" disabled={pair.length !== 2} onClick={checkPair}>Vérifier les deux cases</button>
            : <button className="primary" disabled={busy || !choices.length} onClick={() => void check()}>Vérifier le coup</button>}
        </>}
      </div>
    </section>
  </div>;
}

function Practice({ lesson }: { lesson: TechniqueLesson }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const puzzle = useMemo(() => lessonPuzzle(lesson.size, `cours-${lesson.id}-pratique`, lesson.practice), [lesson]);

  async function play() {
    setBusy(true);
    setError("");
    try {
      await startGame(puzzle, true);
      location.assign("./");
    } catch {
      setError("Impossible de démarrer la grille sur cet appareil.");
      setBusy(false);
    }
  }

  return <div className="workspace lesson-workspace technique-workspace">
    <LessonBoard puzzle={puzzle} />
    <section className="technique-instructions">
      <p>Résous cette nouvelle grille depuis le début. Termine d’abord les placements simples, puis cherche quand la technique peut t’aider.</p>
      <button className="primary" disabled={busy} onClick={() => void play()}>Jouer la grille d’entraînement</button>
      {error && <p role="alert">{error}</p>}
    </section>
  </div>;
}

export function TechniqueCourse({ lesson, close }: { lesson: TechniqueLesson; close: () => void }) {
  const [index, setIndex] = useState(0);
  const steps = lesson.situations.length;
  const phase = index < steps ? "Exemple guidé" : index < 2 * steps ? "Un coup à jouer" : "Grille d’entraînement";
  const situation = index < 2 * steps ? lesson.situations[index % steps] : undefined;
  const title = useRef<HTMLHeadingElement>(null);
  const position = useMemo(() => {
    if (!situation) return undefined;
    const kind = index < steps ? "example" : "exercise";
    const puzzle = lessonPuzzle(lesson.size, `cours-${lesson.id}-${situation.technique}-${kind}`, situation[kind]);
    return { puzzle, deduction: lessonDeduction(puzzle, situation.technique) };
  }, [index, lesson, situation, steps]);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  const next = () => setIndex(index + 1);
  return <article className="technique-course">
    <button className="technique-back" onClick={close}>Retour aux cours</button>
    <h2>{lesson.title}</h2>
    <h3 ref={title} className="technique-phase" tabIndex={-1}>{phase}</h3>
    {situation && position
      ? index < steps
        ? <Guide key={index} situation={situation} {...position} next={next} />
        : <Move key={index} situation={situation} {...position} next={next} />
      : <Practice lesson={lesson} />}
  </article>;
}

export function MixedTraining({ close, review }: { close: () => void; review: (id: string) => void }) {
  const [index, setIndex] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const position = useMemo(() => {
    const item = mixedPositions[index];
    if (!item) return null;
    const puzzle = lessonPuzzle(item.size, `entrainement-mixte-${index + 1}`, item.digits);
    const alternatives = findDeductions(puzzle, puzzle.initialGrid).filter(({ eliminations }) => eliminations.length);
    const deduction = alternatives.find(({ technique }) => technique === item.technique);
    if (!deduction) throw new Error(`Missing training deduction: ${puzzle.seed}`);
    return { puzzle, deduction, alternatives: [deduction, ...alternatives.filter((step) => step !== deduction)] };
  }, [index]);

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  return <article className="technique-course">
    <button className="technique-back" onClick={close}>Retour aux exercices</button>
    <h2>Entraînement mixte</h2>
    <h3 ref={title} className="technique-phase" tabIndex={-1}>
      {position ? `Situation ${index + 1} sur ${mixedPositions.length}` : "Série terminée"}
    </h3>
    {position ? <Move key={index} {...position} next={() => setIndex(index + 1)}
      nextLabel={index + 1 === mixedPositions.length ? "Terminer la série" : "Situation suivante"} />
      : <section className="technique-instructions">
        <p>Le résultat de tes essais a été ajouté à l’historique de cet appareil.</p>
        <div className="buttons">
          <button className="primary" onClick={() => setIndex(0)}>Rejouer les situations</button>
        </div>
        <h3>Revoir un cours</h3>
        <div className="buttons">
          {techniqueLessons.map(({ id, title }) => <button key={id} onClick={() => review(id)}>{title}</button>)}
        </div>
      </section>}
  </article>;
}
