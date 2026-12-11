import { expect, it } from "vitest";
import { assignBinding, defaultKeys, macFrenchKeys, parseBindings, keyIntent } from "../../src/web/keyboard.ts";

it("utilise la rangée Mac française et conserve les chiffres comme raccourcis", () => {
  const keys = Array.from("&é\"'(§è!ç");
  expect(keys.map((key) => keyIntent(key, macFrenchKeys))).toEqual(
    keys.map((_, index) => ({ type: "USE_DIGIT", digit: index + 1 })),
  );
  expect(keyIntent("É", macFrenchKeys)).toEqual({ type: "USE_DIGIT", digit: 2 });
  expect(keyIntent("9", macFrenchKeys)).toEqual({ type: "USE_DIGIT", digit: 9 });
  for (const key of ["à", "0", "Backspace", "Delete"]) {
    expect(keyIntent(key, macFrenchKeys)).toEqual({ type: "ERASE_SELECTION" });
  }
});

it("valide des caractères distincts sans neutraliser les autres raccourcis", () => {
  const changed = ["X", ...macFrenchKeys.slice(1)];
  const bindings = parseBindings(changed);
  if (!bindings) throw new Error("Bindings should be valid");
  expect(keyIntent("x", bindings)).toEqual({ type: "USE_DIGIT", digit: 1 });
  expect(keyIntent("&", bindings)).toBeNull();
  expect(parseBindings(["n", ...defaultKeys.slice(1)])).toBeNull();
  expect(parseBindings(["2", ...macFrenchKeys.slice(1)])).toBeNull();
  expect(parseBindings(["É", ...macFrenchKeys.slice(1)])).toBeNull();
  expect(parseBindings(["", ...macFrenchKeys.slice(1)])).toBeNull();
});

it("enregistre Supprimer et Retour arrière comme touches d’effacement", () => {
  for (const key of ["Delete", "Backspace"]) {
    const bindings = parseBindings([...macFrenchKeys.slice(0, 9), key]);
    expect(bindings?.[9]).toBe(key.toLowerCase());
    expect(parseBindings([key, ...macFrenchKeys.slice(1)])).toBeNull();
  }
});

it("ajoute les commandes aux anciens réglages sans écraser un raccourci existant", () => {
  const keys = parseBindings(["c", ...macFrenchKeys.slice(1)]);
  if (!keys) throw new Error("Bindings should be valid");
  expect(keyIntent("c", keys)).toEqual({ type: "USE_DIGIT", digit: 1 });
  expect(keyIntent("n", keys)).toEqual({ type: "SET_INPUT_MODE", mode: "note" });
  expect(keyIntent("s", keys)).toEqual({ type: "SET_INPUT_MODE", mode: "highlight" });
  expect(keyIntent("z", keys)).toEqual({ type: "UNDO" });
  expect(keyIntent("y", keys)).toEqual({ type: "REDO" });
  expect(keyIntent("p", keys)).toEqual({ type: "TOGGLE_CLOCK" });
});


it("échange les touches en conflit et protège les raccourcis obligatoires", () => {
  const note = 11;
  const undo = 13;
  const swapped = assignBinding(defaultKeys, note, "Z");
  expect(swapped).toMatchObject({ moved: { index: undo, key: "n" } });
  if (!("keys" in swapped)) throw new Error("Shortcut should be reassigned");
  expect(swapped.keys[note]).toBe("Z");
  expect(parseBindings(swapped.keys)?.[note]).toBe("z");
  const noNote = defaultKeys.map((key, index) => index === note ? "" : key);
  expect(assignBinding(noNote, note, "&")).toEqual({ blockedBy: 0 });
  expect(assignBinding(noNote, note, "z")).toMatchObject({ moved: { index: undo, key: "" } });
});
