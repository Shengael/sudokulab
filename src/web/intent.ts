import type { Action, Cell } from "../contracts/game.ts";
import type { GameView } from "../session/game.ts";

type Arrow = "arrowup" | "arrowdown" | "arrowleft" | "arrowright";
export const arrows = ["arrowup", "arrowdown", "arrowleft", "arrowright"] as const;

export type PlayIntent = Action
  | { type: "USE_DIGIT"; digit: number }
  | { type: "ERASE_SELECTION" }
  | { type: "PICK_CELL"; cell: Cell; extend: boolean }
  | { type: "MOVE_SELECTION"; direction: Arrow; extend: boolean; from?: Cell }
  | { type: "TOGGLE_CLOCK" };

export function resolveIntent(intent: PlayIntent, game: Pick<GameView, "inputMode" | "selection" | "multiple" | "puzzle" | "status">): Action {
  switch (intent.type) {
    case "USE_DIGIT":
      if (game.inputMode === "highlight" || !game.selection.length) {
        return { type: "HIGHLIGHT_DIGIT", digit: intent.digit };
      }
      if (game.inputMode === "note") return { type: "TOGGLE_NOTE", cells: game.selection, digit: intent.digit };
      return { type: "PLACE_VALUE", cell: game.selection.at(-1)!, digit: intent.digit };
    case "ERASE_SELECTION":
      return { type: "ERASE", cells: game.selection };
    case "PICK_CELL":
      return { type: "SELECT_CELL", cell: intent.cell, extend: intent.extend || game.multiple };
    case "MOVE_SELECTION": {
      const cursor = game.selection.at(-1) ?? intent.from;
      const edge = game.puzzle.size - 1;
      const clamp = (value: number) => Math.max(0, Math.min(edge, value));
      const { direction } = intent;
      const row = cursor ? clamp(cursor.row + Number(direction === "arrowdown") - Number(direction === "arrowup")) : 0;
      const column = cursor ? clamp(cursor.column + Number(direction === "arrowright") - Number(direction === "arrowleft")) : 0;
      return { type: "SELECT_CELL", cell: { row, column }, extend: intent.extend || game.multiple, toggle: false };
    }
    case "TOGGLE_CLOCK":
      return { type: game.status === "running" ? "PAUSE" : "RESUME" };
    default:
      return intent;
  }
}
