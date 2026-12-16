import { useEffect, useRef, useState } from "react";
import type { Cell } from "../contracts/game.ts";
import type { GameView } from "../session/game.ts";
import { blockIndex, conflictingCells, sharesUnit } from "../sudoku/rules.ts";
import { arrows, resolveIntent } from "./intent.ts";
import type { useLocalGame } from "./use-local-game.ts";
import { symbol } from "../sudoku/sizes.ts";

type Play = ReturnType<typeof useLocalGame>["play"];
const equal = (first: Cell, second: Cell) => first.row === second.row && first.column === second.column;
const label = ({ row, column }: Cell) => `L${row + 1}C${column + 1}`;

export function Grid({ game, play, readOnly, rovingFocus = false, focusOnly = false }: {
  game: Pick<GameView, "puzzle" | "tiles" | "selection" | "highlight" | "showConflicts">;
  play: Play;
  readOnly: boolean;
  rovingFocus?: boolean;
  focusOnly?: boolean;
}) {
  const { puzzle, tiles, selection, highlight } = game;
  const { size, blockRows, blockColumns } = puzzle;
  const board = useRef<HTMLDivElement>(null);
  const [lastFocus, setLastFocus] = useState<Cell>({ row: 0, column: 0 });
  const tabCell = focusOnly ? lastFocus : selection.at(-1) ?? lastFocus;

  useEffect(() => {
    const grid = board.current;
    const cursor = selection.at(-1);
    if (focusOnly || !grid || !cursor || !grid.contains(document.activeElement)) return;
    const tile = grid.children.item(cursor.row * size + cursor.column);
    if (tile instanceof HTMLButtonElement && tile !== document.activeElement) tile.focus();
  }, [focusOnly, selection, size]);
  const conflicts = game.showConflicts
    ? conflictingCells(puzzle, tiles.map((line) => line.map(({ value }) => value)))
    : new Set<number>();
  const digits = Array.from({ length: size }, (_, index) => index + 1);
  return (
    <div ref={board} className="board" role="group" aria-label="Grille de sudoku" data-size={size} style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
      {tiles.map((line, row) => line.map(({ value, notes }, column) => {
        const cell = { row, column };
        const given = puzzle.initialGrid[row][column] !== 0;
        const selected = selection.some((item) => equal(cell, item));
        const peer = selection.some((item) => sharesUnit(puzzle, row, column, item.row, item.column));
        const conflict = conflicts.has(row * size + column);
        const style = [
          "tile", given && "given", selected && "selected", peer && "peer",
          highlight !== null && value === highlight && "marked", conflict && "conflict",
          row % blockRows === 0 && row !== 0 && "block-top",
          column % blockColumns === 0 && column !== 0 && "block-left",
          blockIndex(puzzle, row, column) % 2 === 1 && "alternate",
        ].filter(Boolean).join(" ");
        return (
          <button
            key={label(cell)}
            type="button"
            className={style}
            aria-label={`${label(cell)}, ${value ? `${symbol(value)}${given ? " initial" : ""}` : "vide"}${notes.length ? `, notes ${notes.map(symbol).join(", ")}` : ""}${conflict ? ", conflit" : ""}`}
            aria-pressed={selected}
            disabled={readOnly}
            tabIndex={rovingFocus ? (equal(cell, tabCell) ? 0 : -1) : undefined}
            onFocus={rovingFocus ? () => setLastFocus(cell) : undefined}
            onKeyDown={rovingFocus ? (event) => {
              const direction = arrows.find((arrow) => arrow === event.key.toLowerCase());
              if (!direction || event.metaKey || event.ctrlKey || event.altKey) return;
              event.preventDefault();
              const intent = { type: "MOVE_SELECTION", direction, extend: event.shiftKey, from: cell } as const;
              if (!focusOnly) {
                play(intent);
                return;
              }
              const move = resolveIntent(intent, { puzzle, selection: [], inputMode: "value", multiple: false, status: "running" });
              if (move.type === "SELECT_CELL") {
                const tile = board.current?.children.item(move.cell.row * size + move.cell.column);
                if (tile instanceof HTMLButtonElement) tile.focus();
              }
            } : undefined}
            onClick={(event) => play({ type: "PICK_CELL", cell, extend: event.shiftKey })}
          >
            {value ? symbol(value) : (notes.length > 0 && <span className="notes" aria-hidden="true">
              {digits.map((digit) => <span key={digit} className={highlight === digit && notes.includes(digit) ? "noted" : ""}>
                {notes.includes(digit) ? symbol(digit) : ""}
              </span>)}
            </span>)}
          </button>
        );
      }))}
    </div>
  );
}

