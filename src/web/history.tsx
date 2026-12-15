import { useEffect, useState } from "react";
import type { ExerciseResult } from "../contracts/learning.ts";
import type { GameEvent, GameState } from "../session/game.ts";
import { elapsedLabel } from "../session/journal.ts";
import { levelLabels } from "../sudoku/sizes.ts";
import { GameSharing } from "./game-sharing.tsx";
import { getJournal, listGames, listPractice, resumeGame } from "./local-store.ts";
import { SiteNavigation } from "./navigation.tsx";
import { Popup } from "./popup.tsx";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

function HistoryRow({ game }: { game: GameState }) {
  const [events, setEvents] = useState<GameEvent[]>([]);
  const [error, setError] = useState("");
  const [switching, setSwitching] = useState(false);
  const title = `Grille ${game.puzzle.size} × ${game.puzzle.size}`;
  function open() {
    setEvents([]);
    setError("");
    void getJournal(game.sessionId).then(setEvents, () => setError("Impossible de lire ce journal."));
  }
  async function resume() {
    setSwitching(true);
    try {
      await resumeGame(game.sessionId);
      location.assign("./");
    } catch {
      setError("Impossible de reprendre cette partie.");
      setSwitching(false);
    }
  }

  return <li className="history-row">
    <div><h2>{title}{game.puzzle.difficulty && ` · ${levelLabels[game.puzzle.difficulty]}`}</h2>
      <p>{game.status === "completed" ? "Terminée" : "À reprendre"} · {elapsedLabel(game.elapsedMs)} · {date.format(new Date(game.timestamp))}</p>
    </div>
    <Popup title="Actions de la partie" onOpenChange={(visible) => { if (visible) open(); }}>{() => <div className="popup-fields">
      <p>{title}</p>
      {game.status !== "completed" && <button className="primary" disabled={switching} onClick={() => void resume()}>Reprendre la partie</button>}
      {error ? <p role="alert">{error}</p> : events.length ? <GameSharing puzzle={game.puzzle} events={events}
        elapsedMs={events.at(-1)?.elapsedMs ?? game.elapsedMs} /> : <p role="status">Lecture du journal…</p>}
    </div>}</Popup>
  </li>;
}

export function History() {
  const [data, setData] = useState<{ games: GameState[]; practice: ExerciseResult[] } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    function load() {
      void Promise.all([listGames(), listPractice()]).then(([games, practice]) => {
        if (active) setData({ games, practice });
      }, () => { if (active) setError(true); });
    }
    load();
    window.addEventListener("pageshow", load);
    return () => { active = false; window.removeEventListener("pageshow", load); };
  }, []);
  return <main className="shell library-shell">
    <header className="masthead"><h1>Historique</h1><SiteNavigation /></header>
    <div className="library-content">
      {error ? <p role="alert">Impossible de lire les données de cet appareil.</p> :
        !data ? <p role="status">Chargement…</p> : <>
          {data.games.length ? <ul className="history-list">{data.games.map((game) => <HistoryRow key={game.sessionId} game={game} />)}</ul> :
            <p>Aucune partie enregistrée sur cet appareil.</p>}
          {data.practice.length > 0 && <section className="history-practice">
            <h2>Entraînement</h2>
            <p>{data.practice.filter((attempt) => attempt.correct).length} exercice(s) réussi(s) sur {data.practice.length}</p>
          </section>}
        </>}
    </div>
  </main>;
}
