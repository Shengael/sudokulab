import { useEffect, useRef, useState } from "react";
import { describeEvent, elapsedLabel } from "../session/journal.ts";
import { symbol } from "../sudoku/sizes.ts";
import type { GameEvent, GameView } from "../session/game.ts";
import { Popup } from "./popup.tsx";
import { GameIcon } from "./game-icon.tsx";
import { BlockageTraining } from "./blockage-training.tsx";
import { useTimeline } from "./timeline.ts";

function Preview({ state }: { state: GameView }) {
  const { puzzle, tiles } = state;
  const notesSide = puzzle.size === 16 ? 4 : 3;
  return <div className="journal-preview"><svg role="img" aria-label="Aperçu de la grille" viewBox={`0 0 ${puzzle.size} ${puzzle.size}`}>
    <rect width={puzzle.size} height={puzzle.size} fill="#fffefa" />
    {tiles.flatMap((line, row) => line.map(({ value, notes }, column) => {
      const given = Boolean(puzzle.initialGrid[row][column]);
      return <g key={`${row},${column}`}>
        <rect x={column} y={row} width="1" height="1" fill={given ? "#e5ebe3" : "none"} stroke="#aab4aa" strokeWidth="0.025" />
        {value ? <text x={column + 0.5} y={row + 0.66} textAnchor="middle" fontSize="0.48" fill="#21382d">{symbol(value)}</text> :
          notes.map((digit) => <text key={digit} x={column + ((digit - 1) % notesSide + 0.5) / notesSide}
            y={row + (Math.floor((digit - 1) / notesSide) + 0.72) / Math.ceil(puzzle.size / notesSide)} textAnchor="middle" fontSize="0.21" fill="#3c5447">{symbol(digit)}</text>)}
      </g>;
    }))}
    {Array.from({ length: puzzle.size + 1 }, (_, index) => <g key={index} stroke="#526357" strokeWidth="0.045">
      {index % puzzle.blockRows === 0 && <path d={`M0 ${index} H${puzzle.size}`} />}
      {index % puzzle.blockColumns === 0 && <path d={`M${index} 0 V${puzzle.size}`} />}
    </g>)}
  </svg>
  </div>;
}

export function Journal({ game, inspect, restore, localEvents }: {
  game: GameView;
  localEvents: GameEvent[];
  inspect: (at: number) => void;
  restore?: (at: number) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [training, setTraining] = useState<GameView | null>(null);
  const [all, setAll] = useState(false);
  const [count, setCount] = useState(12);
  const feed = useRef<HTMLDivElement>(null);
  const records = useTimeline(opened ? game.sequence : 0, localEvents);
  const relevant = records.filter(({ event }) => all || !describeEvent(event).minor);
  const last = relevant.at(-1)?.event.sequence;
  useEffect(() => {
    if (opened && last && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [opened, last, all]);
  return <Popup title="Journal" icon={<GameIcon name="journal" />} onOpenChange={(open) => {
    setOpened(open);
    if (!open) setTraining(null);
  }}>{(close) => training ? <BlockageTraining state={training} back={() => setTraining(null)} /> : <>
    <div className="journal-toolbar">
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Toutes les actions</label>
      {relevant.length > count && <button onClick={() => setCount((value) => value + 12)}>Afficher les messages précédents</button>}
    </div>
    <div className="journal-feed" ref={feed}>
      {relevant.slice(-count).map(({ event, state }) => {
        const content = describeEvent(event);
        return <article className={content.authored ? "journal-message authored" : "journal-message"} key={event.sequence}>
          <div className="journal-message-meta"><span>{content.authored ? "Toi" : "Journal"}</span><time>{elapsedLabel(event.elapsedMs)}</time></div>
          <strong>{content.title}</strong>
          {content.detail && <p>{content.detail}</p>}
          <Preview state={state} />
          <div className="buttons">
            <button onClick={() => { close(); inspect(event.sequence); }}>Voir cet état</button>
            {event.type === "ACTION" && event.data.action.type === "MARK_STUCK" && event.data.result.outcome === "applied" &&
              <button onClick={() => setTraining(state)}>S’entraîner depuis ce blocage</button>}
            {restore && event.sequence < game.sequence &&
              <button onClick={() => { close(); restore(event.sequence); }}>Reprendre ici</button>}
          </div>
        </article>;
      })}
    </div>
  </>}</Popup>;
}
