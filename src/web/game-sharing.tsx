import { useState } from "react";
import type { Puzzle } from "../contracts/game.ts";
import type { GameEvent } from "../session/game.ts";
import { compactJournal, fullArchive } from "../session/local-export.ts";
import { encodeGrid } from "../sudoku/share-code.ts";
import { Popup } from "./popup.tsx";

export function GameSharing({ puzzle, events, elapsedMs, disabled = false }: {
  puzzle: Puzzle; events: GameEvent[]; elapsedMs: number | (() => number); disabled?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [linkMessage, setLinkMessage] = useState("");
  const [manual, setManual] = useState("");
  const link = () => new URL(`./#g=${encodeGrid(puzzle)}`, location.href).href;

  async function copy(value: string, confirmation: string) {
    setManual("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage(confirmation);
    } catch {
      setManual(value);
      setMessage("Sélectionne le texte pour le copier.");
    }
  }

  function download() {
    try {
      const archive = fullArchive(events);
      const url = URL.createObjectURL(new Blob([JSON.stringify(archive)], { type: "application/json" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `sudoku-${archive.sessionId}.json`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Journal exporté.");
    } catch {
      setMessage("Impossible d’exporter le journal.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Sudoku Lab", url: link() });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setLinkMessage("Utilise Copier le lien pour envoyer cette grille.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link());
      setLinkMessage("Lien copié.");
    } catch {
      setLinkMessage("Sélectionne le lien pour le copier.");
    }
  }

  return <>
    <button disabled={disabled || !events.length} onClick={() => void copy(
      compactJournal(events, typeof elapsedMs === "function" ? elapsedMs() : elapsedMs), "Partie copiée.",
    )}>Copier la partie</button>
    <button disabled={disabled || !events.length} onClick={download}>Exporter le journal</button>
    {puzzle.size !== 8 && <Popup title="Partager la grille" onOpenChange={(open) => { if (open) setLinkMessage(""); }}>{() => <div className="popup-fields">
      <label>Lien de la grille<input readOnly value={link()} onFocus={(event) => event.currentTarget.select()} /></label>
      <button onClick={() => void copyLink()}>Copier le lien</button>
      {typeof navigator.share === "function" && <button className="primary" onClick={() => void share()}>Envoyer le lien</button>}
      {linkMessage && <p role="status">{linkMessage}</p>}
    </div>}</Popup>}
    {message && <span className="copy-result" role="status">{message}</span>}
    {manual && <textarea aria-label="Texte à copier" readOnly value={manual} onFocus={(event) => event.currentTarget.select()} />}
  </>;
}
