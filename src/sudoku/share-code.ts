import type { Puzzle } from "../contracts/game.ts";
import { conflictingCells, validGridShape } from "./rules.ts";
import { gameGeometry, gameSizes, type GameSize } from "./sizes.ts";

const version = 1;

export function encodeGrid(puzzle: Puzzle): string {
  const sizeIndex = gameSizes.indexOf(puzzle.size as GameSize);
  if (sizeIndex < 0 || !validGridShape(puzzle, puzzle.initialGrid) || conflictingCells(puzzle, puzzle.initialGrid).size ||
      puzzle.blockRows !== gameGeometry(gameSizes[sizeIndex]).blockRows) throw new Error("Unsupported grid");
  const values = puzzle.initialGrid.flat();
  const maskBytes = Math.ceil(values.length / 8);
  const digits = values.filter(Boolean);
  const bytes = new Uint8Array(1 + maskBytes + Math.ceil(digits.length / 2));
  bytes[0] = (version << 4) | sizeIndex;
  values.forEach((value, index) => {
    if (value) bytes[1 + (index >> 3)] |= 1 << (7 - (index & 7));
  });
  digits.forEach((digit, index) => {
    bytes[1 + maskBytes + (index >> 1)] |= (digit - 1) << (index % 2 === 0 ? 4 : 0);
  });
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeGrid(code: string): Puzzle | null {
  if (!/^[\w-]{4,215}$/.test(code) || code.length % 4 === 1) return null;
  try {
    const bytes = Uint8Array.from(atob(code.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
    const header = bytes[0];
    const size = gameSizes[header & 15];
    if (header >> 4 !== version || !size) return null;
    const geometry = gameGeometry(size);
    const maskBytes = Math.ceil(size * size / 8);
    if (bytes.length < 1 + maskBytes) return null;
    const digits = bytes.subarray(1 + maskBytes);
    let used = 0;
    const flat = Array.from({ length: size * size }, (_, index) => {
      if (!(bytes[1 + (index >> 3)] & (1 << (7 - (index & 7))))) return 0;
      const byte = digits[used >> 1];
      const digit = byte === undefined ? 17 : ((used % 2 === 0 ? byte >> 4 : byte) & 15) + 1;
      used++;
      return digit;
    });
    if (used === 0 || digits.length !== Math.ceil(used / 2) || flat.some((digit) => digit > size)) return null;
    const puzzle: Puzzle = {
      ...geometry, seed: `shared-${code.slice(0, 100)}`, generatorVersion: 1,
      initialGrid: Array.from({ length: size }, (_, row) => flat.slice(row * size, (row + 1) * size)),
    };
    return encodeGrid(puzzle) === code ? puzzle : null;
  } catch {
    return null;
  }
}
