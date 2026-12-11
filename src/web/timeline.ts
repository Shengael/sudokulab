import { useEffect, useMemo, useState } from "react";
import { gameView, reduceEvent, type GameEvent, type GameState } from "../session/game.ts";

export function useTimeline(id: string | undefined, through: number) {
  const [loaded, setLoaded] = useState<{ id: string; through: number; events: GameEvent[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id || !through) return;
    const controller = new AbortController();
    async function readEvents() {
      const events: GameEvent[] = [];
      let after: number | null = 0;
      setError("");
      try {
        while (after !== null) {
          const response = await fetch(`/api/sessions/${id}/events?through=${through}&after=${after}&limit=100`, { signal: controller.signal });
          if (!response.ok) throw new Error("Timeline unavailable");
          const page = await response.json() as { events: GameEvent[]; nextAfter: number | null };
          events.push(...page.events);
          after = page.nextAfter;
        }
        if (!controller.signal.aborted && id) setLoaded({ id, through, events });
      } catch {
        if (!controller.signal.aborted) setError("Impossible de charger la chronologie.");
      }
    }
    void readEvents();
    return () => controller.abort();
  }, [id, through]);

  const records = useMemo(() => {
    let board: GameState | undefined;
    return loaded?.events.map((event) => {
      board = reduceEvent(board, event);
      return { event, state: gameView(board) };
    }) ?? [];
  }, [loaded]);
  return { records: loaded?.id === id && loaded?.through === through ? records : [], error };
}
