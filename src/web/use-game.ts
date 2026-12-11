import { useCallback, useEffect, useRef, useState } from "react";
import type { Command, NewSession } from "../contracts/game.ts";
import { isHintFailure, type ActionResult, type GameEvent, type GameView } from "../session/game.ts";
import { resolveIntent, type PlayIntent } from "./intent.ts";

type QueueEntry =
  | { kind: "play"; sessionId: string; commandId: string; intent: PlayIntent; baseline: GameView; body?: Command }
  | { kind: "create"; body: NewSession };

type ApiResponse = { state?: GameView | null; event?: GameEvent; message?: string; code?: string };
const outboxKey = "sudoku-lab.outbox.v1";

const messages: Record<Exclude<Extract<ActionResult, { outcome: "rejected" }>["reason"], `hint_${string}`>, string> = {
  event_not_found: "Cet état est introuvable dans le journal.",
  invalid_hypothesis: "Cette hypothèse ne peut plus être modifiée.",
  invalid_targets: "Les cibles ne produisent aucune modification applicable.",
  given_cell: "Ce chiffre fait partie de la grille initiale.",
  filled_cell: "Efface le chiffre pour ajouter une note.",
  outside_grid: "Cette action est en dehors de la grille.",
  game_paused: "Reprends la partie pour modifier la grille.",
  game_completed: "La grille est terminée. Tu peux annuler le dernier coup.",
  stale_state: "La partie a changé sur un autre appareil. L’état a été rechargé.",
  inactive_session: "Les actions précédentes visaient une partie qui n’est plus active.",
};

const scope = new URLSearchParams(location.search).get("session");
async function readActive(signal: AbortSignal) {
  const path = scope ? `/api/sessions/${encodeURIComponent(scope)}` : "/api/sessions/active";
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error("Unable to load session");
  return (await response.json() as ApiResponse).state ?? null;
}

function readOutbox(): QueueEntry[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(outboxKey) ?? "[]");
    return Array.isArray(data) ? data as QueueEntry[] : [];
  } catch {
    return [];
  }
}

export function useGame() {
  const [initialQueue] = useState(readOutbox);
  const [state, setState] = useState<GameView | null>(null);
  const [receivedAt, setReceivedAt] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(initialQueue.length);
  const [offline, setOffline] = useState(false);
  const [durable, setDurable] = useState(true);
  const [message, setMessage] = useState("");
  const stateRef = useRef<GameView | null>(null);
  const queue = useRef(initialQueue);
  const processing = useRef(false);
  const blocked = useRef(false);
  const refreshPending = useRef(false);
  const refreshId = useRef(0);
  const [live, setLive] = useState(false);

  const publish = useCallback((view: GameView | null) => {
    stateRef.current = view;
    setState(view);
    setReceivedAt(Date.now());
  }, []);

  const saveQueue = useCallback(() => {
    setPending(queue.current.length);
    try {
      if (queue.current.length) sessionStorage.setItem(outboxKey, JSON.stringify(queue.current));
      else sessionStorage.removeItem(outboxKey);
      setDurable(true);
    } catch {
      setDurable(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    refreshPending.current = true;
    if (processing.current || queue.current.length) return;
    refreshPending.current = false;
    const before = stateRef.current;
    const requestId = ++refreshId.current;
    try {
      const current = await readActive(AbortSignal.timeout(10_000));
      if (!processing.current && !queue.current.length && before === stateRef.current && requestId === refreshId.current) {
        publish(current);
      }
    } catch {
      setLive(false);
    }
  }, [publish]);

  const flush = useCallback(async () => {
    if (processing.current) return;
    processing.current = true;
    blocked.current = false;
    setOffline(false);
    let inactive = false;
    let latestMessage = "";
    try {
      while (queue.current.length) {
        const entry = queue.current[0];
        let path: string;
        if (entry.kind === "create") {
          path = "/api/sessions";
        } else {
          path = `/api/sessions/${entry.sessionId}/actions`;
          if (!entry.body) {
            entry.body = {
              commandId: entry.commandId,
              expectedEditRevision: entry.baseline.editRevision,
              action: resolveIntent(entry.intent, entry.baseline),
            };
            saveQueue();
          }
        }
        const response = await fetch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(entry.body),
          signal: AbortSignal.timeout(10_000),
        });
        const data = await response.json() as ApiResponse;
        if (response.status >= 500 && data.code !== "generation_exhausted") throw new Error("Server unavailable");
        const event = data.event;
        const result = event?.type === "ACTION" ? event.data.result : undefined;
        if (result?.outcome === "rejected") {
          if (!isHintFailure(result.reason)) latestMessage = messages[result.reason];
          inactive ||= result.reason === "inactive_session";
        } else if (data.message || !response.ok) {
          latestMessage = data.message ?? "L’action a été refusée.";
        }
        if (data.state && !inactive) publish(data.state);
        queue.current.shift();
        if (entry.kind === "play" && data.state && event &&
            result?.outcome !== "rejected" && data.state.sequence === event.sequence) {
          const state = data.state;
          for (const waiting of queue.current) {
            if (waiting.kind === "play" && waiting.sessionId === state.sessionId &&
                waiting.baseline.editRevision === entry.body?.expectedEditRevision) {
              waiting.baseline = state;
            }
          }
        }
        saveQueue();
      }
      if (inactive) publish(await readActive(AbortSignal.timeout(10_000)));
      setMessage(latestMessage);
    } catch {
      blocked.current = true;
      setOffline(true);
      setMessage("Enregistrement interrompu. Tes actions en attente peuvent être renvoyées.");
    } finally {
      processing.current = false;
      if (refreshPending.current && queue.current.length === 0) void refresh();
    }
  }, [publish, refresh, saveQueue]);

  useEffect(() => {
    const controller = new AbortController();
    async function initialize() {
      try {
        publish(await readActive(AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)])));
        if (queue.current.length) void flush();
      } catch {
        if (!controller.signal.aborted) {
          blocked.current = true;
          setOffline(true);
          setMessage("Connexion indisponible. Recharge la page pour réessayer.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void initialize();
    return () => controller.abort();
  }, [flush, publish]);

  useEffect(() => {
    if (loading) return;
    const events = new EventSource("/api/live");
    events.onopen = () => { setLive(true); void refresh(); };
    events.onerror = () => setLive(false);
    events.addEventListener("updated", (event: MessageEvent<string>) => {
      if (!scope || scope === event.data) void refresh();
    });
    return () => events.close();
  }, [loading, refresh]);

  useEffect(() => {
    function protectPending(event: BeforeUnloadEvent) {
      if (queue.current.length) event.preventDefault();
    }
    window.addEventListener("beforeunload", protectPending);
    return () => window.removeEventListener("beforeunload", protectPending);
  }, []);

  const play = useCallback((intent: PlayIntent) => {
    const baseline = stateRef.current;
    if (!baseline) return;
    queue.current.push({ kind: "play", intent, baseline, sessionId: baseline.sessionId, commandId: crypto.randomUUID() });
    saveQueue();
    if (!blocked.current) void flush();
  }, [flush, saveQueue]);

  function create(size: NewSession["size"], seed?: string, options?: Pick<NewSession, "blockRows" | "difficulty" | "startNotes">) {
    queue.current.push({ kind: "create", body: { commandId: crypto.randomUUID(), size, seed, ...options } });
    saveQueue();
    void flush();
  }

  return { state, receivedAt, loading, pending, offline, durable, live, message, play, create, retry: flush };
}
