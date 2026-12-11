import type { Action, Cell, Puzzle, HintFailure } from "../contracts/game.ts";
import { chainInGrid, updateAnnotation, updateHypothesis, type Annotation, type Hypothesis } from "./reasoning.ts";
import { inspectDeductions, progressiveHint, type Mark } from "../sudoku/logic.ts";
import { conflictingCells, structuralCandidates } from "../sudoku/rules.ts";

export type Tile = { value: number; notes: number[] };
export type Edit = { cell: Cell; before: Tile; after: Tile };
type HistoryEntry = { sequence: number; edits: Edit[]; beforeEliminations: Mark[]; afterEliminations: Mark[] };
type Hint = { level: number; details: ReturnType<typeof progressiveHint> };
export type ActionResult =
  | { outcome: "rejected"; reason: "stale_state" | "outside_grid" | "given_cell" | "filled_cell" | "game_paused" | "game_completed" | "inactive_session" | "invalid_hypothesis" | "invalid_targets" | "event_not_found" | HintFailure; cell?: Cell }
  | { outcome: "unchanged" }
  | { outcome: "applied"; edits?: Edit[]; historySequence?: number; completed?: boolean; hint?: Hint; verifiedEliminations?: Mark[]; restoredView?: { selection: Cell[]; highlight: number | null } };

export function isHintFailure(reason: Extract<ActionResult, { outcome: "rejected" }>["reason"]): reason is HintFailure {
  return reason.startsWith("hint_");
}

type EventHeaders = {
  schemaVersion: 1;
  eventId: string;
  sessionId: string;
  sequence: number;
  timestamp: string;
  elapsedMs: number;
  boardRevision: number;
  editRevision: number;
};
export type GameEvent = EventHeaders & (
  | { type: "SESSION_STARTED"; source: "player"; data: { puzzle: Puzzle; imported?: true; settings?: NoteSettings; initialNotes?: number[][][]; fork?: { sessionId: string; sequence: number; tiles: Tile[][]; verifiedEliminations?: Mark[] } } }
  | { type: "ACTION"; source: "player" | "system" | "agent"; data: { action: Action; result: ActionResult } }
);

export type NoteSettings = { startNotes: boolean; pruneNotes: boolean };

export type GameState = NoteSettings & {
  sessionId: string;
  forkOf?: { sessionId: string; sequence: number };
  imported?: true;
  puzzle: Puzzle;
  tiles: Tile[][];
  selection: Cell[];
  highlight: number | null;
  autoHighlight: boolean;
  inputMode: "value" | "note" | "highlight";
  multiple: boolean;
  showConflicts: boolean;
  status: "running" | "paused" | "completed";
  runningSince: number | null;
  elapsedMs: number;
  timestamp: string;
  sequence: number;
  boardRevision: number;
  editRevision: number;
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  hint: Hint | null;
  hintIssue: { reason: HintFailure; cell?: Cell } | null;
  verifiedEliminations: Mark[];
  hypotheses: Hypothesis[];
  annotations: Annotation[];
  lastBlockageSequence: number | null;
};

const sameCell = (left: Cell, right: Cell) => left.row === right.row && left.column === right.column;
const tileAt = (state: GameState, cell: Cell) => state.tiles[cell.row][cell.column];

export function elapsedAt(state: GameState, now: number): number {
  return state.runningSince === null ? state.elapsedMs : Math.max(state.elapsedMs, now - state.runningSince);
}

export function needsRevision(action: Action) {
  return ["PLACE_VALUE", "TOGGLE_NOTE", "ERASE", "UNDO", "REDO", "PAUSE", "RESUME", "MARK_STUCK", "COMMENT", "APPLY_HYPOTHESIS", "REQUEST_HINT", "APPLY_HINT", "RESTORE_STATE"]
    .includes(action.type);
}

export function resolveAction(state: GameState, action: Action, expectedEditRevision: number, target?: GameState): ActionResult {
  const unchanged = { outcome: "unchanged" } as const;
  const applied = { outcome: "applied" } as const;
  if (needsRevision(action) && expectedEditRevision !== state.editRevision) {
    return { outcome: "rejected", reason: "stale_state" };
  }

  if ("expectedBoardRevision" in action && action.expectedBoardRevision !== state.boardRevision) {
    return { outcome: "rejected", reason: "stale_state" };
  }
  if ("chain" in action && action.chain && !chainInGrid(action.chain, state.puzzle)) {
    return { outcome: "rejected", reason: "outside_grid" };
  }

  const cells = "cells" in action
    ? action.cells.filter((cell, index, entries) => entries.findIndex((entry) => sameCell(entry, cell)) === index)
    : "cell" in action ? [action.cell] : [];
  if (cells.some(({ row, column }) => row >= state.puzzle.size || column >= state.puzzle.size) ||
      ("digit" in action && action.digit > state.puzzle.size)) {
    return { outcome: "rejected", reason: "outside_grid" };
  }

  switch (action.type) {
    case "SELECT_CELL":
      return action.extend && action.toggle === false && state.selection.some((cell) => sameCell(cell, action.cell))
        ? unchanged : applied;
    case "HIGHLIGHT_DIGIT":
    case "COMMENT":
    case "MARK_STUCK":
      return applied;
    case "SET_ANNOTATION":
      return applied;
    case "SAVE_HYPOTHESIS": {
      const current = state.hypotheses.find(({ id }) => id === action.hypothesisId);
      if (current && (current.status !== "draft" || current.boardRevision !== state.boardRevision)) {
        return { outcome: "rejected", reason: "invalid_hypothesis" };
      }
      return applied;
    }
    case "ABANDON_HYPOTHESIS":
    case "APPLY_HYPOTHESIS": {
      const current = state.hypotheses.find(({ id }) => id === action.hypothesisId);
      if (current?.status !== "draft") return { outcome: "rejected", reason: "invalid_hypothesis" };
      if (action.type === "ABANDON_HYPOTHESIS") return applied;
      if (current.boardRevision !== state.boardRevision) return { outcome: "rejected", reason: "stale_state" };
      if (state.status !== "running") return { outcome: "rejected", reason: state.status === "paused" ? "game_paused" : "game_completed" };
      const edits: Edit[] = [];
      const targets = current.chain.targets ?? [];
      if (targets.some((target) => targets.some((other) =>
        sameCell(target, other) && target.digit === other.digit && target.effect !== other.effect))) {
        return { outcome: "rejected", reason: "invalid_targets" };
      }
      for (const target of targets) {
        const { row, column, digit, effect } = target;
        if (state.puzzle.initialGrid[row][column]) return { outcome: "rejected", reason: "given_cell" };
        const cell = { row, column };
        let edit = edits.find((entry) => sameCell(entry.cell, cell));
        if (!edit) {
          const before = tileAt(state, cell);
          if (before.value !== 0) return { outcome: "rejected", reason: "filled_cell" };
          edit = { cell, before, after: before };
          edits.push(edit);
        }
        if (effect === "place") {
          if (edit.after.value && edit.after.value !== digit) return { outcome: "rejected", reason: "invalid_targets" };
          edit.after = { value: digit, notes: [] };
        } else {
          edit.after = { ...edit.after, notes: edit.after.notes.filter((note) => note !== digit) };
        }
      }
      const changes = edits.filter(({ before, after }) => before.value !== after.value || before.notes.length !== after.notes.length);
      return changes.length ? afterEdits(state, pruneAfter(state, changes)) : { outcome: "rejected", reason: "invalid_targets" };
    }
    case "CLEAR_SELECTION":
      return state.selection.length ? applied : unchanged;
    case "SET_INPUT_MODE":
      return state.inputMode === action.mode ? unchanged : applied;
    case "SET_SELECTION_MODE":
      return state.multiple === action.multiple ? unchanged : applied;
    case "SET_AUTO_HIGHLIGHT":
      return state.autoHighlight === action.enabled ? unchanged : applied;
    case "SET_START_NOTES":
      return state.startNotes === action.enabled ? unchanged : applied;
    case "SET_PRUNE_NOTES":
      return state.pruneNotes === action.enabled ? unchanged : applied;
    case "RESTORE_STATE": {
      if (!target || target.sessionId !== state.sessionId || target.sequence !== action.at || action.at > state.sequence) {
        return { outcome: "rejected", reason: "event_not_found" };
      }
      const edits = state.tiles.flatMap((line, row) => line.flatMap((before, column) => {
        const after = target.tiles[row][column];
        return before.value !== after.value || before.notes.join(",") !== after.notes.join(",")
          ? [{ cell: { row, column }, before, after }] : [];
      }));
      return {
        ...afterEdits(state, edits), verifiedEliminations: target.verifiedEliminations,
        restoredView: { selection: target.selection, highlight: target.highlight },
      };
    }
    case "SET_CONFLICTS":
      return state.showConflicts === action.enabled ? unchanged : applied;
    case "PAUSE":
      return state.status === "running" ? applied : unchanged;
    case "RESUME":
      return state.status === "paused" ? applied : unchanged;
    case "REQUEST_HINT":
    case "APPLY_HINT": {
      if (state.status !== "running") return { outcome: "rejected", reason: state.status === "paused" ? "game_paused" : "game_completed" };
      const grid = state.tiles.map((line) => line.map(({ value }) => value));
      const inspected = inspectDeductions(state.puzzle, grid, state.verifiedEliminations);
      if ("issue" in inspected) return { outcome: "rejected", reason: inspected.issue, cell: inspected.cell };
      const deduction = inspected.deductions[0];
      if (!deduction) return { outcome: "rejected", reason: "hint_unavailable" };
      if (action.type === "REQUEST_HINT") {
        const level = Math.min(6, (state.hint?.level ?? 0) + 1);
        return { outcome: "applied", hint: { level, details: progressiveHint(deduction, level) } };
      }
      if (state.hint?.level !== 6) return { outcome: "rejected", reason: "hint_unavailable" };
      const edits = deduction.placements.map(({ row, column, digit }) => ({
        cell: { row, column }, before: tileAt(state, { row, column }), after: { value: digit, notes: [] },
      }));
      return {
        ...afterEdits(state, pruneAfter(state, edits, deduction.eliminations)),
        verifiedEliminations: [...state.verifiedEliminations, ...deduction.eliminations],
      };
    }
    case "UNDO":
    case "REDO": {
      const undo = action.type === "UNDO";
      const entry = (undo ? state.undo : state.redo).at(-1);
      if (!entry) return unchanged;
      const edits = undo
        ? entry.edits.map(({ cell, before, after }) => ({ cell, before: after, after: before }))
        : entry.edits;
      return {
        ...afterEdits(state, edits, entry.sequence),
        verifiedEliminations: undo ? entry.beforeEliminations : entry.afterEliminations,
      };
    }
    default:
      if (state.status !== "running") {
        return { outcome: "rejected", reason: state.status === "paused" ? "game_paused" : "game_completed" };
      }
      if (cells.some(({ row, column }) => state.puzzle.initialGrid[row][column] !== 0)) {
        return { outcome: "rejected", reason: "given_cell" };
      }
      if (action.type === "TOGGLE_NOTE" && cells.some((cell) => tileAt(state, cell).value !== 0)) {
        return { outcome: "rejected", reason: "filled_cell" };
      }
      const edits = cells.flatMap((cell) => {
        const before = tileAt(state, cell);
        let after: Tile;
        switch (action.type) {
          case "PLACE_VALUE":
            after = { value: action.digit, notes: [] };
            break;
          case "ERASE":
            after = { value: 0, notes: [] };
            break;
          case "TOGGLE_NOTE":
            after = {
              value: 0,
              notes: before.notes.includes(action.digit)
                ? before.notes.filter((note) => note !== action.digit)
                : [...before.notes, action.digit].sort((a, b) => a - b),
            };
            break;
        }
        if (before.value === after.value && before.notes.length === 0 && after.notes.length === 0) return [];
        return [{ cell, before, after }];
      });
      return edits.length ? afterEdits(state, pruneAfter(state, edits)) : unchanged;
  }
}

function pruneAfter(state: GameState, edits: Edit[], eliminations: Mark[] = []): Edit[] {
  if (!state.pruneNotes || (!eliminations.length && !edits.some(({ before, after }) => before.value !== after.value))) return edits;
  const tiles = state.tiles.map((line) => line.slice());
  for (const { cell, after } of edits) tiles[cell.row][cell.column] = after;
  const candidates = structuralCandidates(state.puzzle, tiles.map((line) => line.map(({ value }) => value)));
  return tiles.flatMap((line, row) => line.flatMap((tile, column) => {
    const cell = { row, column };
    const before = tileAt(state, cell);
    const notes = tile.notes.filter((digit) => candidates[row][column].includes(digit) &&
      !eliminations.some((mark) => sameCell(mark, cell) && mark.digit === digit));
    return before.value !== tile.value || before.notes.join(",") !== notes.join(",")
      ? [{ cell, before, after: { value: tile.value, notes } }] : [];
  }));
}

function afterEdits(state: GameState, edits: Edit[], historySequence?: number): Extract<ActionResult, { outcome: "applied" }> {
  const grid = state.tiles.map((row) => row.map(({ value }) => value));
  for (const { cell, after } of edits) grid[cell.row][cell.column] = after.value;
  const completed = grid.every((row) => row.every(Boolean)) && conflictingCells(state.puzzle, grid).size === 0;
  return { outcome: "applied", edits, historySequence, completed };
}

export function revisionsAfter(state: GameState, action: Action, result: ActionResult) {
  const applied = result.outcome === "applied";
  const edits = applied ? result.edits : undefined;
  const verifiedChanged = applied && result.verifiedEliminations &&
    JSON.stringify(result.verifiedEliminations) !== JSON.stringify(state.verifiedEliminations);
  return {
    boardRevision: state.boardRevision + Number(Boolean(verifiedChanged || edits?.some(({ before, after }) => before.value !== after.value))),
    editRevision: state.editRevision + Number(Boolean(edits) || (applied && ["PAUSE", "RESUME"].includes(action.type))),
  };
}

export function reduceEvent(state: GameState | undefined, event: GameEvent): GameState {
  if (event.schemaVersion !== 1) throw new Error("Unsupported event schema");
  const cursor = {
    sequence: event.sequence, timestamp: event.timestamp, elapsedMs: event.elapsedMs,
    boardRevision: event.boardRevision, editRevision: event.editRevision,
  };
  const time = Date.parse(event.timestamp);
  if (event.type === "SESSION_STARTED") {
    if (state || event.sequence !== 1) throw new Error("Invalid session start");
    const { puzzle, fork, imported, settings, initialNotes } = event.data;
    return {
      ...cursor,
      sessionId: event.sessionId,
      puzzle,
      ...(imported ? { imported } : {}),
      ...(fork ? { forkOf: { sessionId: fork.sessionId, sequence: fork.sequence } } : {}),
      tiles: fork?.tiles ?? puzzle.initialGrid.map((line, row) => line.map((value, column) => ({ value, notes: initialNotes?.[row]?.[column] ?? [] }))),
      startNotes: settings?.startNotes ?? false, pruneNotes: settings?.pruneNotes ?? false,
      selection: [], highlight: null, autoHighlight: false, inputMode: "value", multiple: false, showConflicts: false,
      status: "running", runningSince: time, undo: [], redo: [], hint: null, hintIssue: null, verifiedEliminations: fork?.verifiedEliminations ?? [], hypotheses: [], annotations: [], lastBlockageSequence: null,
    };
  }
  if (!state || state.sessionId !== event.sessionId || event.sequence !== state.sequence + 1) {
    throw new Error("Unexpected event sequence");
  }
  const { action, result } = event.data;
  const next = { ...state, ...cursor };
  if (result.outcome === "rejected") {
    if ((action.type === "REQUEST_HINT" || action.type === "APPLY_HINT") && isHintFailure(result.reason)) {
      next.hintIssue = { reason: result.reason, cell: result.cell };
    }
    return next;
  }
  if (result.outcome === "unchanged") return next;

  switch (action.type) {
    case "SELECT_CELL": {
      const wasSelected = state.selection.some((cell) => sameCell(cell, action.cell));
      next.selection = !action.extend ? [action.cell] : wasSelected
        ? state.selection.filter((cell) => !sameCell(cell, action.cell))
        : [...state.selection, action.cell];
      const digit = tileAt(state, action.cell).value;
      if (state.autoHighlight && digit && (!action.extend || !wasSelected)) next.highlight = digit;
      break;
    }
    case "CLEAR_SELECTION":
      next.selection = [];
      break;
    case "HIGHLIGHT_DIGIT":
      next.highlight = state.highlight === action.digit ? null : action.digit;
      break;
    case "SET_AUTO_HIGHLIGHT": {
      next.autoHighlight = action.enabled;
      const selected = state.selection.at(-1);
      const value = selected ? tileAt(state, selected).value : 0;
      next.highlight = action.enabled ? value || state.highlight : null;
      break;
    }
    case "PLACE_VALUE":
    case "TOGGLE_NOTE":
      if (state.autoHighlight) next.highlight = action.digit;
      break;
    case "SET_INPUT_MODE":
      next.inputMode = action.mode;
      break;
    case "SET_SELECTION_MODE":
      next.multiple = action.multiple;
      break;
    case "SET_START_NOTES":
      next.startNotes = action.enabled;
      break;
    case "SET_PRUNE_NOTES":
      next.pruneNotes = action.enabled;
      break;
    case "RESTORE_STATE":
      if (result.restoredView) {
        next.selection = result.restoredView.selection;
        next.highlight = result.restoredView.highlight;
      }
      next.hint = null;
      next.hintIssue = null;
      break;
    case "SET_CONFLICTS":
      next.showConflicts = action.enabled;
      break;
    case "PAUSE":
      next.status = "paused";
      next.runningSince = null;
      break;
    case "RESUME":
      next.status = "running";
      next.runningSince = time - event.elapsedMs;
      break;
    case "SAVE_HYPOTHESIS": {
      const current = state.hypotheses.find(({ id }) => id === action.hypothesisId);
      next.hypotheses = updateHypothesis(state.hypotheses, {
        id: action.hypothesisId, status: "draft", boardRevision: state.boardRevision,
        referenceSequence: current?.referenceSequence ?? state.sequence,
        chain: action.chain, comment: action.comment, technique: action.technique, confidence: action.confidence,
      });
      break;
    }
    case "ABANDON_HYPOTHESIS":
    case "APPLY_HYPOTHESIS": {
      const current = state.hypotheses.find(({ id }) => id === action.hypothesisId);
      if (current) next.hypotheses = updateHypothesis(state.hypotheses, {
        ...current,
        comment: action.comment ?? current.comment, technique: action.technique ?? current.technique,
        confidence: action.confidence ?? current.confidence,
        status: action.type === "ABANDON_HYPOTHESIS" ? "abandoned" : "applied",
      });
      break;
    }
    case "SET_ANNOTATION":
      next.annotations = updateAnnotation(state.annotations, action.annotationId, action.chain === null ? null : {
        id: action.annotationId, boardRevision: action.expectedBoardRevision, chain: action.chain, comment: action.comment,
      });
      break;
    case "MARK_STUCK":
      next.lastBlockageSequence = event.sequence;
      break;
  }
  if (result.hint) {
    next.hint = result.hint;
    next.hintIssue = null;
  }
  if (next.boardRevision !== state.boardRevision) {
    next.hint = null;
    next.hintIssue = null;
  }
  if (result.edits) {
    next.verifiedEliminations = result.verifiedEliminations ??
      (next.boardRevision !== state.boardRevision ? [] : state.verifiedEliminations);
    next.tiles = state.tiles.map((line) => line.slice());
    for (const { cell, after } of result.edits) next.tiles[cell.row][cell.column] = after;
    if (action.type === "UNDO") {
      next.undo = state.undo.slice(0, -1);
      next.redo = [...state.redo, state.undo.at(-1)!];
    } else if (action.type === "REDO") {
      next.redo = state.redo.slice(0, -1);
      next.undo = [...state.undo, state.redo.at(-1)!];
    } else {
      next.undo = [...state.undo, {
        sequence: event.sequence, edits: result.edits,
        beforeEliminations: state.verifiedEliminations, afterEliminations: next.verifiedEliminations,
      }];
      next.redo = [];
    }
    if (result.completed) {
      next.status = "completed";
      next.runningSince = null;
    } else if (state.status === "completed") {
      next.status = "paused";
    }
  }
  return next;
}

export function replay(events: GameEvent[]): GameState {
  const state = events.reduce<GameState | undefined>(reduceEvent, undefined);
  if (!state) throw new Error("Missing session start");
  return state;
}

export function gameView(state: GameState, now?: number) {
  const { undo, redo, runningSince, ...view } = state;
  return {
    ...view,
    elapsedMs: now === undefined ? state.elapsedMs : elapsedAt(state, now),
    canUndo: undo.length > 0,
    canRedo: redo.length > 0,
    timerRunning: runningSince !== null,
  };
}
export type GameView = ReturnType<typeof gameView>;
