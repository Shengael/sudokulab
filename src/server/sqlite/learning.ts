import type { DatabaseSync } from "node:sqlite";
import type { z } from "zod";
import type { answerAttempt, createExercise, createLesson, ExerciseAnswer, ExerciseMode, ExerciseResult, Feedback, startAttempt } from "../../contracts/learning.ts";
import { buildExercise, exerciseFromPuzzle, exerciseHint, publicExercise, type Exercise } from "../../sudoku/exercises.ts";
import { GameError } from "../errors.ts";

type Lesson = z.infer<typeof createLesson>;
type Attempt = { id: string; exercise_id: string; started_ms: number; mode: ExerciseMode };
type Hint = ReturnType<typeof exerciseHint>;

export function openLearning(db: DatabaseSync, transaction: <T>(work: () => T) => T, clock: () => number) {
  const get = db.prepare("SELECT kind, document FROM learning_items WHERE id = ?");
  const items = db.prepare("SELECT document FROM learning_items WHERE kind = ? ORDER BY created_ms, id");
  const insert = db.prepare("INSERT INTO learning_items VALUES (?, ?, ?, ?)");
  const findAttempt = db.prepare("SELECT * FROM exercise_attempts WHERE id = ?");
  const addAttempt = db.prepare("INSERT INTO exercise_attempts VALUES (?, ?, ?, ?)");
  const findEvent = db.prepare("SELECT request, document FROM attempt_events WHERE command_id = ?");
  const attemptEvents = db.prepare("SELECT type FROM attempt_events WHERE attempt_id = ? ORDER BY sequence");
  const addEvent = db.prepare("INSERT INTO attempt_events VALUES (?, ?, ?, ?, ?, ?, ?)");

  function load<T>(id: string, kind: string): T {
    const row = get.get(id);
    if (!row || row.kind !== kind) throw new GameError("learning_item_not_found", 404, "Ressource introuvable.");
    return JSON.parse(row.document as string) as T;
  }
  function all<T>(kind: string) {
    return items.all(kind).map(({ document }) => JSON.parse(document as string) as T);
  }
  function save<T extends { id: string }>(kind: string, item: T) {
    const existing = get.get(item.id);
    const document = JSON.stringify(item);
    if (!existing) insert.run(item.id, kind, document, clock());
    else if (existing.kind !== kind || existing.document !== document) {
      throw new GameError("learning_id_reused", 409, "Cet identifiant désigne déjà une autre ressource.");
    }
    return item;
  }
  const builtins = [
    { id: "skyscraper-atelier-1", seed: "skyscraper-0", useful: true },
    { id: "skyscraper-atelier-2", seed: "skyscraper-1", useful: false },
    { id: "skyscraper-atelier-3", seed: "skyscraper-9", useful: true },
    { id: "skyscraper-atelier-4", seed: "skyscraper-3", useful: false },
    { id: "skyscraper-atelier-5", seed: "skyscraper-2", useful: true },
  ];
  transaction(() => {
    for (const [index, fixture] of builtins.entries()) {
      if (get.get(fixture.id)) continue;
      const exercise = buildExercise(fixture.id, `Skyscraper · Situation ${index + 1}`, [fixture.seed], fixture.useful);
      if (!exercise) throw new Error(`Invalid exercise fixture: ${fixture.id}`);
      save("exercise", exercise);
    }
    if (!get.get("skyscraper-lecon")) save("lesson", {
      id: "skyscraper-lecon",
      title: "Repérer un Skyscraper",
      explanation: "Repère deux lignes où le chiffre n’a que deux positions possibles. Lorsque leurs bases partagent une colonne, au moins un sommet contient le chiffre. Une élimination est possible seulement dans une case qui voit les deux sommets et possède encore ce candidat. Le même raisonnement fonctionne en échangeant lignes et colonnes.",
      exerciseIds: builtins.map(({ id }) => id),
    });
  });

  function catalog() {
    return { exercises: all<Exercise>("exercise").map(publicExercise), lessons: all<Lesson>("lesson") };
  }
  function attempt(id: string) {
    const row = findAttempt.get(id) as Attempt | undefined;
    if (!row) throw new GameError("attempt_not_found", 404, "Tentative introuvable.");
    return row;
  }
  function change(
    id: string, type: "hint" | "answer", command: { commandId: string; useful?: boolean },
  ): Hint | ExerciseAnswer {
    return transaction(() => {
      const request = JSON.stringify({ id, type, ...command });
      const previous = findEvent.get(command.commandId);
      if (previous) {
        if (previous.request !== request) throw new GameError("command_id_reused", 409, "Commande déjà utilisée.");
        return JSON.parse(previous.document as string) as Hint | ExerciseAnswer;
      }
      const current = attempt(id);
      const journal = attemptEvents.all(id);
      if (journal.some((event) => event.type === "answer")) throw new GameError("attempt_completed", 409, "Tentative terminée.");
      const exercise = load<Exercise>(current.exercise_id, "exercise");
      const level = Math.min(3, journal.length);
      const useful = exercise.pattern.eliminations.length > 0;
      const elapsedMs = Math.max(0, clock() - current.started_ms);
      const result = type === "hint" ? exerciseHint(exercise, Math.min(3, level + 1)) : {
        correct: command.useful === useful, useful, elapsedMs, hintLevel: level,
        eliminations: exercise.pattern.eliminations, explanation: exercise.pattern.explanation,
      } satisfies ExerciseAnswer;
      addEvent.run(id, journal.length + 1, command.commandId, request, type, JSON.stringify(result), clock());
      return result;
    });
  }

  return {
    catalog,
    createExercise(command: z.infer<typeof createExercise>) {
      const seeds = command.seed ? [command.seed] : Array.from({ length: 48 }, (_, index) => `${command.id}-${index}`);
      const result = command.puzzle ? exerciseFromPuzzle(command.id, command.title, command.puzzle, command.useful) :
        buildExercise(command.id, command.title, seeds, command.useful);
      if (!result) throw new GameError("exercise_unavailable", 422, "Aucune situation vérifiée ne correspond à cette demande.");
      return transaction(() => publicExercise(save("exercise", result)));
    },
    createLesson(lesson: Lesson) {
      return transaction(() => {
        lesson.exerciseIds.forEach((id) => load(id, "exercise"));
        return save("lesson", lesson);
      });
    },
    start(exerciseId: string, args: z.infer<typeof startAttempt>) {
      return transaction(() => {
        const exercise = load<Exercise>(exerciseId, "exercise");
        const previous = findAttempt.get(args.commandId) as Attempt | undefined;
        if (previous && (previous.exercise_id !== exerciseId || previous.mode !== args.mode)) {
          throw new GameError("command_id_reused", 409, "Commande déjà utilisée.");
        }
        const now = previous?.started_ms ?? clock();
        if (!previous) addAttempt.run(args.commandId, exerciseId, args.mode, now);
        return { attemptId: args.commandId, exercise: publicExercise(exercise), startedMs: now };
      });
    },
    hint: (id: string, command: { commandId: string }) => change(id, "hint", command) as Hint,
    answer: (id: string, command: z.infer<typeof answerAttempt>) => change(id, "answer", command) as ExerciseAnswer,
    feedback: () => all<Feedback>("feedback"),
    saveFeedback: (feedback: Feedback) => transaction(() => save("feedback", feedback)),
    results(): ExerciseResult[] {
      const rows = db.prepare(`
        SELECT a.exercise_id, a.mode, e.document, e.created_ms
        FROM exercise_attempts a JOIN attempt_events e ON a.id = e.attempt_id
        WHERE e.type = 'answer' ORDER BY e.created_ms DESC, e.rowid DESC
      `).all();
      return rows.map(({ exercise_id, mode, document, created_ms }) => ({
        exerciseId: exercise_id as string, mode: mode as Attempt["mode"],
        at: created_ms as number, ...(JSON.parse(document as string) as ExerciseAnswer),
      }));
    },
  };
}

