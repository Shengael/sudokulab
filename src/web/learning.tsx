import { mixedPositions, techniqueLessons, type TechniqueLesson } from "../learning/techniques.ts";
import { MixedTraining, TechniqueCourse } from "./technique-lesson.tsx";
import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import type { createLesson, ExerciseAnswer, ExerciseMode } from "../contracts/learning.ts";
import type { PublicExercise } from "../sudoku/exercises.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { defaultCatalog, defaultExercises } from "../learning/catalog.ts";
import { exerciseAnswer, exerciseHint, publicExercise } from "../sudoku/exercises.ts";
import { Fundamental, fundamentals } from "./fundamentals.tsx";
import { SiteNavigation } from "./navigation.tsx";
import { savePractice } from "./local-store.ts";
import { Grid } from "./board.tsx";
import { ReasoningOverlay } from "./reasoning.tsx";

type Mode = ExerciseMode;
type Catalog = { exercises: PublicExercise[]; lessons: z.infer<typeof createLesson>[] };
type Attempt = { attemptId: string; exercise: PublicExercise; mode: Mode; startedMs: number };
type Answer = ExerciseAnswer;
type Hint = { level: number; text: string };

export function Learning() {
  const catalog = defaultCatalog;
  const [selected, setSelected] = useState<string | null>(new URLSearchParams(location.search).get("exercise"));
  const [lesson, setLesson] = useState<Catalog["lessons"][number] | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [technique, setTechnique] = useState<TechniqueLesson | null>(null);
  const [mixed, setMixed] = useState(false);
  const [fundamental, setFundamental] = useState<typeof fundamentals[number] | null>(null);
  const [libraryTab, setLibraryTab] = useState<"lessons" | "exercises">(() => selected ? "exercises" : "lessons");
  const [lessonIndex, setLessonIndex] = useState<number | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (attempt?.mode !== "speed" || answer) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [attempt, answer]);

  function start(id: string, mode: Mode, index: number | null = null) {
    const exercise = defaultExercises.find((item) => item.id === id);
    if (!exercise) return;
    const startedMs = Date.now();
    setError("");
    setAttempt({ attemptId: crypto.randomUUID(), exercise: publicExercise(exercise), mode, startedMs });
    setAnswer(null);
    setHint(null);
    setNow(startedMs);
    setLessonIndex(index);
  }

  function ask() {
    const exercise = defaultExercises.find((item) => item.id === attempt?.exercise.id);
    if (exercise) setHint(exerciseHint(exercise, Math.min(3, (hint?.level ?? 0) + 1)));
  }

  async function respond(useful: boolean) {
    const exercise = defaultExercises.find((item) => item.id === attempt?.exercise.id);
    if (!attempt || !exercise || busy) return;
    setBusy(true);
    setError("");
    const at = Date.now();
    const result = exerciseAnswer(exercise, useful, hint?.level ?? 0, Math.max(0, at - attempt.startedMs));
    try {
      await savePractice(attempt.attemptId, { ...result, exerciseId: exercise.id, mode: attempt.mode, at });
      setAnswer(result);
    } catch {
      setError("Impossible d’enregistrer la réponse sur cet appareil.");
    } finally { setBusy(false); }
  }

  const exercise = attempt?.exercise;
  const structural = useMemo(() => exercise ? structuralCandidates(exercise.puzzle, exercise.puzzle.initialGrid) : [], [exercise]);
  const planned = catalog?.exercises.find((item) => item.id === selected);
  const next = lessonIndex === null ? undefined : lesson?.exerciseIds[lessonIndex + 1];
  return <main className="shell library-shell">
    <header className="masthead"><h1>Apprendre</h1><SiteNavigation /></header>
    {error && <p role="alert" className="notice">{error}</p>}
    <div className="library-content">
      {technique ? <TechniqueCourse key={technique.id} lesson={technique} close={() => setTechnique(null)} /> :
        mixed ? <MixedTraining close={() => setMixed(false)} review={(id) => {
          setMixed(false);
          setLibraryTab("lessons");
          setTechnique(techniqueLessons.find((item) => item.id === id) ?? null);
        }} /> :
        fundamental ? <Fundamental key={fundamental.id} lesson={fundamental} close={() => setFundamental(null)} /> :
        attempt && exercise ? <div className="workspace lesson-workspace">
        <section>
          <h2>{exercise.title}</h2>
          <div className="board-shell exercise-board">
            <Grid game={{
              puzzle: exercise.puzzle,
              tiles: exercise.puzzle.initialGrid.map((line, row) => line.map((value, column) => ({
                value, notes: structural[row][column],
              }))),
              selection: [], showConflicts: false, highlight: null,
            }} play={() => {}} readOnly />
            <ReasoningOverlay game={{ puzzle: exercise.puzzle }} player={[]} teacher={[]} engine={[{ id: exercise.id, chain: {
              ...exercise.pattern,
              targets: answer?.eliminations.map((mark) => ({ ...mark, effect: "eliminate" })),
            } }]} />
          </div>
        </section>
        <aside className="panel">
          <section>
            {lessonIndex !== null && lesson && <p className="muted">Situation {lessonIndex + 1} sur {lesson.exerciseIds.length}</p>}
            <h2>Cette chaîne permet-elle une élimination ?</h2>
            {attempt.mode === "speed" && <p>Temps écoulé · {Math.floor((answer?.elapsedMs ?? Math.max(0, now - attempt.startedMs)) / 1000)} s</p>}
            {hint && <p role="status">{hint.text}</p>}
            {answer ? <div role="status">
              <h3>{answer.correct ? "Bonne réponse" : "Réponse incorrecte"}</h3>
              <p>{answer.useful ? "Les marques indiquent les candidats que tu peux retirer." : "Aucune case ne voit les deux sommets avec ce chiffre encore candidat."}</p>
              <p>{answer.explanation}</p>
            </div> : <div className="buttons">
              <button disabled={busy} onClick={() => void respond(true)}>Une élimination est possible</button>
              <button disabled={busy} onClick={() => void respond(false)}>Aucune élimination utile</button>
              {attempt.mode !== "autonomous" && (hint?.level ?? 0) < 3 &&
                <button disabled={busy} onClick={() => void ask()}>Indice suivant</button>}
            </div>}
            {answer && next && <button disabled={busy} onClick={() => void start(next, attempt.mode, (lessonIndex ?? 0) + 1)}>Situation suivante</button>}
            {answer && !next && lessonIndex !== null && <p>Leçon terminée</p>}
            <button disabled={busy} onClick={() => setAttempt(null)}>Retour aux exercices</button>
          </section>
        </aside>
      </div> : <>
        <p className="section-lead">Découvre une technique sur une grille, puis essaie-la toi-même.</p>
        <div className="mode-row library-tabs" aria-label="Contenu pédagogique">
          <button aria-pressed={libraryTab === "lessons"} onClick={() => setLibraryTab("lessons")}>Cours</button>
          <button aria-pressed={libraryTab === "exercises"} onClick={() => setLibraryTab("exercises")}>Exercices</button>
        </div>
        {libraryTab === "lessons" ? <div className="course-list">
          <section>
            <h2>Les bases</h2>
            {fundamentals.map((item) => <button className="course-row" aria-label={item.title} key={item.id} onClick={() => setFundamental(item)}>
              <strong>{item.title}</strong><span>Grille 4 × 4</span>
            </button>)}
          </section>
          <section>
            <h2>Éliminer des candidats</h2>
            {techniqueLessons.map((item) => <button className="course-row" aria-label={item.title} key={item.id} onClick={() => setTechnique(item)}>
              <strong>{item.title}</strong><span>{item.summary}</span>
            </button>)}
          </section>
          <section>
            <h2>Chaînes et éliminations</h2>
            {catalog.lessons.map((item) => <div key={item.id}>
              <button className="course-row" aria-label={item.title} aria-expanded={lesson?.id === item.id} onClick={() => setLesson(lesson?.id === item.id ? null : item)}>
                <strong>{item.title}</strong><span>{item.exerciseIds.length} situations</span>
              </button>
              {lesson?.id === item.id && <div className="course-preview">
                <p>{lesson.explanation}</p>
                <button className="primary" disabled={busy} onClick={() => void start(lesson.exerciseIds[0], "guided", 0)}>Démarrer la leçon</button>
              </div>}
            </div>)}
          </section>
        </div> : <div className="course-list">
          <section>
            <h2>Entraînement mixte</h2>
            <div className="course-preview">
              <p>{mixedPositions.length} situations pour trouver une élimination. La technique se découvre sur la grille, avec des indices à la demande.</p>
              <button className="primary" onClick={() => setMixed(true)}>Commencer l’entraînement mixte</button>
            </div>
          </section>
          <section>
            <h2>Reconnaître un Skyscraper</h2>
            {catalog.exercises.map((item) => <div key={item.id}>
              <button className="course-row" aria-label={item.title} aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? null : item.id)}>
                <strong>{item.title}</strong><span>{item.puzzle.size} × {item.puzzle.size}</span>
              </button>
              {planned?.id === item.id && <div className="buttons course-preview">
                <button disabled={busy} onClick={() => void start(planned.id, "recognition")}>Reconnaissance</button>
                <button disabled={busy} onClick={() => void start(planned.id, "autonomous")}>Autonome</button>
                <button disabled={busy} onClick={() => void start(planned.id, "speed")}>Chronométré</button>
              </div>}
            </div>)}
          </section>
        </div>}
      </>}
    </div>
  </main>;
}
