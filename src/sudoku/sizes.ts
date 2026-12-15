import type { Difficulty } from "../contracts/game.ts";

export const gameSizes = [4, 6, 9, 16] as const;
export type GameSize = typeof gameSizes[number];
export const levels = ["easy", "intermediate", "hard", "expert"] as const satisfies readonly Difficulty[];
export const levelLabels = { easy: "Débutant", intermediate: "Intermédiaire", hard: "Difficile", expert: "Expert" } satisfies Record<Difficulty, string>;

export function gameGeometry(size: GameSize) {
  const blockRows = size === 16 ? 4 : size === 9 ? 3 : 2;
  return { size, blockRows, blockColumns: size / blockRows };
}

export function symbol(digit: number): string {
  return "·123456789ABCDEFG"[digit] ?? "?";
}
