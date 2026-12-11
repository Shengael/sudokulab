import { useEffect, useRef, useState } from "react";
import { describeEvent, elapsedLabel } from "../session/journal.ts";
import { useTimeline } from "./timeline.ts";
import type { GameView } from "../session/game.ts";

type ReplayState = { state: GameView };
export function useReplay(game: GameView | null) {
  const [at, setAt] = useState<number | null>(null);
  const [through, setThrough] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState("");
  const id = game?.sessionId;
  const { records, error: timelineError } = useTimeline(id, through);
  const frame = at === null ? undefined : records[at - 1];
  const entry = new URLSearchParams(location.search).get("at");
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!game || (!entry && !game.imported) || autoOpened.current) return;
    autoOpened.current = true;
    const event = !entry || entry === "latest" ? game.sequence : Number(entry);
    if (!Number.isInteger(event) || event < 1 || event > game.sequence) return;
    setAt(event);
    setThrough(game.sequence);
  }, [game, entry]);
  const fork = useRef<{ id: string; at: number; commandId: string } | null>(null);

  function open(sequence?: number) {
    if (!game) return;
    setError("");
    setPlaying(false);
    setThrough(game.sequence);
    setAt(sequence ?? game.sequence);
  }

  function seek(sequence: number) {
    setPlaying(false);
    setAt(sequence);
  }

  function toggle() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (!records.length || through < 2) return;
    if (at === through) setAt(1);
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing || at === null || !frame) return;
    const next = records[at];
    if (!next) return;
    const elapsed = next.event.elapsedMs - frame.event.elapsedMs;
    const interval = Math.max(140, Math.min(1400, elapsed)) / speed;
    const timer = window.setTimeout(() => {
      setAt(next.event.sequence);
      if (next.event.sequence === through) setPlaying(false);
    }, interval);
    return () => window.clearTimeout(timer);
  }, [at, frame, playing, records, speed, through]);

  async function createCopy() {
    if (!id || at === null) return;
    if (fork.current?.id !== id || fork.current.at !== at) fork.current = { id, at, commandId: crypto.randomUUID() };
    try {
      const response = await fetch(`/api/sessions/${id}/forks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ at, commandId: fork.current.commandId }),
      });
      if (!response.ok) throw new Error("Fork failed");
      const { state } = (await response.json()) as ReplayState;
      location.assign(`/?session=${state.sessionId}`);
    } catch {
      setError("Impossible de créer la copie. Réessaie.");
    }
  }
  return {
    at, through, frame: frame?.state, event: frame?.event, records, error: error || timelineError, open, seek, createCopy,
    toggle, playing, speed, setSpeed,
    close() {
      if (entry || game?.imported) location.assign("/");
      else { setPlaying(false); setAt(null); setThrough(0); setError(""); }
    },
  };
}

export function ReplayControls({ replay, pending, restore }: {
  replay: ReturnType<typeof useReplay>;
  pending: number;
  restore?: (sequence: number) => void;
}) {
  const { at, through, frame, records, event, error } = replay;
  const [seconds, setSeconds] = useState("");
  if (at === null) return null;
  const history = records.map(({ event }) => event);
  const logical = history.filter((entry) => !describeEvent(entry).minor);
  return <section className="replay-controls" aria-label="Replay">
    <div className="buttons">
      <button onClick={replay.close}>Retour à la partie</button>
      <button onClick={() => void replay.createCopy()} disabled={pending > 0 || !frame}>Créer une copie de cet état</button>
      {restore && at < through &&
        <button onClick={() => restore(at)} disabled={pending > 0 || !frame}>Reprendre ici</button>}
    </div>
    <label>Événement du replay
      <input type="range" min={1} max={through} value={at} onChange={(e) => replay.seek(Number(e.target.value))} />
    </label>
    <div className="buttons">
      <button onClick={replay.toggle} disabled={!records.length || through < 2}>
        {replay.playing ? "Pause du replay" : "Lire le replay"}
      </button>
      <label>Vitesse de lecture
        <select value={replay.speed} onChange={(e) => replay.setSpeed(Number(e.target.value))}>
          {[0.5, 1, 2, 4].map((speed) => <option value={speed} key={speed}>{speed}×</option>)}
        </select>
      </label>
      <button aria-label="Événement précédent" disabled={at <= 1} onClick={() => replay.seek(Math.max(1, at - 1))}>←</button>
      <button aria-label="Événement suivant" disabled={at >= through} onClick={() => replay.seek(Math.min(through, at + 1))}>→</button>
      {logical.length > 0 && <label>Jalon
        <select value={logical.some((entry) => entry.sequence === at) ? at : ""} onChange={(e) => {
          if (e.target.value) replay.seek(Number(e.target.value));
        }}>
          <option value="">Choisir un jalon</option>
          {logical.map((entry) => <option key={entry.sequence} value={entry.sequence}>
            {elapsedLabel(entry.elapsedMs)} · {describeEvent(entry).title}
          </option>)}
        </select>
      </label>}
    </div>
    <form className="buttons" onSubmit={(e) => {
      e.preventDefault();
      const elapsed = Number(seconds) * 1000;
      if (!Number.isFinite(elapsed) || elapsed < 0 || !history.length) return;
      const frame = history.findLast((entry) => entry.elapsedMs <= elapsed);
      if (frame) replay.seek(frame.sequence);
    }}>
      <label>Temps actif en secondes<input type="number" min={0} step="any" value={seconds}
        onChange={(e) => setSeconds(e.target.value)} /></label>
      <button disabled={!seconds || !history.length}>Aller à ce temps</button>
    </form>
    <p>{at} / {through}{event ? ` · ${elapsedLabel(event.elapsedMs)} · ${describeEvent(event).title}` : ""}</p>
    {frame?.sequence !== at && <p role="status">Reconstruction en cours…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
