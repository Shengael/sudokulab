import type { PlayIntent } from "./intent.ts";

export const commandShortcuts = [
  { label: "Effacer", key: "à", intent: { type: "ERASE_SELECTION" } },
  { label: "Mode chiffre", key: "c", intent: { type: "SET_INPUT_MODE", mode: "value" } },
  { label: "Mode note", key: "n", intent: { type: "SET_INPUT_MODE", mode: "note" } },
  { label: "Mode surlignage", key: "s", intent: { type: "SET_INPUT_MODE", mode: "highlight" } },
  { label: "Annuler", key: "z", intent: { type: "UNDO" } },
  { label: "Rétablir", key: "y", intent: { type: "REDO" } },
  { label: "Pause / reprendre", key: "p", intent: { type: "TOGGLE_CLOCK" } },
] as const satisfies readonly { label: string; key: string; intent: PlayIntent }[];

const digitKeys = Array.from("&é\"'(§è!ç");
export const macFrenchKeys = [...digitKeys, commandShortcuts[0].key];
export const defaultKeys = [...digitKeys, ...commandShortcuts.map(({ key }) => key)];
const storageKey = "sudoku-lab.keyboard.v1";

function normalize(key: string) {
  return key.toLowerCase().normalize("NFC");
}

export function isEraseKey(key: string) {
  const name = normalize(key);
  return name === "backspace" || name === "delete";
}

function validBinding(key: string, index: number) {
  if (index >= macFrenchKeys.length && key === "") return true;
  if (index === digitKeys.length && isEraseKey(key)) return true;
  return Array.from(key).length === 1 && !/[0-9\p{C}\p{Z}]/u.test(key);
}

export function assignBinding(bindings: readonly string[], index: number, value: string):
  { keys: string[]; moved?: { index: number; key: string } } | { blockedBy: number } {
  const keys = [...bindings];
  keys[index] = value;
  const key = normalize(value);
  if (!key || !validBinding(key, index)) return { keys };
  const owner = bindings.findIndex((entry, position) => position !== index && normalize(entry) === key);
  if (owner < 0) return { keys };

  const previous = normalize(bindings[index]);
  const replacement = validBinding(previous, owner) ? previous : "";
  if (!validBinding(replacement, owner)) return { blockedBy: owner };
  keys[owner] = replacement;
  return { keys, moved: { index: owner, key: replacement } };
}

export function parseBindings(value: unknown): string[] | null {
  if (!Array.isArray(value) || (value.length !== macFrenchKeys.length && value.length !== defaultKeys.length) ||
      !value.every((key): key is string => typeof key === "string")) return null;
  const keys = value.map(normalize);
  if (keys.some((key, index) => !validBinding(key, index))) return null;
  const assigned = keys.filter(Boolean);
  if (new Set(assigned).size !== assigned.length) return null;
  if (keys.length === macFrenchKeys.length) {
    return [...keys, ...defaultKeys.slice(macFrenchKeys.length).map((key) => keys.includes(key) ? "" : key)];
  }
  return keys;
}

export function loadBindings(): readonly string[] {
  try {
    return parseBindings(JSON.parse(localStorage.getItem(storageKey) ?? "null")) ?? defaultKeys;
  } catch {
    return defaultKeys;
  }
}

export function saveBindings(keys: readonly string[]) {
  localStorage.setItem(storageKey, JSON.stringify(keys));
}

export function keyIntent(key: string, bindings: readonly string[]): PlayIntent | null {
  const normalized = normalize(key);
  if (!normalized) return null;
  if (/^[1-9]$/.test(normalized)) return { type: "USE_DIGIT", digit: Number(normalized) };
  if (normalized === "0" || isEraseKey(normalized)) return commandShortcuts[0].intent;
  const index = bindings.indexOf(normalized);
  if (index < 0) return null;
  if (index < digitKeys.length) return { type: "USE_DIGIT", digit: index + 1 };
  return commandShortcuts[index - digitKeys.length]?.intent ?? null;
}
