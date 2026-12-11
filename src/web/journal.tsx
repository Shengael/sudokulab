import { useEffect, useRef, useState } from "react";
import { describeEvent, elapsedLabel } from "../session/journal.ts";
import { ReasoningOverlay } from "./reasoning.tsx";
import type { GameEvent, GameView } from "../session/game.ts";
import { Popup } from "./popup.tsx";
import { GameIcon } from "./game-icon.tsx";
import { useTimeline } from "./timeline.ts";

function Preview({ state, event }: { state: GameView; event: GameEvent }) {
  const { puzzle, tiles } = state;
  const action = event.type === "ACTION" ? event.data.action : null;
  const player = action && "hypothesisId" in action
    ? state.hypotheses.filter((item) => item.id === action.hypothesisId && item.boardRevision === state.boardRevision) : [];
  const teacher = action?.type === "SET_ANNOTATION"
    ? state.annotations.filter((item) => item.id === action.annotationId && item.boardRevision === state.boardRevision) : [];
  return <div className="journal-preview"><svg role="img" aria-label="Aperçu de la grille" viewBox={`0 0 ${puzzle.size} ${puzzle.size}`}>
    <rect width={puzzle.size} height={puzzle.size} fill="#fffefa" />
    {tiles.flatMap((line, row) => line.map(({ value, notes }, column) => {
      const given = Boolean(puzzle.initialGrid[row][column]);
      return <g key={`${row},${column}`}>
        <rect x={column} y={row} width="1" height="1" fill={given ? "#e5ebe3" : "none"} stroke="#aab4aa" strokeWidth="0.025" />
        {value ? <text x={column + 0.5} y={row + 0.66} textAnchor="middle" fontSize="0.48" fill="#21382d">{value}</text> :
          notes.map((digit) => <text key={digit} x={column + ((digit - 1) % 3 + 0.5) / 3}
            y={row + (Math.floor((digit - 1) / 3) + 0.72) / Math.ceil(puzzle.size / 3)} textAnchor="middle" fontSize="0.21" fill="#3c5447">{digit}</text>)}
      </g>;
    }))}
    {Array.from({ length: puzzle.size + 1 }, (_, index) => <g key={index} stroke="#526357" strokeWidth="0.045">
      {index % puzzle.blockRows === 0 && <path d={`M0 ${index} H${puzzle.size}`} />}
      {index % puzzle.blockColumns === 0 && <path d={`M${index} 0 V${puzzle.size}`} />}
    </g>)}
  </svg>
    <ReasoningOverlay game={state} player={player} teacher={teacher} engine={[]} />
  </div>;
}

export function Journal({ game, inspect, restore }: {
  game: GameView;
  inspect: (at: number) => void;
  restore?: (at: number) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [all, setAll] = useState(false);
  const [count, setCount] = useState(12);
  const feed = useRef<HTMLDivElement>(null);
  const { records, error } = useTimeline(game.sessionId, opened ? game.sequence : 0);
  const relevant = records.filter(({ event }) => all || !describeEvent(event).minor);
  const last = relevant.at(-1)?.event.sequence;
  useEffect(() => {
    if (opened && last && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [opened, last, all]);
  return <Popup title="Journal" icon={<GameIcon name="journal" />} onOpenChange={setOpened}>{(close) => <>
    <div className="journal-toolbar">
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Toutes les actions</label>
      {relevant.length > count && <button onClick={() => setCount((value) => value + 12)}>Afficher les messages précédents</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!records.length && !error && <p role="status">Chargement du journal…</p>}
    <div className="journal-feed" ref={feed}>
      {relevant.slice(-count).map(({ event, state }) => {
        const content = describeEvent(event);
        return <article className={content.authored ? "journal-message authored" : "journal-message"} key={event.sequence}>
          <div className="journal-message-meta"><span>{content.authored ? "Toi" : "Journal"}</span><time>{elapsedLabel(event.elapsedMs)}</time></div>
          <strong>{content.title}</strong>
          {content.detail && <p>{content.detail}</p>}
          <Preview state={state} event={event} />
          <div className="buttons">
            <button onClick={() => { close(); inspect(event.sequence); }}>Voir cet état</button>
            {restore && event.sequence < game.sequence &&
              <button onClick={() => { close(); restore(event.sequence); }}>Reprendre ici</button>}
          </div>
        </article>;
      })}
    </div>
  </>}</Popup>;
}
