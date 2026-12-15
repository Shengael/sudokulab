import { useMemo } from "react";
import { gameView, reduceEvent, type GameEvent, type GameState } from "../session/game.ts";

export function useTimeline(through: number, events: GameEvent[]) {
  return useMemo(() => {
    let board: GameState | undefined;
    return events.slice(0, through).map((event) => {
      board = reduceEvent(board, event);
      return { event, state: gameView(board) };
    });
  }, [events, through]);
}
