import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Action, Command, EventQuery, NewSession, annotationCommand, forkCommand } from "../../contracts/game.ts";
import type { z } from "zod";
import {
  type GameEvent, type GameState, type ActionResult,
  elapsedAt, gameView, reduceEvent, replay, resolveAction, revisionsAfter,
} from "../../session/game.ts";
import { generateAtDifficulty } from "../../sudoku/difficulty.ts";
import { generatePuzzle } from "../../sudoku/generator.ts";
import { verifyArchive, type ArchiveCommand } from "../../session/archive.ts";
import { learningProgress, summarizeSession } from "../../session/progress.ts";
import { findDeductions, gradePuzzle, validateReasoning } from "../../sudoku/logic.ts";
import { structuralCandidates } from "../../sudoku/rules.ts";
import { GameError } from "../errors.ts";
import { openLearning } from "./learning.ts";
import { migrations } from "./migrations.ts";

export { GameError } from "../errors.ts";

export function openStore(path: string, clock = Date.now) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path, { timeout: 5000 });
  const listeners = new Set<(sessionId: string) => void>();
  function publish(id: string) {
    for (const listener of listeners) listener(id);
  }
  function transaction<T>(work: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL");
  transaction(() => {
    const { user_version: version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
    if (version > migrations.length) throw new Error("Database schema is newer than this application");
    for (let index = version; index < migrations.length; index++) {
      db.exec(migrations[index]);
      db.exec(`PRAGMA user_version = ${index + 1}`);
    }
  });

  const learning = openLearning(db, transaction, clock);
  const eventsBetween = db.prepare(
    "SELECT document FROM events WHERE session_id = ? AND sequence > ? AND sequence <= ? ORDER BY sequence LIMIT ?",
  );
  const eventAt = db.prepare("SELECT document FROM events WHERE session_id = ? AND sequence = ?");
  const latestSequence = db.prepare("SELECT max(sequence) AS sequence FROM events WHERE session_id = ?");
  const insertEvent = db.prepare("INSERT INTO events VALUES (?, ?, ?)");
  const findCommand = db.prepare("SELECT request, session_id, sequence FROM commands WHERE id = ?");
  const insertCommand = db.prepare("INSERT INTO commands VALUES (?, ?, ?, ?)");
  const active = db.prepare("SELECT session_id FROM active_session WHERE singleton = 1");
  const activate = db.prepare("INSERT INTO active_session VALUES (1, ?) ON CONFLICT(singleton) DO UPDATE SET session_id = excluded.session_id");
  const insertSession = db.prepare("INSERT INTO sessions VALUES (?)");

  function activeId(): string | null {
    return (active.get()?.session_id as string | undefined) ?? null;
  }

  function head(id: string): number {
    const latest = latestSequence.get(id)?.sequence as number | null;
    if (latest === null) throw new GameError("session_not_found", 404, "Partie introuvable.");
    return latest;
  }

  function range(id: string, after: number, through: number, limit = -1): GameEvent[] {
    return eventsBetween.all(id, after, through, limit).map(({ document }) => JSON.parse(document as string) as GameEvent);
  }

  function getEvent(id: string, at: number): GameEvent {
    const row = eventAt.get(id, at);
    if (!row) throw new GameError("event_not_found", 404, "Événement introuvable.");
    return JSON.parse(row.document as string) as GameEvent;
  }

  // A single committed checkpoint bounds memory and avoids replaying the active journal on each command.
  let checkpoint: GameState | undefined;
  function load(id: string, at?: number): GameState {
    const latest = head(id);
    if (at !== undefined && (at < 1 || at > latest)) {
      throw new GameError("event_not_found", 404, "Événement introuvable.");
    }
    const through = at ?? latest;
    if (checkpoint?.sessionId === id && checkpoint.sequence <= through) {
      let state = checkpoint;
      if (state.sequence === through) return state;
      for (const event of range(id, state.sequence, through)) state = reduceEvent(state, event);
      return state;
    }
    return replay(range(id, 0, through));
  }

  function add(event: GameEvent) {
    insertEvent.run(event.sessionId, event.sequence, JSON.stringify(event));
  }

  function previous(commandId: string, request: string) {
    const row = findCommand.get(commandId) as { request: string; session_id: string; sequence: number } | undefined;
    if (row && row.request !== request) {
      throw new GameError("command_id_reused", 409, "Cet identifiant désigne déjà une autre action.");
    }
    return row;
  }

  function actionEvent(state: GameState, action: Action, result: ActionResult, source: "player" | "system" | "agent"): GameEvent {
    const now = Math.max(clock(), Date.parse(state.timestamp));
    return {
      schemaVersion: 1, eventId: randomUUID(), sessionId: state.sessionId, sequence: state.sequence + 1,
      timestamp: new Date(now).toISOString(), elapsedMs: elapsedAt(state, now),
      ...revisionsAfter(state, action, result),
      type: "ACTION", source, data: { action, result },
    };
  }

  function create(command: NewSession) {
    const request = JSON.stringify(command);
    const existing = previous(command.commandId, request);
    if (existing) return gameView(load(existing.session_id), clock());
    const seed = command.seed ?? randomUUID();
    let puzzle = null;
    if (command.difficulty) {
      puzzle = generateAtDifficulty(command.size, seed, command.difficulty, command.blockRows);
    } else if (command.profile === "logic_challenge") {
      const budget = { remaining: 400_000 };
      for (let attempt = 0; attempt < 48 && budget.remaining > 0; attempt++) {
        const candidate = generatePuzzle(9, attempt === 0 ? seed : `${seed.slice(0, 110)}-${attempt}`, budget);
        if (!candidate) break;
        const grade = gradePuzzle(candidate, candidate.initialGrid);
        if (grade.solved && Object.keys(grade.techniques).some((technique) => !technique.endsWith("_single"))) {
          puzzle = candidate;
          break;
        }
      }
    } else {
      puzzle = generatePuzzle(command.size, seed, undefined, command.blockRows);
    }
    if (!puzzle) throw new GameError("generation_exhausted", 503, "Budget de génération épuisé. Essaie une autre graine.");
    const created = transaction(() => {
      const retry = previous(command.commandId, request);
      if (retry) return gameView(load(retry.session_id), clock());

      const oldId = activeId();
      const old = oldId ? load(oldId) : null;
      if (old) {
        if (old.status === "running") add(actionEvent(old, { type: "PAUSE" }, { outcome: "applied" }, "system"));
      }

      const id = randomUUID();
      const startNotes = command.startNotes ?? old?.startNotes ?? false;
      const pruneNotes = old?.pruneNotes ?? false;
      const started: GameEvent = {
        schemaVersion: 1, eventId: randomUUID(), sessionId: id, sequence: 1,
        timestamp: new Date(clock()).toISOString(), elapsedMs: 0, boardRevision: 0, editRevision: 0,
        type: "SESSION_STARTED", source: "player", data: {
          puzzle,
          ...(startNotes || pruneNotes ? { settings: { startNotes, pruneNotes } } : {}),
          ...(startNotes ? { initialNotes: structuralCandidates(puzzle, puzzle.initialGrid) } : {}),
        },
      };
      insertSession.run(id);
      add(started);
      activate.run(id);
      insertCommand.run(command.commandId, request, id, started.sequence);
      return gameView(reduceEvent(undefined, started), clock());
    });
    publish(created.sessionId);
    return created;
  }

  function fork(id: string, command: z.infer<typeof forkCommand>) {
    const request = JSON.stringify({ fork: id, ...command });
    const copy = transaction(() => {
      const existing = previous(command.commandId, request);
      if (existing) return gameView(load(existing.session_id), clock());
      const origin = load(id, command.at);
      const sessionId = randomUUID();
      const started: GameEvent = {
        schemaVersion: 1, eventId: randomUUID(), sessionId, sequence: 1, timestamp: new Date(clock()).toISOString(),
        elapsedMs: 0, boardRevision: 0, editRevision: 0, type: "SESSION_STARTED", source: "player",
        data: { puzzle: origin.puzzle, settings: { startNotes: origin.startNotes, pruneNotes: origin.pruneNotes }, fork: { sessionId: id, sequence: origin.sequence, tiles: origin.tiles, verifiedEliminations: origin.verifiedEliminations } },
      };
      insertSession.run(sessionId);
      add(started);
      insertCommand.run(command.commandId, request, sessionId, 1);
      return gameView(reduceEvent(undefined, started), clock());
    });
    return copy;
  }

  function act(id: string, command: Command, source: "player" | "agent" = "player") {
    if ((command.action.type === "SET_ANNOTATION") !== (source === "agent")) {
      throw new GameError("forbidden_action", 403, "Cette commande est réservée au professeur.");
    }
    const request = JSON.stringify({ id, ...command, ...(source === "agent" ? { source } : {}) });
    const action = transaction(() => {
      const existing = previous(command.commandId, request);
      const state = load(id);
      if (existing) return { event: getEvent(id, existing.sequence), next: state };
      if (state.imported) throw new GameError("archive_read_only", 409, "Cette archive est en lecture seule.");

      const writable = activeId() === id || state.forkOf;
      const target = writable && command.action.type === "RESTORE_STATE" &&
        command.expectedEditRevision === state.editRevision && command.action.at <= state.sequence
        ? load(id, command.action.at) : undefined;
      const result: ActionResult = writable
        ? resolveAction(state, command.action, command.expectedEditRevision, target)
        : { outcome: "rejected", reason: "inactive_session" };
      const event = actionEvent(state, command.action, result, source);
      add(event);
      insertCommand.run(command.commandId, request, id, event.sequence);
      return { event, next: reduceEvent(state, event) };
    });
    if (activeId() === id) checkpoint = action.next;
    publish(id);
    return { event: action.event, state: gameView(action.next, clock()) };
  }

  function board(id: string, at?: number) {
    const state = load(id, at);
    if (at === undefined && activeId() === id) checkpoint = state;
    const view = gameView(state, at === undefined && !state.imported ? clock() : undefined);
    const structural = structuralCandidates(view.puzzle, view.tiles.map((row) => row.map(({ value }) => value)));
    return {
      ...view,
      structuralCandidates: structural,
      logicalCandidates: structural.map((line, row) => line.map((digits, column) => digits.filter((digit) =>
        !view.verifiedEliminations.some((mark) => mark.row === row && mark.column === column && mark.digit === digit)))),
    };
  }

  function list(id: string, { after = 0, through, limit = 50 }: EventQuery = {}) {
    const latest = head(id);
    const checkpoint = through ?? latest;
    if (checkpoint > latest || after > checkpoint) {
      throw new GameError("invalid_page", 400, "Intervalle de séquences invalide.");
    }
    const events = range(id, after, checkpoint, limit);
    const cursor = events.at(-1)?.sequence ?? after;
    return { events, through: checkpoint, nextAfter: cursor < checkpoint ? cursor : null };
  }

  function lastBlockage(id: string) {
    const state = load(id);
    const at = state.lastBlockageSequence;
    if (at === null) return null;
    const event = getEvent(id, at);
    if (event.type !== "ACTION" || event.data.action.type !== "MARK_STUCK") {
      throw new Error("Invalid blockage projection");
    }
    return { event, state: board(id, at), eventsThrough: at };
  }

  function sessionStats(id: string) {
    const journal = range(id, 0, head(id));
    return summarizeSession(replay(journal), journal, clock());
  }
  function recentBlockages(limit = 3) {
    const rows = db.prepare(`
      SELECT session_id, sequence, document FROM events
      WHERE json_extract(document, '$.data.action.type') = 'MARK_STUCK'
      AND json_extract(document, '$.data.result.outcome') = 'applied'
      AND session_id NOT IN (SELECT session_id FROM events WHERE sequence = 1 AND json_extract(document, '$.data.imported') = 1)
      ORDER BY json_extract(document, '$.timestamp') DESC, rowid DESC LIMIT ?
    `).all(limit);
    return rows.flatMap(({ session_id, sequence, document }) => {
      const event = JSON.parse(document as string) as GameEvent;
      if (event.type !== "ACTION" || event.data.action.type !== "MARK_STUCK") return [];
      const sessionId = session_id as string;
      const at = sequence as number;
      const { puzzle } = load(sessionId, at);
      return [{ sessionId, sequence: at, timestamp: event.timestamp, size: puzzle.size, comment: event.data.action.text }];
    });
  }
  function progress() {
    const sessions = db.prepare("SELECT id FROM sessions ORDER BY rowid DESC").all()
      .map(({ id }) => sessionStats(id as string));
    const measured = sessions.filter(({ imported, sandbox }) => !imported && !sandbox);
    const completed = measured.filter(({ status }) => status === "completed");
    const sizes = ([4, 6, 8, 9] as const).map((size) => {
      const matching = completed.filter((session) => session.size === size);
      return {
        size,
        completed: matching.length,
        withoutHint: matching.filter(({ maxHintLevel }) => maxHintLevel === 0).length,
        averageMs: matching.length ? Math.round(matching.reduce((sum, session) => sum + session.elapsedMs, 0) / matching.length) : null,
      };
    });
    const skills: Record<string, { declared: number; confirmed: number }> = Object.create(null);
    const attempts = learning.results();
    for (const session of measured) {
      for (const source of ["declared", "confirmed"] as const) {
        for (const [technique, count] of Object.entries(session[source])) {
          skills[technique] ??= { declared: 0, confirmed: 0 };
          skills[technique][source] += count;
        }
      }
    }
    return {
      sessions, blockages: recentBlockages(),
      completed: completed.length,
      withoutHint: completed.filter(({ maxHintLevel }) => maxHintLevel === 0).length,
      sizes, skills, ...learningProgress(attempts, learning.feedback(), clock()),
    };
  }

  return {
    activeId, create, act, board, list, lastBlockage, fork, learning, sessionStats, recentBlockages, progress,
    logic(id: string, at?: number) {
      const state = load(id, at);
      return {
        sequence: state.sequence, boardRevision: state.boardRevision,
        deductions: findDeductions(state.puzzle, state.tiles.map((line) => line.map(({ value }) => value)), state.verifiedEliminations),
        difficulty: gradePuzzle(state.puzzle, state.puzzle.initialGrid),
      };
    },
    validateHypothesis(id: string, hypothesisId: string, at?: number) {
      const state = load(id, at);
      const hypothesis = state.hypotheses.find((item) => item.id === hypothesisId);
      if (!hypothesis) throw new GameError("hypothesis_not_found", 404, "Hypothèse introuvable.");
      const base = load(id, hypothesis.referenceSequence);
      const grid = base.tiles.map((line) => line.map(({ value }) => value));
      const alternative = findDeductions(base.puzzle, grid, base.verifiedEliminations)[0];
      return {
        hypothesisId, sequence: base.sequence, boardRevision: base.boardRevision,
        ...validateReasoning(base.puzzle, grid, hypothesis.technique, hypothesis.chain, base.verifiedEliminations),
        alternative: alternative && alternative.technique !== hypothesis.technique ? alternative : undefined,
      };
    },
    subscribe(listener: (sessionId: string) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    importSession(command: ArchiveCommand) {
      const request = `import:${createHash("sha256").update(JSON.stringify(command.archive)).digest("hex")}`;
      const duplicate = previous(command.commandId, request);
      if (duplicate) return gameView(load(duplicate.session_id));
      let events: GameEvent[];
      try {
        events = verifyArchive(command.archive);
      } catch {
        throw new GameError("invalid_archive", 400, "Le journal importé est incohérent.");
      }
      return transaction(() => {
        const retry = previous(command.commandId, request);
        if (retry) return gameView(load(retry.session_id));
        const id = randomUUID();
        insertSession.run(id);
        const rewritten = events.map((event): GameEvent => {
          const imported = { ...event, eventId: randomUUID(), sessionId: id };
          return imported.type === "SESSION_STARTED" ? { ...imported, data: { ...imported.data, imported: true } } : imported;
        });
        rewritten.forEach(add);
        insertCommand.run(command.commandId, request, id, rewritten.length);
        return gameView(replay(rewritten));
      });
    },
    setAnnotation(id: string, { commandId, ...annotation }: z.infer<typeof annotationCommand>) {
      return act(id, { commandId, expectedEditRevision: 0, action: { type: "SET_ANNOTATION", ...annotation } }, "agent");
    },
    exportSession(id: string, from = 1, end?: number) {
      const latest = head(id);
      const through = end ?? latest;
      if (through > latest || through < from) throw new GameError("invalid_page", 400, "Intervalle de séquences invalide.");
      const events = range(id, from - 1, through);
      const first = from === 1 ? events[0] : getEvent(id, 1);
      if (first.type !== "SESSION_STARTED") throw new Error("Missing session start");
      return {
        schemaVersion: 1, sessionId: id, through, puzzle: first.data.puzzle, events,
        ...(from > 1 ? { initialState: load(id, from - 1) } : {}),
      };
    },
    close: () => db.close(),
  };
}

export type GameStore = ReturnType<typeof openStore>;
