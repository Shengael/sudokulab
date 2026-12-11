import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import type { createLesson, ExerciseAnswer, ExerciseMode } from "../contracts/learning.ts";
import type { PublicExercise } from "../sudoku/exercises.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { Grid } from "./board.tsx";
import { ReasoningOverlay } from "./reasoning.tsx";

type Mode = ExerciseMode;
type Catalog = { exercises: PublicExercise[]; lessons: z.infer<typeof createLesson>[] };
type Attempt = { attemptId: string; exercise: PublicExercise; mode: Mode; startedMs: number };
type Answer = ExerciseAnswer;
type Hint = { level: number; text: string };

export function SiteNavigation() {
  return <nav className="site-nav"><a href="/">Jouer</a><a href="/?learning=1">Apprendre</a><a href="/?progress=1">Progresser</a></nav>;
}

export function Learning() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [selected, setSelected] = useState<string | null>(new URLSearchParams(location.search).get("exercise"));
  const [lesson, setLesson] = useState<Catalog["lessons"][number] | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [lessonIndex, setLessonIndex] = useState<number | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pendingRequest = useRef<{ path: string; body: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/learning", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Catalog unavailable");
      setCatalog(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setError("Impossible de charger les exercices."); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (attempt?.mode !== "speed" || answer) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [attempt, answer]);

  async function push<T>(path: string, args: object = {}): Promise<T | null> {
    const body = JSON.stringify(args);
    const id = pendingRequest.current?.path === path && pendingRequest.current.body === body
      ? pendingRequest.current.id : crypto.randomUUID();
    pendingRequest.current = { path, body, id };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...args, commandId: id }),
      });
      if (!response.ok) throw new Error("Learning command failed");
      pendingRequest.current = null;
      return await response.json() as T;
    } catch {
      setError("L’enregistrement a échoué. Réessaie.");
      return null;
    } finally { setBusy(false); }
  }

  async function start(id: string, mode: Mode, index: number | null = null) {
    const data = await push<Omit<Attempt, "mode">>(`/api/learning/exercises/${id}/attempts`, { mode });
    if (!data) return;
    setAttempt({ ...data, mode });
    setAnswer(null);
    setHint(null);
    setNow(Date.now());
    setLessonIndex(index);
  }

  async function ask() {
    if (!attempt) return;
    const data = await push<Hint>(`/api/learning/attempts/${attempt.attemptId}/hint`);
    if (data) setHint(data);
  }
  async function respond(useful: boolean) {
    if (!attempt) return;
    const data = await push<Answer>(`/api/learning/attempts/${attempt.attemptId}/answer`, { useful });
    if (data) setAnswer(data);
  }

  const exercise = attempt?.exercise;
  const structural = exercise ? structuralCandidates(exercise.puzzle, exercise.puzzle.initialGrid) : [];
  const planned = catalog?.exercises.find((item) => item.id === selected);
  const next = lessonIndex === null ? undefined : lesson?.exerciseIds[lessonIndex + 1];
  return <main className="shell">
    <header className="masthead"><h1>Apprendre</h1><SiteNavigation /></header>
    {error && <p role="alert" className="notice">{error}</p>}
    {attempt && exercise ? <div className="workspace">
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
          <h2>Cette chaîne permet-elle une élimination ?</h2>
          {attempt.mode === "speed" && <p>Temps écoulé · {Math.floor((answer?.elapsedMs ?? Math.max(0, now - attempt.startedMs)) / 1000)} s</p>}
          {hint && <p role="status">{hint.text}</p>}
          {answer ? <div role="status">
            <h3>{answer.correct ? "Bonne réponse" : "Réponse incorrecte"}</h3>
            <p>{answer.useful ? "Le chiffre peut être éliminé des cases marquées." : "Aucune case ne réunit les deux conditions."}</p>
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
    </div> : catalog ? <div className="panel">
      <section>
        <h2>Leçons</h2>
        <div className="buttons">{catalog.lessons.map((item) => <button key={item.id} onClick={() => setLesson(item)}>{item.title}</button>)}</div>
        {lesson && <>
          <p>{lesson.explanation}</p>
          <button disabled={busy} onClick={() => void start(lesson.exerciseIds[0], "guided", 0)}>Démarrer la leçon</button>
        </>}
      </section>
      <section>
        <h2>Exercices</h2>
        <div className="buttons">{catalog.exercises.map((item) => <button aria-pressed={selected === item.id} key={item.id} onClick={() => setSelected(item.id)}>{item.title}</button>)}</div>
        {planned && <div className="buttons">
          <button disabled={busy} onClick={() => void start(planned.id, "recognition")}>Reconnaissance</button>
          <button disabled={busy} onClick={() => void start(planned.id, "autonomous")}>Autonome</button>
          <button disabled={busy} onClick={() => void start(planned.id, "speed")}>Chronométré</button>
        </div>}
      </section>
    </div> : !error && <p role="status">Chargement…</p>}
  </main>;
}
