import { useEffect, useRef, useState } from "react";
import type { GameStore } from "../server/sqlite/store.ts";
import { SiteNavigation } from "./learning.tsx";

type Progress = ReturnType<GameStore["progress"]>;
const labels = { running: "En cours", paused: "En pause", completed: "Terminée" };
function duration(milliseconds: number | null) {
  if (milliseconds === null) return "—";
  const seconds = Math.round(milliseconds / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

export function Progress() {
  const [data, setData] = useState<Progress | null>(null);
  const [error, setError] = useState(false);
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const previous = useRef<{ key: string; id: string } | null>(null);
  async function importJournal(file: File) {
    setImporting(true);
    setImportError("");
    try {
      if (file.size > 2_000_000) throw new Error("Archive too large");
      const archive = JSON.parse(await file.text());
      const key = `${file.name}:${file.size}:${file.lastModified}`;
      const id = previous.current?.key === key ? previous.current.id : crypto.randomUUID();
      previous.current = { key, id };
      const response = await fetch("/api/sessions/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ commandId: id, archive }),
      });
      if (!response.ok) throw new Error("Invalid archive");
      const { state } = await response.json() as { state: { sessionId: string; sequence: number } };
      location.assign(`/?session=${state.sessionId}&at=${state.sequence}`);
    } catch {
      setImportError("Import impossible. Sélectionne un journal complet valide de moins de 2 Mo.");
    } finally { setImporting(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/progress", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Progress unavailable");
      setData(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  return <main className="shell">
    <header className="masthead"><h1>Progresser</h1><SiteNavigation /></header>
    {error ? <p role="alert">Impossible de charger l’historique.</p> : !data ? <p role="status">Chargement…</p> :
      <div className="panel progress">
        <section>
          <label>Importer un journal JSON
            <input type="file" accept=".json,application/json" disabled={importing} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importJournal(file);
            }} />
          </label>
          {importError && <p role="alert">{importError}</p>}
        </section>
        <section>
          <h2>Derniers blocages</h2>
          {data.blockages.length ? <ul>{data.blockages.map((marker) => <li key={`${marker.sessionId}-${marker.sequence}`}>
            <a href={`/?session=${marker.sessionId}&at=${marker.sequence}`}>{marker.comment || `Blocage · ${marker.size} × ${marker.size}`}</a>
            <span> · {date.format(new Date(marker.timestamp))}</span>
          </li>)}</ul> : <p>Aucun blocage enregistré.</p>}
        </section>
        <section>
          <h2>Révision</h2>
          {data.review.length ? <ul>{data.review.map((item) => <li key={item.exerciseId}>
            <a href={`/?learning=1&exercise=${item.exerciseId}`}>Reprendre l’exercice</a>
            <span> · {item.due ? "À revoir maintenant" : `À revoir le ${date.format(item.dueAt)}`}</span>
          </li>)}</ul> : <p>Les exercices terminés apparaîtront ici.</p>}
          <p>Exercices réussis · {data.exerciseStats.correct} / {data.exerciseStats.attempts}</p>
          <p>Réussis sans indice · {data.exerciseStats.unaided}</p>
          <p>Temps moyen par réponse · {duration(data.exerciseStats.averageMs)}</p>
          {data.mistakes.length > 0 && <details>
            <summary>Réponses incorrectes</summary>
            <ul>{data.mistakes.map((item, index) => <li key={`${item.exerciseId}-${item.at}-${index}`}>
              <a href={`/?learning=1&exercise=${item.exerciseId}`}>{date.format(item.at)}</a>
              <span> · {item.useful ? "Une élimination était possible" : "Aucune élimination n’était possible"}</span>
            </li>)}</ul>
          </details>}
        </section>
        <section>
          <h2>Feedback du professeur</h2>
          {data.feedback.length ? <ul>{data.feedback.map((item) => <li key={item.id}>
            <p>{item.text}</p>
            <a href={`/?session=${item.sessionId}&at=latest`}>Revoir cette partie</a>
          </li>)}</ul> : <p>Aucun commentaire enregistré.</p>}
        </section>
        <section>
          <h2>Parties et techniques</h2>
          <p>Parties terminées · {data.completed}, dont {data.withoutHint} sans indice.</p>
          <ul>{data.sizes.filter(({ completed }) => completed > 0).map((size) => <li key={size.size}>
            {size.size} × {size.size} · {size.completed} terminées · {duration(size.averageMs)} en moyenne
          </li>)}</ul>
          {!!Object.keys(data.skills).length && <ul>{Object.entries(data.skills).map(([technique, skill]) => <li key={technique}>
            {technique} · {skill.declared} déclarées · {skill.confirmed} déductions moteur appliquées
          </li>)}</ul>}
          <ul>{data.sessions.map((session) => <li key={session.sessionId}>
            <a href={`/?session=${session.sessionId}&at=${session.sequence}`}>{session.size} × {session.size} · {date.format(new Date(session.timestamp))}</a>
            <span> · {session.imported ? "Archive" : session.sandbox ? "Copie" : labels[session.status]} · {duration(session.elapsedMs)}</span>
          </li>)}</ul>
        </section>
      </div>}
  </main>;
}
