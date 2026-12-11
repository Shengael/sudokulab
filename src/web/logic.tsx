import { useState, type ReactNode } from "react";
import type { GameView } from "../session/game.ts";
import type { useGame } from "./use-game.ts";
import type { Chain } from "../contracts/game.ts";
import { GameIcon } from "./game-icon.tsx";

type Play = ReturnType<typeof useGame>["play"];
const zoneNames = { row: "ligne", column: "colonne", block: "bloc" };
const judgments: Record<string, string> = {
  valid: "valide", invalid: "invalide", not_evaluated: "non évaluée", inconsistent_board: "grille insoluble",
};
const notation = ({ row, column }: { row: number; column: number }) => `L${row + 1}C${column + 1}`;

export function hintLayer(game: GameView): Chain | null {
  const hint = game.hint;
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

function hintProblem({ reason, cell }: NonNullable<GameView["hintIssue"]>) {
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

export function HintPanel({ game, play, busy, blockage }: { game: GameView; play: Play; busy: boolean; blockage: ReactNode }) {
  const hint = game.hint;
  const details = hint?.details;
  return <section className="game-aid" aria-label="Indices logiques">
    <div className="game-aid-buttons">
      {hint?.level === 6
        ? <button disabled={busy || game.status !== "running"} onClick={() => play({ type: "APPLY_HINT" })}>Appliquer l’indice</button>
        : <button disabled={busy || game.status !== "running"} aria-label={hint ? undefined : "Demander un indice"}
            onClick={() => play({ type: "REQUEST_HINT" })}>
          <GameIcon name="hint" />{hint ? "Indice suivant" : "Indice"}
        </button>}
      {blockage}
    </div>
    {game.hintIssue && <p className="notice" role="status">{hintProblem(game.hintIssue)}</p>}
    {game.status === "paused" && <p>Reprends la partie pour demander un indice.</p>}
    {hint && details && <div className="hint" aria-live="polite">
      <p>Niveau {hint.level} sur 6</p>
      <p>Observe la {zoneNames[details.zone.kind]} {details.zone.index + 1}
        {details.digit ? ` et le chiffre ${details.digit}` : ""}.</p>
      {details.name && <p>{details.name}</p>}
      {details.explanation && <p>{details.explanation}</p>}
      {!!details.targets?.length && <p>Cibles {details.targets.map(notation).join(", ")}</p>}
      {details.placements?.map((mark) => <p key={notation(mark)}>Placer {mark.digit} en {notation(mark)}.</p>)}
      {details.eliminations?.map((mark) => <p key={`${notation(mark)}-${mark.digit}`}>Éliminer {mark.digit} de {notation(mark)}.</p>)}
    </div>}
  </section>;
}

export function HypothesisValidation({ game, hypothesisId }: { game: GameView; hypothesisId: string }) {
  const [result, setResult] = useState<{ proof: string; conclusion: string; alternative?: { explanation: string } } | null>(null);
  const [error, setError] = useState(false);
  async function check() {
    try {
      const response = await fetch(`/api/sessions/${game.sessionId}/hypotheses/${hypothesisId}/validation?at=${game.sequence}`);
      if (!response.ok) throw new Error("Validation unavailable");
      setResult(await response.json());
      setError(false);
    } catch {
      setError(true);
    }
  }
  return <div className="hint">
    <button onClick={() => void check()}>Vérifier l’hypothèse</button>
    {result && <div role="status">
      <p>Conclusion {judgments[result.conclusion]}.</p>
      <p>Justification {judgments[result.proof]}.</p>
      {result.alternative && <p>Autre piste · {result.alternative.explanation}</p>}
    </div>}
    {error && <p role="alert">La vérification a échoué.</p>}
  </div>;
}
