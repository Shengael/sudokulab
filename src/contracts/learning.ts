import { z } from "zod";
import { puzzleSchema, type Cell } from "./game.ts";

export const resourceId = z.string().min(1).max(120).regex(/^[a-z0-9-]+$/);
const title = z.string().trim().min(1).max(120);
const explanation = z.string().trim().min(1).max(4000);
const seed = z.string().trim().min(1).max(120);
export const createExercise = z.strictObject({
  id: z.uuid(), title, seed: seed.optional(), puzzle: puzzleSchema.optional(), useful: z.boolean(),
}).refine(({ seed, puzzle }) => !(seed && puzzle));
export const createLesson = z.strictObject({
  id: z.uuid(), title, explanation, exerciseIds: z.array(resourceId).min(1).max(30),
});
export const startAttempt = z.strictObject({
  commandId: z.uuid(), mode: z.enum(["recognition", "guided", "autonomous", "speed"]),
});
export const attemptHint = z.strictObject({ commandId: z.uuid() });
export const answerAttempt = attemptHint.extend({ useful: z.boolean() });
export const saveFeedback = z.strictObject({ id: z.uuid(), sessionId: z.uuid(), text: explanation });

export type Feedback = z.infer<typeof saveFeedback>;
export type ExerciseMode = z.infer<typeof startAttempt>["mode"];
export type ExerciseAnswer = {
  correct: boolean;
  useful: boolean;
  elapsedMs: number;
  hintLevel: number;
  eliminations: (Cell & { digit: number })[];
  explanation: string;
};
export type ExerciseResult = ExerciseAnswer & { exerciseId: string; mode: ExerciseMode; at: number };
