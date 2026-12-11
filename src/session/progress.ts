import { elapsedAt, type GameEvent, type GameState } from "./game.ts";
import type { ExerciseResult, Feedback } from "../contracts/learning.ts";

export function summarizeSession(state: GameState, journal: GameEvent[], now: number) {
  let hintTechnique: string | undefined;
  let maxHintLevel = 0;
  let blockages = 0;
  let placements = 0;
  const confirmed: Record<string, number> = Object.create(null);
  const declared: Record<string, number> = Object.create(null);
  for (const hypothesis of state.hypotheses) {
    if (hypothesis.technique) declared[hypothesis.technique] = (declared[hypothesis.technique] ?? 0) + 1;
  }
  for (const event of journal) {
    if (event.type !== "ACTION" || event.data.result.outcome !== "applied") continue;
    const { action, result } = event.data;
    const hint = result.hint;
    if (hint) {
      maxHintLevel = Math.max(maxHintLevel, hint.level);
      hintTechnique = hint.details.technique;
    }
    if (action.type === "APPLY_HINT" && hintTechnique) {
      confirmed[hintTechnique] = (confirmed[hintTechnique] ?? 0) + 1;
    }
    if (action.type === "MARK_STUCK") blockages++;
    if (action.type === "PLACE_VALUE") placements++;
  }
  return {
    sessionId: state.sessionId, sequence: state.sequence, size: state.puzzle.size,
    status: state.status, timestamp: state.timestamp, elapsedMs: state.imported ? state.elapsedMs : elapsedAt(state, now),
    imported: Boolean(state.imported), sandbox: Boolean(state.forkOf),
    maxHintLevel, blockages, placements, confirmed, declared,
  };
}

export function learningProgress(results: ExerciseResult[], feedback: Feedback[], now: number) {
  const grouped = new Map<string, ExerciseResult[]>();
  for (const result of results) {
    const attempts = grouped.get(result.exerciseId) ?? [];
    attempts.push(result);
    grouped.set(result.exerciseId, attempts);
  }
  const intervals = [0, 1, 3, 7, 14, 30];
  const review = [...grouped].map(([exerciseId, attempts]) => {
    const firstError = attempts.findIndex((entry) => !entry.correct || entry.hintLevel > 0);
    const streak = firstError < 0 ? attempts.length : firstError;
    const days = intervals[Math.min(streak, intervals.length - 1)];
    const dueAt = attempts[0].at + days * 86_400_000;
    return { exerciseId, dueAt, due: dueAt <= now, streak };
  }).sort((a, b) => a.dueAt - b.dueAt || a.exerciseId.localeCompare(b.exerciseId));
  return {
    exerciseStats: {
      attempts: results.length,
      correct: results.filter(({ correct }) => correct).length,
      unaided: results.filter(({ correct, hintLevel }) => correct && hintLevel === 0).length,
      averageMs: results.length ? Math.round(results.reduce((sum, entry) => sum + entry.elapsedMs, 0) / results.length) : null,
    },
    review,
    feedback,
    mistakes: results.filter(({ correct }) => !correct).slice(0, 20),
    exerciseHistory: results.slice(0, 30),
  };
}
