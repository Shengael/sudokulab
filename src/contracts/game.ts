import { z } from "zod";

export const digit = z.number().int().min(1).max(16);
export const size = z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(9), z.literal(16)]);
const cellIndex = z.number().int().min(0).max(15);
export const cell = z.strictObject({ row: cellIndex, column: cellIndex });
export type Cell = z.infer<typeof cell>;

export const difficultySchema = z.enum(["easy", "intermediate", "hard", "expert"]);
export type Difficulty = z.infer<typeof difficultySchema>;

export const puzzleSchema = z.strictObject({
  size,
  blockRows: z.number().int().positive(),
  blockColumns: z.number().int().positive(),
  initialGrid: z.array(z.array(z.number().int().min(0).max(16))),
  seed: z.string().min(1).max(120),
  generatorVersion: z.literal(1),
  difficulty: difficultySchema.optional(),
});
export type Puzzle = z.infer<typeof puzzleSchema>;

const targets = z.array(cell).max(256);
const comment = z.string().trim().min(1).max(2000);
export const sequence = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const candidate = cell.extend({ digit });
const link = z.strictObject({
  from: candidate, to: candidate, strength: z.enum(["strong", "weak", "arrow"]),
});
export const chainSchema = z.strictObject({
  candidates: z.array(candidate).max(256).optional(),
  cells: z.array(cell).max(256).optional(),
  links: z.array(link).max(256).optional(),
  units: z.array(z.strictObject({ kind: z.enum(["row", "column", "block"]), index: cellIndex })).max(48).optional(),
  targets: z.array(candidate.extend({ effect: z.enum(["place", "eliminate"]) })).max(256).optional(),
  color: z.enum(["green", "purple", "orange", "blue"]).optional(),
});
export const hintFailureSchema = z.enum(["hint_unavailable", "hint_conflict", "hint_contradiction", "hint_search_limit"]);
export type HintFailure = z.infer<typeof hintFailureSchema>;
export type Chain = z.infer<typeof chainSchema>;
const hypothesisDetails = {
  comment: comment.optional(), technique: z.string().trim().min(1).max(80).optional(),
  confidence: z.enum(["uncertain", "probable", "certain"]).optional(),
};
const annotationFields = {
  annotationId: z.uuid(), expectedBoardRevision: sequence, chain: chainSchema.nullable(), comment: comment.optional(),
};
export const annotationCommand = z.strictObject({ commandId: z.uuid(), ...annotationFields });

export const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("SELECT_CELL"), cell, extend: z.boolean(), toggle: z.boolean().optional() }),
  z.strictObject({ type: z.literal("CLEAR_SELECTION") }),
  z.strictObject({ type: z.literal("HIGHLIGHT_DIGIT"), digit }),
  z.strictObject({ type: z.literal("SET_AUTO_HIGHLIGHT"), enabled: z.boolean() }),
  z.strictObject({ type: z.literal("SET_INPUT_MODE"), mode: z.enum(["value", "note", "highlight"]) }),
  z.strictObject({ type: z.literal("SET_SELECTION_MODE"), multiple: z.boolean() }),
  z.strictObject({ type: z.literal("SET_CONFLICTS"), enabled: z.boolean() }),
  z.strictObject({ type: z.literal("SET_START_NOTES"), enabled: z.boolean() }),
  z.strictObject({ type: z.literal("SET_PRUNE_NOTES"), enabled: z.boolean() }),
  z.strictObject({ type: z.literal("RESTORE_STATE"), at: sequence.min(1) }),
  z.strictObject({ type: z.literal("PLACE_VALUE"), cell, digit }),
  z.strictObject({ type: z.literal("TOGGLE_NOTE"), cells: targets, digit }),
  z.strictObject({ type: z.literal("ERASE"), cells: targets }),
  z.strictObject({ type: z.literal("REQUEST_HINT") }),
  z.strictObject({ type: z.literal("APPLY_HINT") }),
  z.strictObject({ type: z.literal("UNDO") }),
  z.strictObject({ type: z.literal("REDO") }),
  z.strictObject({ type: z.literal("PAUSE") }),
  z.strictObject({ type: z.literal("RESUME") }),
  z.strictObject({ type: z.literal("COMMENT"), text: comment }),
  z.strictObject({ type: z.literal("MARK_STUCK"), text: comment.optional() }),
  z.strictObject({
    type: z.literal("SAVE_HYPOTHESIS"), hypothesisId: z.uuid(), expectedBoardRevision: sequence, chain: chainSchema,
    ...hypothesisDetails,
  }),
  z.strictObject({ type: z.literal("ABANDON_HYPOTHESIS"), hypothesisId: z.uuid(), ...hypothesisDetails }),
  z.strictObject({ type: z.literal("APPLY_HYPOTHESIS"), hypothesisId: z.uuid(), expectedBoardRevision: sequence, ...hypothesisDetails }),
  z.strictObject({ type: z.literal("SET_ANNOTATION"), ...annotationFields }),
]);
export type Action = z.infer<typeof actionSchema>;

export const sessionId = z.uuid();
export const commandSchema = z.strictObject({
  commandId: z.uuid(),
  expectedEditRevision: sequence,
  action: actionSchema,
});
export const newSessionSchema = z.strictObject({
  commandId: z.uuid(),
  size: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(9)]),
  seed: z.string().trim().min(1).max(120).optional(),
  blockRows: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  profile: z.literal("logic_challenge").optional(),
  difficulty: z.enum(["easy", "intermediate", "hard"]).optional(),
  startNotes: z.boolean().optional(),
}).refine(({ size, blockRows, profile, difficulty }) =>
  (!profile || (size === 9 && !difficulty)) &&
  (size !== 4 || !difficulty || difficulty === "easy") &&
  (!blockRows || (size === 8 ? blockRows === 2 || blockRows === 4 : blockRows === (size === 9 ? 3 : 2))));
export const forkCommand = z.strictObject({ commandId: z.uuid(), at: sequence.min(1) });
export const stateQuery = z.strictObject({ at: sequence.optional() });
export const eventQuery = z.strictObject({
  after: sequence.optional(),
  through: sequence.optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
export type Command = z.infer<typeof commandSchema>;
export type NewSession = z.infer<typeof newSessionSchema>;
export type EventQuery = z.infer<typeof eventQuery>;
