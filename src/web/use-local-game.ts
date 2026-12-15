import { useCallback, useEffect, useRef, useState } from "react";
import type { Difficulty, Puzzle } from "../contracts/game.ts";
import { gameView, isHintFailure, type GameEvent, type GameState } from "../session/game.ts";
import type { GameSize } from "../sudoku/sizes.ts";
import { actionMessages } from "./action-messages.ts";
import type { PlayIntent } from "./intent.ts";
import type { PuzzleRequest } from "./local-generator.ts";
import { getActive, playIntent, startGame } from "./local-store.ts";

type Snapshot = { state: GameState; events: GameEvent[] };
type Presented = { view: ReturnType<typeof gameView>; events: GameEvent[]; receivedAt: number };
type Generated = { puzzle?: Puzzle; error?: string };

export function useLocalGame() {
  const [presented, setPresented] = useState<Presented | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(0);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const latest = useRef<Snapshot | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const generator = useRef<Worker | null>(null);
  const readId = useRef(0);

  const publish = useCallback((snapshot: Snapshot | null) => {
    latest.current = snapshot;
    const receivedAt = Date.now();
    setPresented(snapshot && { view: gameView(snapshot.state, receivedAt), events: snapshot.events, receivedAt });
  }, []);

  const refresh = useCallback(async () => {
    const id = ++readId.current;
    try {
      const snapshot = await getActive();
      if (id === readId.current) publish(snapshot);
    } catch {
      setMessage("Impossible de lire les parties sur cet appareil.");
    } finally {
      setLoading(false);
    }
  }, [publish]);

  const playFor = useCallback(async (id: string, intent: PlayIntent, system = false) => {
    const time = Date.now();
    if (!system) setPending((value) => value + 1);
    try {
      const change = await playIntent(id, intent, time, system ? "system" : "player");
      if (!change) return;
      const snapshot = latest.current;
      if (snapshot?.state.sessionId === id && snapshot.state.sequence === change.event.sequence - 1) {
        ++readId.current;
        publish({ state: change.state, events: [...snapshot.events, change.event] });
      } else {
        await refresh();
      }
      channel.current?.postMessage(null);
      if (!system) {
        const { result } = change;
        setMessage(result.outcome === "rejected" && !isHintFailure(result.reason) ? actionMessages[result.reason] : "");
      }
    } catch {
      setMessage("Impossible d’enregistrer ce coup sur cet appareil.");
    } finally {
      if (!system) setPending((value) => value - 1);
    }
  }, [publish, refresh]);

  useEffect(() => {
    void refresh();
    const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("sudoku-lab-standalone") : null;
    channel.current = changes;
    changes?.addEventListener("message", refresh);
    function pause() {
      const state = latest.current?.state;
      if (state?.status === "running") void playFor(state.sessionId, { type: "PAUSE" }, true);
    }
    function visibility() {
      if (document.hidden) pause();
      else void refresh();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", refresh);
    return () => {
      ++readId.current;
      changes?.close();
      channel.current = null;
      generator.current?.terminate();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", refresh);
    };
  }, [playFor, refresh]);

  const play = useCallback((intent: PlayIntent) => {
    const id = latest.current?.state.sessionId;
    if (id) void playFor(id, intent);
  }, [playFor]);

  async function prepare(request: PuzzleRequest, startNotes?: boolean): Promise<boolean> {
    if (generator.current) return false;
    setCreating(true);
    setMessage("");
    try {
      const worker = new Worker(new URL("./local-generator.ts", import.meta.url), { type: "module" });
      generator.current = worker;
      const data = await new Promise<Generated>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<Generated>) => resolve(data);
        worker.onerror = reject;
        worker.postMessage(request);
      });
      if (!data.puzzle) {
        setMessage(data.error ?? "Impossible de préparer cette grille.");
        return false;
      }
      const snapshot = await startGame(data.puzzle, startNotes);
      ++readId.current;
      publish(snapshot);
      channel.current?.postMessage(null);
      if (document.hidden) await playFor(snapshot.state.sessionId, { type: "PAUSE" }, true);
      return true;
    } catch {
      setMessage("Impossible d’enregistrer la grille sur cet appareil.");
      return false;
    } finally {
      generator.current?.terminate();
      generator.current = null;
      setCreating(false);
    }
  }

  return {
    game: presented?.view ?? null, events: presented?.events ?? [], receivedAt: presented?.receivedAt ?? Date.now(),
    loading, pending, creating, message, play,
    create: (size: GameSize, difficulty: Difficulty, seed?: string, startNotes?: boolean) =>
      prepare({ type: "generate", size, difficulty, seed: seed ?? crypto.randomUUID() }, startNotes),
    openShared: (puzzle: Puzzle) => prepare({ type: "import", puzzle }),
  };
}
