import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Difficulty, NewSession } from "../contracts/game.ts";
import type { GameView } from "../session/game.ts";
import { Grid } from "./board.tsx";
import { Progress } from "./progress.tsx";
import { Learning } from "./learning.tsx";
import { HintPanel, HypothesisValidation, hintLayer } from "./logic.tsx";
import { HypothesisEditor, HypothesisList, ReasoningOverlay } from "./reasoning.tsx";
import { ReplayControls, useReplay } from "./replay.tsx";
import { arrows } from "./intent.ts";
import { useGame } from "./use-game.ts";
import { keyIntent, loadBindings } from "./keyboard.ts";
import { Journal } from "./journal.tsx";
import { Popup } from "./popup.tsx";
import { KeyboardSettings } from "./keyboard-settings.tsx";
import { GameIcon } from "./game-icon.tsx";
import "./style.css";
import "./game.css";

type Play = ReturnType<typeof useGame>["play"];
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

function useKeyboard(enabled: boolean, play: Play, bindings: readonly string[]) {
  useEffect(() => {
    if (!enabled) return;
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
      const intent = keyIntent(key, bindings);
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
  }, [enabled, play, bindings]);
}

const difficultyLabels = { easy: "Facile", intermediate: "Intermédiaire", hard: "Difficile" } satisfies Record<Difficulty, string>;

function NewGame({ create, disabled, initialDifficulty = "easy", initialSize = 6, initialStartNotes = false }: {
  create: (size: NewSession["size"], seed?: string, options?: Pick<NewSession, "blockRows" | "difficulty" | "startNotes">) => void;
  disabled: boolean;
  initialDifficulty?: Difficulty;
  initialSize?: NewSession["size"];
  initialStartNotes?: boolean;
}) {
  const [size, setSize] = useState(initialSize);
  const [startNotes, setStartNotes] = useState<boolean | null>(null);
  const [seed, setSeed] = useState("");
  const [blockRows, setBlockRows] = useState<2 | 4>(2);
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty);
  const level = size === 4 ? "easy" : difficulty;
  return <Popup title="Nouvelle partie" disabled={disabled}>{(close) =>
    <form className="popup-fields" onSubmit={(event) => {
      event.preventDefault();
      create(size, seed.trim() || undefined, {
        difficulty: level, blockRows: size === 8 ? blockRows : undefined, startNotes: startNotes ?? initialStartNotes,
      });
      close();
    }}>
      <label>Taille
        <select value={size} onChange={(event) => {
          const value = Number(event.target.value);
          if (value === 4 || value === 6 || value === 8 || value === 9) setSize(value);
        }}>
          {([4, 6, 8, 9] as const).map((value) => <option key={value} value={value}>{value} × {value}</option>)}
        </select>
      </label>
      <label>Difficulté
        <select value={level} disabled={size === 4} onChange={(event) => {
          const value = event.target.value;
          if (value === "easy" || value === "intermediate" || value === "hard") setDifficulty(value);
        }}>
          {Object.entries(difficultyLabels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      {size === 8 && <label>Blocs du 8 × 8
        <select value={blockRows} onChange={(event) => setBlockRows(event.target.value === "4" ? 4 : 2)}>
          <option value="2">2 lignes × 4 colonnes</option><option value="4">4 lignes × 2 colonnes</option>
        </select>
      </label>}
      <label className="check"><input type="checkbox" checked={startNotes ?? initialStartNotes}
        onChange={(event) => setStartNotes(event.target.checked)} /> Remplir les notes au départ</label>
      <details>
        <summary>Graine</summary>
        <label>Graine (facultative)
          <input value={seed} onChange={(event) => setSeed(event.target.value)} maxLength={120} />
        </label>
      </details>
      <button className="primary" type="submit" disabled={disabled}>Jouer en {size} × {size}</button>
    </form>
  }</Popup>;
}

function RecordNote({ kind, play }: { kind: "comment" | "blockage"; play: Play }) {
  const [comment, setComment] = useState("");
  const text = comment.trim();
  const blockage = kind === "blockage";
  return <Popup title={blockage ? "Je suis bloqué" : "Ajouter un commentaire"} icon={blockage ? <GameIcon name="flag" /> : undefined}>{(close) =>
    <form className="popup-fields" onSubmit={(event) => {
      event.preventDefault();
      if (blockage) play({ type: "MARK_STUCK", text: text || undefined });
      else if (text) play({ type: "COMMENT", text });
      setComment("");
      close();
    }}>
      <label>Piste ou commentaire
        <textarea autoFocus rows={3} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
      </label>
      <button className="primary" type="submit" disabled={!blockage && !text}>
        {blockage ? "Enregistrer le blocage" : "Enregistrer le commentaire"}
      </button>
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
    <div className="game-menu-items">{children}<nav className="site-nav" aria-label="Apprentissage et progrès">
      <a href="/?learning=1">Apprendre</a><a href="/?progress=1">Progresser</a>
    </nav></div>
  </details>;
}

function App() {
  const { state: game, receivedAt, loading, pending, offline, durable, live, message, play, create, retry } = useGame();
  const replay = useReplay(game);
  const replaying = replay.at !== null;
  const view = replaying ? (replay.frame ?? game) : game;
  const [hypothesisId, setHypothesis] = useState<string | null>(null);
  const [showPlayer, setShowPlayer] = useState(true);
  const [showTeacher, setShowTeacher] = useState(true);
  const hypothesis = view?.hypotheses.find(({ id }) => id === hypothesisId);
  const playerLayers = showPlayer ? (view?.hypotheses ?? []).filter((item) =>
    item.boardRevision === view?.boardRevision && (item.status === "draft" || item.id === hypothesisId)) : [];
  const teacherLayers = showTeacher ? (view?.annotations ?? []).filter((item) => item.boardRevision === view?.boardRevision) : [];
  const engineLayer = view && hintLayer(view);
  const writable = game && !game.imported && (game.forkOf || !section.has("session"));
  const restore = writable && !pending ? (at: number) => {
    play({ type: "RESTORE_STATE", at });
    if (replaying) replay.close();
  } : undefined;
  const [bindings, setBindings] = useState(loadBindings);
  useKeyboard(Boolean(game) && !replaying, play, bindings);

  return <main className="shell game-shell">
    <header className="masthead game-masthead">
      <h1>Sudoku Lab</h1>
      <div className="connection" role="status" title={live ? "Synchronisation en direct" : "Synchronisation en attente"}>
        <span className={offline ? "indicator off" : "indicator"} aria-hidden="true" />
        <span>{offline ? "Connexion interrompue" : pending ? "Enregistrement…" : loading ? "Connexion…" : "À jour"}</span>
        {!loading && !offline && !live && <span className="live-status">Direct en attente</span>}
        {offline && <button className="small" onClick={() => pending ? void retry() : window.location.reload()}>Réessayer</button>}
      </div>
      <PartieMenu key={game?.sessionId}>{game && <>
        <Popup title="Réglages">{() => <>
          {!replaying && <>
            <label className="check"><input type="checkbox" checked={game.autoHighlight} onChange={(event) => play({ type: "SET_AUTO_HIGHLIGHT", enabled: event.target.checked })} /> Repérage des chiffres</label>
            <label className="check"><input type="checkbox" checked={game.pruneNotes} onChange={(event) => play({ type: "SET_PRUNE_NOTES", enabled: event.target.checked })} /> Supprimer les notes incompatibles</label>
            <label className="check"><input type="checkbox" checked={game.startNotes} onChange={(event) => play({ type: "SET_START_NOTES", enabled: event.target.checked })} /> Remplir les notes au début des nouvelles parties</label>
            <label className="check"><input type="checkbox" checked={game.multiple} onChange={(event) => play({ type: "SET_SELECTION_MODE", multiple: event.target.checked })} /> Sélection multiple</label>
            <label className="check"><input type="checkbox" checked={game.showConflicts} onChange={(event) => play({ type: "SET_CONFLICTS", enabled: event.target.checked })} /> Signaler les conflits</label>
            <button onClick={() => play({ type: "CLEAR_SELECTION" })}>Désélectionner</button>
          </>}
          <label className="check"><input type="checkbox" checked={showPlayer} onChange={(event) => setShowPlayer(event.target.checked)} /> Afficher le joueur</label>
          <label className="check"><input type="checkbox" checked={showTeacher} onChange={(event) => setShowTeacher(event.target.checked)} /> Afficher le professeur</label>
          {!replaying && <KeyboardSettings bindings={bindings} apply={setBindings} />}
        </>}</Popup>
        {!game.forkOf && !replaying && <NewGame key={game.sessionId} create={create} disabled={pending > 0 || offline}
          initialDifficulty={game.puzzle.difficulty} initialSize={game.puzzle.size} initialStartNotes={game.startNotes} />}
        {!replaying && <button disabled={pending > 0} onClick={(event) => {
          const menu = event.currentTarget.closest("details");
          if (menu) closePartieMenu(menu);
          replay.open();
        }}>Rejouer</button>}
        <Popup title="Exporter">{() => pending
          ? <p>L’export sera disponible après l’enregistrement.</p>
          : <>
            <a className="export" href={`/api/sessions/${game.sessionId}/export${replay.at ? `?through=${replay.at}` : ""}`}>Exporter le journal JSON</a>
            <a className="export" href={`/api/sessions/${game.sessionId}/export.md${replay.at ? `?at=${replay.at}` : ""}`}>Exporter en Markdown</a>
          </>}</Popup>
        {game.forkOf && <a className="export" href="/">Retour à la partie active</a>}
      </>}</PartieMenu>
    </header>
    {!durable && pending > 0 && <p className="notice" role="status">Le stockage local est indisponible. Garde cette page ouverte jusqu’à l’enregistrement.</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {!loading && (!game
      ? <NewGame create={create} disabled={pending > 0 || offline} />
      : view && <div className={replaying ? "workspace" : "workspace game-workspace"}>
        <section className="play" aria-labelledby="game-title">
          <div className="game-header">
            <div className="game-title">
              <h2 id="game-title">Grille {view.puzzle.size} × {view.puzzle.size}</h2>
              {view.puzzle.difficulty && <p className="muted">{difficultyLabels[view.puzzle.difficulty]}</p>}
            </div>
            <Clock game={replaying ? { ...view, timerRunning: false } : view} receivedAt={receivedAt}
              toggle={!replaying && game.status !== "completed" ? () => play({ type: "TOGGLE_CLOCK" }) : undefined} />
          </div>
          {game.imported ? <p className="game-status">Archive en lecture seule</p> :
            game.forkOf && <p className="game-status">Copie de travail</p>}
          {view.status !== "running" && <p className="game-status" role="status">{view.status === "completed" ? "Grille terminée" : "Partie en pause"}</p>}
          <div className="board-shell" data-paused={!replaying && view.status === "paused"}>
            <Grid key={view.sessionId} game={view} play={replaying ? () => {} : play} readOnly={replaying} rovingFocus={!replaying} />
            <ReasoningOverlay game={view} player={playerLayers} teacher={teacherLayers} engine={engineLayer ? [{ id: "hint", chain: engineLayer }] : []} />
          </div>
          {replaying ? <ReplayControls replay={replay} pending={pending} restore={restore} /> : <>
          <div className="mode-row" aria-label="Modes de saisie">
            {([["value", "Chiffre"], ["note", "Note"], ["highlight", "Surlignage"]] as const).map(([mode, title]) =>
              <button key={mode} aria-pressed={game.inputMode === mode} onClick={() => play({ type: "SET_INPUT_MODE", mode })}>{title}</button>,
            )}
          </div>
          <div className="number-pad game-number-pad" aria-label="Chiffres" data-size={game.puzzle.size}
            style={{ "--key-count": game.puzzle.size } as CSSProperties}>
            {Array.from({ length: game.puzzle.size }, (_, index) => index + 1).map((digit) =>
              <button key={digit} aria-label={`Chiffre ${digit}`} data-highlighted={game.highlight === digit} onClick={() => play({ type: "USE_DIGIT", digit })}>{digit}</button>,
            )}
          </div>
          <div className="buttons game-actions">
            <button onClick={() => play({ type: "ERASE_SELECTION" })}><GameIcon name="erase" />Effacer</button>
            <button disabled={!game.canUndo && !pending} onClick={() => play({ type: "UNDO" })}><GameIcon name="undo" />Annuler</button>
            <button disabled={!game.canRedo && !pending} onClick={() => play({ type: "REDO" })}><GameIcon name="redo" />Rétablir</button>
          </div>
          </>}
        </section>
        <aside className="panel game-side" aria-label="Aide et journal">
          {!replaying && <HintPanel game={game} play={play} busy={pending > 0}
            blockage={<RecordNote key={game.sessionId} play={play} kind="blockage" />} />}
          <div className="game-journal">
            <Journal key={view.sessionId} game={view} inspect={(at) => replay.open(at)} restore={replaying ? undefined : restore} />
          </div>
          <section aria-label="Raisonnement">
            {replaying && <h2>Raisonnement</h2>}
            {!replaying && <details className="game-reflection">
              <summary>Raisonnement</summary>
              <div className="buttons">
                <button disabled={pending > 0} onClick={() => {
                  const id = crypto.randomUUID();
                  setHypothesis(id);
                  play({ type: "SAVE_HYPOTHESIS", hypothesisId: id, expectedBoardRevision: game.boardRevision, chain: {} });
                }}>Ajouter une réflexion</button>
                <RecordNote key={game.sessionId} play={play} kind="comment" />
              </div>
            </details>}
            <HypothesisList game={view} selected={hypothesisId} select={(id) => setHypothesis(hypothesisId === id ? null : id)} />
            {view.annotations.filter((item) => item.boardRevision === view.boardRevision && item.comment).map((item) =>
              showTeacher && <p key={item.id} className="teacher-comment">{item.comment}</p>)}
            {view.annotations.some((item) => item.boardRevision !== view.boardRevision) &&
              <p className="muted">Des annotations professeur sont liées à une ancienne révision.</p>}
            {!replaying && game.lastBlockageSequence !== null &&
              <p className="muted">Dernier blocage enregistré · événement {game.lastBlockageSequence}</p>}
            {hypothesis && <HypothesisValidation key={`${view.sessionId}-${hypothesis.id}-${view.sequence}`} game={view} hypothesisId={hypothesis.id} />}
            {hypothesis && !replaying &&
              <HypothesisEditor key={hypothesis.id} game={game} hypothesis={hypothesis} play={play} busy={pending > 0} />}
          </section>
        </aside>
      </div>)}
  </main>;
}

const section = new URLSearchParams(location.search);
createRoot(document.getElementById("root")!).render(section.has("learning") ? <Learning /> : section.has("progress") ? <Progress /> : <App />);
