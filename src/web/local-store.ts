import type { Action, Puzzle } from "../contracts/game.ts";
import type { ExerciseResult } from "../contracts/learning.ts";
import { elapsedAt, gameView, reduceEvent, replay, resolveAction, revisionsAfter, type GameEvent, type GameState } from "../session/game.ts";
import { structuralCandidates } from "../sudoku/rules.ts";
import { resolveIntent, type PlayIntent } from "./intent.ts";

const dbName = "sudoku-lab.standalone.v1";
const active = "active";
const gameStores = ["games", "events", "preferences"];
let opening: Promise<IDBDatabase> | undefined;

function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore("games", { keyPath: "sessionId" });
      db.createObjectStore("events", { keyPath: ["sessionId", "sequence"] }).createIndex("game", "sessionId");
      db.createObjectStore("preferences");
      db.createObjectStore("learning");
    };
    open.onerror = () => {
      opening = undefined;
      reject(open.error);
    };
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
  });
  return opening;
}

async function transaction<T>(names: string | string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T>) {
  const db = await database();
  const tx = db.transaction(names, mode);
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Local storage transaction cancelled"));
  });
  // Wait for the commit before exposing a new state to React.
  void completed.catch(() => {});
  try {
    const result = await work(tx);
    await completed;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* The browser may already have aborted. */ }
    throw error;
  }
}

async function activeGame(tx: IDBTransaction) {
  const id = await request(tx.objectStore("preferences").get(active)) as string | undefined;
  return id ? await request(tx.objectStore("games").get(id)) as GameState | undefined : undefined;
}

function readJournal(tx: IDBTransaction, id: string): Promise<GameEvent[]> {
  return request(tx.objectStore("events").index("game").getAll(id));
}

export function getJournal(id: string) {
  return transaction("events", "readonly", (tx) => readJournal(tx, id));
}

export function getActive() {
  return transaction(gameStores, "readonly", async (tx) => {
    const state = await activeGame(tx);
    return state ? { state, events: await readJournal(tx, state.sessionId) } : null;
  });
}

export function listGames() {
  return transaction("games", "readonly", async (tx) => {
    const games = await request(tx.objectStore("games").getAll()) as GameState[];
    return games.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  });
}

function append(tx: IDBTransaction, current: GameState | undefined, event: GameEvent) {
  const next = reduceEvent(current, event);
  tx.objectStore("events").add(event);
  tx.objectStore("games").put(next);
  return next;
}

function record(tx: IDBTransaction, state: GameState, action: Action, now: number,
  source: "player" | "system", target?: GameState) {
  const time = Math.max(now, Date.parse(state.timestamp));
  const result = resolveAction(state, action, state.editRevision, target);
  const event: GameEvent = {
    schemaVersion: 1, eventId: crypto.randomUUID(), sessionId: state.sessionId, sequence: state.sequence + 1,
    timestamp: new Date(time).toISOString(), elapsedMs: elapsedAt(state, time), ...revisionsAfter(state, action, result),
    type: "ACTION", source, data: { action, result },
  };
  return { state: append(tx, state, event), event, result };
}

export function startGame(puzzle: Puzzle, startNotes?: boolean) {
  return transaction(gameStores, "readwrite", async (tx) => {
    const previous = await activeGame(tx);
    const now = Math.max(Date.now(), previous ? Date.parse(previous.timestamp) : 0);
    if (previous?.status === "running") record(tx, previous, { type: "PAUSE" }, now, "system");
    const settings = { startNotes: startNotes ?? previous?.startNotes ?? false, pruneNotes: previous?.pruneNotes ?? false };
    const sessionId = crypto.randomUUID();
    const event: GameEvent = {
      schemaVersion: 1, eventId: crypto.randomUUID(), sessionId, sequence: 1,
      timestamp: new Date(now).toISOString(), elapsedMs: 0, boardRevision: 0, editRevision: 0,
      type: "SESSION_STARTED", source: "player", data: {
        puzzle, settings,
        ...(settings.startNotes ? { initialNotes: structuralCandidates(puzzle, puzzle.initialGrid) } : {}),
      },
    };
    tx.objectStore("preferences").put(sessionId, active);
    return { state: append(tx, undefined, event), events: [event] };
  });
}

export function playIntent(id: string, intent: PlayIntent, time: number, source: "player" | "system" = "player") {
  return transaction(gameStores, "readwrite", async (tx) => {
    const state = await activeGame(tx);
    if (!state || state.sessionId !== id || (source === "system" && state.status !== "running")) return null;
    const action = resolveIntent(intent, gameView(state));
    const journal = action.type === "RESTORE_STATE" && action.at <= state.sequence
      ? await readJournal(tx, id) : undefined;
    const target = journal && action.type === "RESTORE_STATE" ? replay(journal.slice(0, action.at)) : undefined;
    return record(tx, state, action, time, source, target);
  });
}

export function resumeGame(id: string) {
  return transaction(gameStores, "readwrite", async (tx) => {
    const previous = await activeGame(tx);
    const state = await request(tx.objectStore("games").get(id)) as GameState | undefined;
    if (!state) return;
    const now = Date.now();
    if (previous?.sessionId !== id && previous?.status === "running") record(tx, previous, { type: "PAUSE" }, now, "system");
    if (state.status === "paused") record(tx, state, { type: "RESUME" }, now, "player");
    tx.objectStore("preferences").put(id, active);
  });
}

export function savePractice(id: string, result: ExerciseResult) {
  return transaction("learning", "readwrite", async (tx) => {
    await request(tx.objectStore("learning").put(result, id));
  });
}

export function listPractice(): Promise<ExerciseResult[]> {
  return transaction("learning", "readonly", (tx) => request(tx.objectStore("learning").getAll()));
}
