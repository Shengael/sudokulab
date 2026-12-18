import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Difficulty } from "../contracts/game.ts";
import { decodeGrid } from "../sudoku/share-code.ts";
import { gameSizes, levelLabels, symbol, type GameSize } from "../sudoku/sizes.ts";
import type { GameView } from "../session/game.ts";
import { Grid } from "./board.tsx";
import { HintPanel, hintLayer } from "./logic.tsx";
import { ReasoningOverlay } from "./reasoning.tsx";
import { ReplayControls, useReplay } from "./replay.tsx";
import { arrows } from "./intent.ts";
import { useLocalGame } from "./use-local-game.ts";
import { ImageImport } from "./image-import.tsx";
import { GameSharing } from "./game-sharing.tsx";
import { SiteNavigation, SudokuMark } from "./navigation.tsx";
import { keyIntent, loadBindings } from "./keyboard.ts";
import { Journal } from "./journal.tsx";
import { Popup } from "./popup.tsx";
import { KeyboardSettings } from "./keyboard-settings.tsx";
import { GameIcon } from "./game-icon.tsx";

type Play = ReturnType<typeof useLocalGame>["play"];
function Clock({ game, receivedAt, toggle }: { game: GameView; receivedAt: number; toggle?: () => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!game.timerRunning) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [game.timerRunning]);
  const elapsed = Math.floor((game.elapsedMs + (game.timerRunning ? Math.max(0, now - receivedAt) : 0)) / 1000);
  const display = <time className="clock" aria-label="Temps de jeu">
    {Math.floor(elapsed / 60).toString().padStart(2, "0")}:{(elapsed % 60).toString().padStart(2, "0")}
  </time>;
  if (!toggle) return display;
  return <button className="clock-button" aria-label={game.status === "paused" ? "Reprendre" : "Pause"} onClick={toggle}>
    <GameIcon name={game.status === "paused" ? "resume" : "pause"} />{display}
  </button>;
}

function useKeyboard(size: number | undefined, play: Play, bindings: readonly string[], finished: boolean) {
  useEffect(() => {
    if (!size) return;
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select") || target.closest("dialog[open], .game-menu[open]"))) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && key === "z") {
        event.preventDefault();
        play({ type: event.shiftKey ? "REDO" : "UNDO" });
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const intent = size === 16 && /^[A-G]$/.test(event.key)
        ? { type: "USE_DIGIT", digit: 10 + event.key.charCodeAt(0) - 65 } as const
        : keyIntent(key, bindings);
      if (finished && intent?.type !== "UNDO" && intent?.type !== "REDO") return;
      if (intent) {
        event.preventDefault();
        if (intent.type !== "TOGGLE_CLOCK" || !event.repeat) play(intent);
        return;
      }
      if (key === "escape") {
        play({ type: "CLEAR_SELECTION" });
      } else {
        const direction = arrows.find((arrow) => arrow === key);
        if (!direction) return;
        event.preventDefault();
        play({ type: "MOVE_SELECTION", direction, extend: event.shiftKey });
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [size, play, bindings, finished]);
}

function NewGame({ create, disabled, size: initialSize, difficulty: initialDifficulty, notes: initialNotes }: {
  create: ReturnType<typeof useLocalGame>["create"];
  disabled: boolean;
  size: GameSize;
  difficulty: Difficulty;
  notes: boolean;
}) {
  const [size, setSize] = useState(initialSize);
  const [difficulty, setDifficulty] = useState(initialDifficulty);
  const [startNotes, setStartNotes] = useState<boolean | null>(null);
  const [seed, setSeed] = useState("");
  return <Popup title="Nouvelle partie" disabled={disabled} primary>{(close) =>
    <form className="popup-fields" onSubmit={(event) => {
      event.preventDefault();
      close();
      void create(size, difficulty, seed.trim() || undefined, startNotes ?? initialNotes);
    }}>
      <label>Taille
        <select value={size} onChange={(event) => {
          const value = gameSizes.find((item) => item === Number(event.currentTarget.value));
          if (value) setSize(value);
        }}>
          {gameSizes.map((value) => <option key={value} value={value}>{value} × {value}</option>)}
        </select>
      </label>
      <label>Difficulté
        <select value={difficulty} onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === "easy" || value === "intermediate" || value === "hard" || value === "expert") setDifficulty(value);
        }}>
          {Object.entries(levelLabels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={startNotes ?? initialNotes}
        onChange={(event) => setStartNotes(event.target.checked)} /> Remplir les notes au départ</label>
      <details>
        <summary>Graine</summary>
        <label>Graine (facultative)<input value={seed} onChange={(event) => setSeed(event.target.value)} maxLength={120} /></label>
      </details>
      <button className="primary" type="submit" disabled={disabled}>Jouer en {size} × {size}</button>
    </form>
  }</Popup>;
}

function RecordNote({ play }: { play: Play }) {
  const [comment, setComment] = useState("");
  const text = comment.trim();
  return <Popup title="Ajouter un commentaire" icon={<GameIcon name="journal" />}>{(close) =>
    <form className="popup-fields" onSubmit={(event) => {
      event.preventDefault();
      if (!text) return;
      play({ type: "COMMENT", text });
      setComment("");
      close();
    }}>
      <label>Commentaire<textarea autoFocus rows={3} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} /></label>
      <button className="primary" type="submit" disabled={!text}>Enregistrer le commentaire</button>
    </form>
  }</Popup>;
}

function closePartieMenu(menu: HTMLDetailsElement) {
  menu.open = false;
  menu.querySelector<HTMLElement>(":scope > summary")?.focus();
}

function PartieMenu({ children }: { children?: ReactNode }) {
  const menuRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    function dismissOutside(event: PointerEvent) {
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }
    function dismissAfterDialog() {
      if (menu?.open) queueMicrotask(() => closePartieMenu(menu));
    }
    document.addEventListener("pointerdown", dismissOutside);
    menu.addEventListener("close", dismissAfterDialog, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      menu.removeEventListener("close", dismissAfterDialog, true);
    };
  }, []);
  return <details className="game-menu" ref={menuRef} onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }} onKeyDown={(event) => {
    if (event.key !== "Escape" || !event.currentTarget.open || event.currentTarget.querySelector("dialog[open]")) return;
    event.preventDefault();
    closePartieMenu(event.currentTarget);
  }}>
    <summary><GameIcon name="menu" />Partie</summary>
    <div className="game-menu-items">{children}<SiteNavigation /></div>
  </details>;
}

function GameSettings({ game, play, bindings, setBindings, replaying }: {
  game: GameView; play: Play; bindings: readonly string[]; setBindings: (keys: readonly string[]) => void; replaying: boolean;
}) {
  return <Popup title="Réglages">{() => <>
    <label className="check"><input type="checkbox" disabled={replaying} checked={game.autoHighlight} onChange={(event) => play({ type: "SET_AUTO_HIGHLIGHT", enabled: event.target.checked })} /> Repérage des chiffres</label>
    <label className="check"><input type="checkbox" disabled={replaying} checked={game.pruneNotes} onChange={(event) => play({ type: "SET_PRUNE_NOTES", enabled: event.target.checked })} /> Supprimer les notes incompatibles</label>
    <label className="check"><input type="checkbox" disabled={replaying} checked={game.startNotes} onChange={(event) => play({ type: "SET_START_NOTES", enabled: event.target.checked })} /> Remplir les notes au début des nouvelles parties</label>
    <label className="check"><input type="checkbox" disabled={replaying} checked={game.multiple} onChange={(event) => play({ type: "SET_SELECTION_MODE", multiple: event.target.checked })} /> Sélection multiple</label>
    <label className="check"><input type="checkbox" disabled={replaying} checked={game.showConflicts} onChange={(event) => play({ type: "SET_CONFLICTS", enabled: event.target.checked })} /> Signaler les conflits</label>
    <button disabled={replaying} onClick={() => play({ type: "CLEAR_SELECTION" })}>Désélectionner</button>
    <KeyboardSettings bindings={bindings} apply={setBindings} />
  </>}</Popup>;
}

export function Sudoku() {
  const { game, events, receivedAt, loading, pending, creating, message, play, create, openShared } = useLocalGame();
  const replay = useReplay(game, events);
  const replaying = replay.at !== null;
  const view = replaying ? (replay.frame ?? game) : game;
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [bindings, setBindings] = useState(loadBindings);
  const [upperPad, setUpperPad] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [incoming, setIncoming] = useState(() => new URLSearchParams(location.hash.slice(1)).get("g"));
  useEffect(() => {
    const updateShare = () => setIncoming(new URLSearchParams(location.hash.slice(1)).get("g"));
    window.addEventListener("hashchange", updateShare);
    return () => window.removeEventListener("hashchange", updateShare);
  }, []);
  const shared = incoming === null ? null : decodeGrid(incoming);
  const engineLayer = view && hintLayer(view);
  const finished = game?.status === "completed" && !replaying && reviewed !== `${game.sessionId}:${game.editRevision}`;
  function dismissShare() {
    window.history.replaceState(null, "", location.pathname + location.search);
    setIncoming(null);
  }
  async function acceptShare() {
    if (shared && await openShared(shared)) {
      dismissShare();
      setZoom(false);
      setUpperPad(false);
    }
  }
  const restore = !pending ? (at: number) => {
    play({ type: "RESTORE_STATE", at });
    replay.close();
  } : undefined;
  const setup = <NewGame key={game?.sessionId} create={create} disabled={loading || creating || pending > 0}
    size={gameSizes.find((size) => size === game?.puzzle.size) ?? 6} difficulty={game?.puzzle.difficulty ?? "easy"}
    notes={game?.startNotes ?? false} />;
  const imageImport = <ImageImport disabled={loading || creating || pending > 0} openPuzzle={openShared} message={message} />;
  const sharing = game && <GameSharing puzzle={game.puzzle} events={events} disabled={pending > 0}
    elapsedMs={() => game.elapsedMs + (game.timerRunning ? Math.max(0, Date.now() - receivedAt) : 0)} />;
  useKeyboard(replaying || incoming !== null ? undefined : game?.puzzle.size, play, bindings, Boolean(finished));

  return <main className={`shell game-shell${replaying ? " is-replaying" : ""}`}>
    <header className="masthead game-masthead">
      <h1>Sudoku Lab</h1>
      <span className="connection" role="status">{creating ? "Création…" : pending ? "Enregistrement…" : ""}</span>
      <PartieMenu key={game?.sessionId}>
        {game && <>
          <GameSettings game={game} play={play} bindings={bindings} setBindings={setBindings} replaying={replaying} />
          {!replaying && !finished && incoming === null && setup}
          {!replaying && incoming === null && imageImport}
          {!replaying && <button disabled={pending > 0} onClick={(event) => {
            const menu = event.currentTarget.closest("details");
            if (menu) closePartieMenu(menu);
            replay.open();
          }}>Rejouer</button>}
          {!finished && sharing}
        </>}
      </PartieMenu>
    </header>
    {message && <p className="notice" role="status">{message}</p>}
    {incoming !== null ? <section className="game-lobby">
      <SudokuMark />
      <h2>{shared ? `Grille partagée · ${shared.size} × ${shared.size}` : "Lien de grille invalide"}</h2>
      <div className="lobby-actions">
        {shared && <button className="primary" disabled={loading || creating} onClick={() => void acceptShare()}>Jouer cette grille</button>}
        <button onClick={dismissShare}>Retour au jeu</button>
      </div>
    </section> : !game ? <section className="game-lobby">
      <SudokuMark />
      <h2>Sudoku</h2>
      <p>{loading ? "Recherche de ta partie…" : "Choisis la taille et la difficulté de ta grille."}</p>
      <div className="lobby-actions">
        {setup}{imageImport}<a className="action-link" href="./?learning=1">Voir les cours</a>
      </div>
    </section> : finished ? <section className="game-lobby game-result">
      <div className="result-mark"><GameIcon name="trophy" /></div>
      <h2>Grille terminée</h2>
      <p>{game.puzzle.size} × {game.puzzle.size}{game.puzzle.difficulty && ` · ${levelLabels[game.puzzle.difficulty]}`} · <Clock game={game} receivedAt={receivedAt} /></p>
      <div className="lobby-actions">
        {setup}<button onClick={() => setReviewed(`${game.sessionId}:${game.editRevision}`)}>Voir la grille</button>
      </div>
      <div className="result-actions">{sharing}</div>
      <button className="undo-result" disabled={!game.canUndo || pending > 0} onClick={() => play({ type: "UNDO" })}>Annuler</button>
    </section> : view && <div className={replaying ? "workspace" : "workspace game-workspace"} data-size={view.puzzle.size}>
      <section className="play" aria-labelledby="game-title">
        <div className="game-header">
          <div className="game-title">
            <h2 id="game-title">Grille {view.puzzle.size} × {view.puzzle.size}</h2>
            {view.puzzle.difficulty && <p className="muted">{levelLabels[view.puzzle.difficulty]}</p>}
          </div>
          {view.puzzle.size === 16 && <button className="board-zoom" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? "Réduire" : "Agrandir"}</button>}
          <Clock game={replaying ? { ...view, timerRunning: false } : view} receivedAt={receivedAt}
            toggle={!replaying && game.status !== "completed" ? () => play({ type: "TOGGLE_CLOCK" }) : undefined} />
        </div>
        {view.status !== "running" && <p className="game-status" role="status">{view.status === "completed" ? "Grille terminée" : "Partie en pause"}</p>}
        <div className="board-viewport" data-zoomed={zoom && view.puzzle.size === 16} data-paused={!replaying && view.status === "paused"}>
          <div className="board-shell">
            <Grid key={view.sessionId} game={view} play={replaying ? () => {} : play} readOnly={replaying} rovingFocus={!replaying} />
            <ReasoningOverlay game={view} player={[]} teacher={[]} engine={engineLayer ? [{ id: "hint", chain: engineLayer }] : []} />
          </div>
        </div>
        {replaying ? <ReplayControls replay={replay} pending={pending} restore={restore} /> : <>
          <div className="mode-row" aria-label="Modes de saisie">
            {([["value", "Chiffre"], ["note", "Note"], ["highlight", "Surlignage"]] as const).map(([mode, name]) =>
              <button key={mode} aria-pressed={game.inputMode === mode} onClick={() => play({ type: "SET_INPUT_MODE", mode })}>{name}</button>)}
          </div>
          <div className="number-pad game-number-pad" aria-label="Chiffres" data-size={game.puzzle.size}
            style={{ "--key-count": game.puzzle.size } as CSSProperties}>
            {Array.from({ length: game.puzzle.size === 16 ? 8 : game.puzzle.size }, (_, index) =>
              index + 1 + (game.puzzle.size === 16 && upperPad ? 8 : 0)).map((digit) =>
              <button key={digit} aria-label={`Chiffre ${symbol(digit)}`} data-highlighted={game.highlight === digit}
                onClick={() => play({ type: "USE_DIGIT", digit })}>{symbol(digit)}</button>)}
          </div>
          <div className="buttons game-actions">
            <button onClick={() => play({ type: "ERASE_SELECTION" })}><GameIcon name="erase" />Effacer</button>
            <button disabled={!game.canUndo && !pending} onClick={() => play({ type: "UNDO" })}><GameIcon name="undo" />Annuler</button>
            <button disabled={!game.canRedo && !pending} onClick={() => play({ type: "REDO" })}><GameIcon name="redo" />Rétablir</button>
            {game.puzzle.size === 16 && <button aria-pressed={upperPad} className="digit-group" onClick={() => setUpperPad(!upperPad)}>{upperPad ? "Afficher 1–8" : "Afficher 9–G"}</button>}
          </div>
        </>}
      </section>
      <aside className="panel game-side" aria-label="Aide et journal">
        {!replaying && <HintPanel game={game} play={play} busy={pending > 0}
          comment={<RecordNote key={game.sessionId} play={play} />} />}
        <div className="game-journal">
          {!replaying && <button disabled={pending > 0} onClick={() => play({ type: "MARK_STUCK" })}>Je suis bloqué</button>}
          {!replaying && game.lastBlockageSequence === game.sequence && <p role="status">Blocage enregistré dans le journal.</p>}
          <Journal key={view.sessionId} game={view} localEvents={events} inspect={(at) => replay.open(at)} restore={replaying ? undefined : restore} />
        </div>
      </aside>
    </div>}
  </main>;
}
