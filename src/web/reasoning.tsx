import { useId, useState } from "react";
import type { Chain } from "../contracts/game.ts";
import type { GameView } from "../session/game.ts";
import type { Hypothesis } from "../session/reasoning.ts";
import type { useGame } from "./use-game.ts";

type Play = ReturnType<typeof useGame>["play"];
type Layer = { id: string; chain: Chain };
type Mark = NonNullable<Chain["candidates"]>[number];
type Strength = NonNullable<Chain["links"]>[number]["strength"];
const status = { draft: "Brouillon", abandoned: "Abandonnée", applied: "Appliquée" };
const colors = { green: "#1d7051", blue: "#1d56a1", orange: "#9b4800", purple: "#713d93" };

export function ReasoningOverlay({ game, player, teacher, engine }: { game: Pick<GameView, "puzzle">; player: Layer[]; teacher: Layer[]; engine: Layer[] }) {
  const { size, blockRows, blockColumns } = game.puzzle;
  const marker = useId();
  function point({ row, column, digit }: Mark) {
    return { x: column + ((digit - 1) % 3 + 0.5) / 3, y: row + (Math.floor((digit - 1) / 3) + 0.5) / (size <= 6 ? 2 : 3) };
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
            <text x={x} y={y} fill={ink} stroke="none" textAnchor="middle" dominantBaseline="central" fontSize="0.18">{candidate.digit}</text>
          </g>;
        })}
        {(chain.targets ?? []).map((target, key) => {
          const { x, y } = point(target);
          return <g key={key}>
            <circle cx={x} cy={y} r="0.15" fill="#fffefa" />
            <text x={x} y={y} fill={ink} stroke="none" textAnchor="middle" dominantBaseline="central" fontSize="0.21">
              {target.effect === "place" ? "+" : "−"}{target.digit}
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

export function HypothesisList({ game, selected, select }: {
  game: GameView; selected: string | null; select: (id: string) => void;
}) {
  return <ul className="reasoning-list">{game.hypotheses.map((item, index) => <li key={item.id}>
    <button aria-pressed={selected === item.id} onClick={() => select(item.id)}>
      {item.technique ?? `Hypothèse ${index + 1}`}
    </button>
    <span>{status[item.status]}</span>
    {item.boardRevision !== game.boardRevision && <span className="muted">Ancienne révision</span>}
    {item.comment && <p>{item.comment}</p>}
  </li>)}</ul>;
}

export function HypothesisEditor({ game, hypothesis, play, busy }: {
  game: GameView; hypothesis: Hypothesis; play: Play; busy: boolean;
}) {
  const [strength, setStrength] = useState<Strength>("strong");
  const [effect, setEffect] = useState<"chain" | "place" | "eliminate">("chain");
  const [comment, setComment] = useState(hypothesis.comment ?? "");
  const [technique, setTechnique] = useState(hypothesis.technique ?? "");
  const [confidence, setConfidence] = useState<NonNullable<Hypothesis["confidence"]> | "">(hypothesis.confidence ?? "");
  const current = game.selection.at(-1);
  const details = {
    technique: technique.trim() || undefined, comment: comment.trim() || undefined, confidence: confidence || undefined,
  };

  function save(chain: Chain) {
    play({
      type: "SAVE_HYPOTHESIS", hypothesisId: hypothesis.id, expectedBoardRevision: game.boardRevision,
      chain, ...details,
    });
  }
  function mark(digit: number) {
    if (!current) return;
    const candidate = { ...current, digit };
    const chain = hypothesis.chain;
    if (effect === "chain") {
      const previous = chain.candidates?.at(-1);
      const links = chain.links ?? [];
      save({
        ...chain,
        candidates: [...(chain.candidates ?? []), candidate],
        links: previous ? [...links, { from: previous, to: candidate, strength }] : links,
      });
    } else {
      save({ ...chain, targets: [...(chain.targets ?? []), { ...candidate, effect }] });
    }
  }
  if (hypothesis.status !== "draft") return null;
  if (hypothesis.boardRevision !== game.boardRevision) return <button disabled={busy}
    onClick={() => play({ type: "ABANDON_HYPOTHESIS", hypothesisId: hypothesis.id, ...details })}>Abandonner</button>;
  return <div className="reasoning-editor">
    <div className="reasoning-fields">
      <label>Action<select value={effect} onChange={(event) => {
        const value = event.target.value;
        if (value === "chain" || value === "place" || value === "eliminate") setEffect(value);
      }}>
        <option value="chain">Ajouter à la chaîne</option><option value="place">Proposer un placement</option><option value="eliminate">Proposer une élimination</option>
      </select></label>
      <label>Lien<select value={strength} onChange={(event) => setStrength(event.target.value as Strength)}>
        <option value="strong">Fort</option><option value="weak">Faible</option><option value="arrow">Flèche</option>
      </select></label>
      <label>Couleur<select value={hypothesis.chain.color ?? "purple"} disabled={busy} onChange={(event) =>
        save({ ...hypothesis.chain, color: event.target.value as Chain["color"] })}>
        <option value="purple">Violet</option><option value="green">Vert</option><option value="orange">Orange</option><option value="blue">Bleu</option>
      </select></label>
    </div>
    <div className="number-pad" style={{ gridTemplateColumns: `repeat(${game.puzzle.size}, 1fr)` }}>
      {Array.from({ length: game.puzzle.size }, (_, i) => <button key={i} aria-label={`Candidat ${i + 1}`}
        disabled={busy || !current} onClick={() => mark(i + 1)}>{i + 1}</button>)}
    </div>
    <div className="buttons">
      <button disabled={busy || !current} onClick={() => current && save({
        ...hypothesis.chain, cells: [...(hypothesis.chain.cells ?? []), current],
      })}>Marquer la case</button>
      {(["row", "column", "block"] as const).map((kind) => <button key={kind} disabled={busy || !current} onClick={() => {
        if (!current) return;
        const { blockRows, blockColumns, size } = game.puzzle;
        const index = kind === "row" ? current.row : kind === "column" ? current.column :
          Math.floor(current.row / blockRows) * (size / blockColumns) + Math.floor(current.column / blockColumns);
        save({ ...hypothesis.chain, units: [...(hypothesis.chain.units ?? []), { kind, index }] });
      }}>{kind === "row" ? "Ligne" : kind === "column" ? "Colonne" : "Bloc"}</button>)}
      <button disabled={busy || !(hypothesis.chain.candidates?.length)} onClick={() => save({
        ...hypothesis.chain, candidates: hypothesis.chain.candidates?.slice(0, -1), links: hypothesis.chain.links?.slice(0, -1),
      })}>Retirer le dernier candidat</button>
    </div>
    <details className="hypothesis-details">
      <summary>Commenter la réflexion</summary>
      <div className="popup-fields">
        <label>Technique supposée<input list="techniques-logiques" maxLength={80} value={technique} onChange={(event) => setTechnique(event.target.value)} /></label>
        <datalist id="techniques-logiques">
          <option value="naked_single">Single nu</option><option value="hidden_single">Single caché</option>
          <option value="pointing">Pointing</option><option value="claiming">Claiming</option>
          <option value="skyscraper">Skyscraper</option><option value="remote_pair">Paire distante</option>
        </datalist>
        <label>Confiance<select value={confidence} onChange={(event) => {
          const value = event.target.value;
          if (value === "" || value === "uncertain" || value === "probable" || value === "certain") setConfidence(value);
        }}>
          <option value="">Non renseignée</option><option value="uncertain">Incertain</option>
          <option value="probable">Probable</option><option value="certain">Certain</option>
        </select></label>
        <label>Commentaire de l’hypothèse<textarea value={comment} maxLength={2000} onChange={(event) => setComment(event.target.value)} /></label>
        <button disabled={busy} onClick={() => save(hypothesis.chain)}>Enregistrer le commentaire</button>
      </div>
    </details>
    <div className="buttons">
      <button disabled={busy || !hypothesis.chain.targets?.length} onClick={() => play({
        type: "APPLY_HYPOTHESIS", hypothesisId: hypothesis.id, expectedBoardRevision: game.boardRevision, ...details,
      })}>Appliquer les cibles</button>
      <button disabled={busy} onClick={() => play({ type: "ABANDON_HYPOTHESIS", hypothesisId: hypothesis.id, ...details })}>Abandonner</button>
    </div>
  </div>;
}
