import { useId } from "react";
import type { Chain } from "../contracts/game.ts";
import type { GameView } from "../session/game.ts";
import { symbol } from "../sudoku/sizes.ts";

type Layer = { id: string; chain: Chain };
type Mark = NonNullable<Chain["candidates"]>[number];
const colors = { green: "#1d7051", blue: "#1d56a1", orange: "#9b4800", purple: "#713d93" };

export function ReasoningOverlay({ game, player, teacher, engine }: { game: Pick<GameView, "puzzle">; player: Layer[]; teacher: Layer[]; engine: Layer[] }) {
  const { size, blockRows, blockColumns } = game.puzzle;
  const marker = useId();
  function point({ row, column, digit }: Mark) {
    const width = size === 16 ? 4 : 3;
    return { x: column + ((digit - 1) % width + 0.5) / width,
      y: row + (Math.floor((digit - 1) / width) + 0.5) / Math.ceil(size / width) };
  }
  function layer(entries: Layer[], name: string, defaultColor: string) {
    if (!entries.length) return null;
    return <g role="img" aria-label={name}>{entries.map(({ id, chain }) => {
      const ink = chain.color ? colors[chain.color] : defaultColor;
      return <g key={id} stroke={ink} fill="none" strokeWidth="0.045">
        {(chain.units ?? []).map(({ kind, index }, key) => {
          const columns = size / blockColumns;
          const x = kind === "column" ? index : kind === "block" ? index % columns * blockColumns : 0;
          const y = kind === "row" ? index : kind === "block" ? Math.floor(index / columns) * blockRows : 0;
          return <rect key={key} x={x + 0.05} y={y + 0.05}
            width={(kind === "column" ? 1 : kind === "block" ? blockColumns : size) - 0.1}
            height={(kind === "row" ? 1 : kind === "block" ? blockRows : size) - 0.1} rx="0.08" fill={ink} fillOpacity="0.10" />;
        })}
        {(chain.cells ?? []).map(({ row, column }, key) =>
          <rect key={key} x={column + 0.07} y={row + 0.07} width="0.86" height="0.86" rx="0.1" fill={ink} fillOpacity="0.10" />)}
        {(chain.links ?? []).map(({ from, to, strength }, key) => {
          const start = point(from);
          const end = point(to);
          return <line key={key} x1={start.x} y1={start.y} x2={end.x} y2={end.y}
            strokeDasharray={strength === "weak" ? "0.12 0.08" : undefined}
            markerEnd={strength === "arrow" ? `url(#${marker})` : undefined} />;
        })}
        {(chain.candidates ?? []).map((candidate, key) => {
          const { x, y } = point(candidate);
          return <g key={key}>
            <circle cx={x} cy={y} r="0.13" fill="#fffefa" />
            <text x={x} y={y} fill={ink} stroke="none" textAnchor="middle" dominantBaseline="central" fontSize="0.18">{symbol(candidate.digit)}</text>
          </g>;
        })}
        {(chain.targets ?? []).map((target, key) => {
          const { x, y } = point(target);
          return <g key={key}>
            <circle cx={x} cy={y} r="0.15" fill="#fffefa" />
            <text x={x} y={y} fill={ink} stroke="none" textAnchor="middle" dominantBaseline="central" fontSize="0.21">
              {target.effect === "place" ? "+" : "−"}{symbol(target.digit)}
            </text>
          </g>;
        })}
      </g>;
    })}</g>;
  }
  if (!player.length && !teacher.length && !engine.length) return null;
  return <svg className="reasoning-overlay" viewBox={`0 0 ${size} ${size}`}>
    <defs><marker id={marker} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto" viewBox="0 0 6 6">
      <path d="M0 0 L6 3 L0 6 Z" fill="context-stroke" />
    </marker></defs>
    {layer(player, "Couche joueur", colors.purple)}
    {layer(teacher, "Couche professeur", colors.blue)}
    {layer(engine, "Couche moteur", colors.green)}
  </svg>;
}
