import { type ReactNode } from "react";
import type { GameView } from "../session/game.ts";
import type { useLocalGame } from "./use-local-game.ts";
import { symbol } from "../sudoku/sizes.ts";
import type { Chain } from "../contracts/game.ts";
import { GameIcon } from "./game-icon.tsx";

type Play = ReturnType<typeof useLocalGame>["play"];
const zoneNames = { row: "ligne", column: "colonne", block: "bloc" };
const notation = ({ row, column }: { row: number; column: number }) => `L${row + 1}C${column + 1}`;

export function hintLayer({ hint }: Pick<GameView, "hint">): Chain | null {
  if (!hint) return null;
  const { details } = hint;
  return {
    color: "green",
    units: [details.zone],
    cells: details.cells,
    links: details.links,
    targets: [
      ...(details.placements ?? []).map((mark) => ({ ...mark, effect: "place" as const })),
      ...(details.eliminations ?? []).map((mark) => ({ ...mark, effect: "eliminate" as const })),
    ],
  };
}

export function hintProblem({ reason, cell }: NonNullable<GameView["hintIssue"]>) {
  switch (reason) {
    case "hint_conflict":
      return "Deux chiffres identiques se trouvent dans une même ligne, colonne ou un même bloc. Vérifie tes placements.";
    case "hint_contradiction":
      return cell ? `${notation(cell)} n’a plus de candidat. Vérifie les chiffres qui bloquent cette case.`
        : "La grille n’a plus de solution avec les chiffres placés. Reviens à une étape antérieure pour vérifier ton raisonnement.";
    case "hint_search_limit":
      return "Le moteur a atteint sa limite de calcul. Il n’a pas pu vérifier cet état.";
    case "hint_unavailable":
      return "Le moteur ne trouve aucune déduction avec les techniques disponibles.";
  }
}

export function HintPanel({ game, play, busy, comment }: { game: GameView; play: Play; busy: boolean; comment: ReactNode }) {
  const hint = game.hint;
  return <section className="game-aid" aria-label="Indices logiques">
    <div className="game-aid-buttons">
      {hint?.level === 6
        ? <button disabled={busy || game.status !== "running"} onClick={() => play({ type: "APPLY_HINT" })}>Appliquer l’indice</button>
        : <button disabled={busy || game.status !== "running"} aria-label={hint ? undefined : "Demander un indice"}
            onClick={() => play({ type: "REQUEST_HINT" })}>
          <GameIcon name="hint" />{hint ? "Indice suivant" : "Indice"}
        </button>}
      {comment}
    </div>
    {game.hintIssue && <p className="notice" role="status">{hintProblem(game.hintIssue)}</p>}
    {game.status === "paused" && <p>Reprends la partie pour demander un indice.</p>}
    {hint && <HintDetails hint={hint} />}
  </section>;
}

export function HintDetails({ hint }: { hint: NonNullable<GameView["hint"]> }) {
  const { details } = hint;
  return <div className="hint" aria-live="polite">
    <p>Niveau {hint.level} sur 6</p>
    <p>Observe la {zoneNames[details.zone.kind]} {details.zone.index + 1}
      {details.digit ? ` et le chiffre ${symbol(details.digit)}` : ""}.</p>
    {details.name && <p>{details.name}</p>}
    {details.explanation && <p>{details.explanation}</p>}
    {!!details.targets?.length && <p>Cibles {details.targets.map(notation).join(", ")}</p>}
    {details.placements?.map((mark) => <p key={notation(mark)}>Placer {symbol(mark.digit)} en {notation(mark)}.</p>)}
    {details.eliminations?.map((mark) => <p key={`${notation(mark)}-${symbol(mark.digit)}`}>Éliminer {symbol(mark.digit)} de {notation(mark)}.</p>)}
  </div>;
}
