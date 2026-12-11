import { useState } from "react";
import { assignBinding, commandShortcuts, defaultKeys, isEraseKey, parseBindings, saveBindings } from "./keyboard.ts";

export function KeyboardSettings({ bindings, apply }: {
  bindings: readonly string[];
  apply: (keys: readonly string[]) => void;
}) {
  const [draft, setDraft] = useState([...bindings]);
  const [message, setMessage] = useState("");
  const [reassignment, setReassignment] = useState("");

  function change(index: number, value: string) {
    const changed = assignBinding(draft, index, value);
    const label = (position: number) => commandShortcuts[position - 9]?.label ?? `Chiffre ${position + 1}`;
    if ("blockedBy" in changed) {
      setMessage(`La touche ${value.toUpperCase()} est attribuée à « ${label(changed.blockedBy)} ». Modifie d’abord ce raccourci.`);
      return;
    }
    setDraft(changed.keys);
    setMessage("");
    if (changed.moved) {
      const shortcut = label(changed.moved.index);
      setReassignment(changed.moved.key
        ? `« ${shortcut} » utilise désormais ${changed.moved.key.toUpperCase()}.`
        : `« ${shortcut} » est disponible pour une nouvelle touche.`);
    }
  }

  function save(keys: readonly string[]) {
    apply(keys);
    setDraft([...keys]);
    try {
      saveBindings(keys);
      setMessage("Raccourcis enregistrés.");
    } catch {
      setMessage("Raccourcis appliqués pour cet onglet. Le navigateur a refusé la sauvegarde.");
    }
  }

  function field(label: string, index: number, erase = false) {
    const key = draft[index];
    const display = key === "delete" ? "Supprimer" : key === "backspace" ? "Retour arrière" : key;
    return <label key={index}>{label}
      <input aria-label={`Touche pour ${label.toLowerCase()}`} value={display} maxLength={2} spellCheck={false}
        autoCorrect="off" autoCapitalize="off" onFocus={(event) => event.target.select()}
        onKeyDown={(event) => {
          if (!erase || !isEraseKey(event.key)) return;
          event.preventDefault();
          change(index, event.key.toLowerCase());
        }}
        onChange={(event) => change(index, event.target.value)} />
    </label>;
  }

  return <details className="keyboard-settings">
    <summary>Raccourcis clavier</summary>
    <form onSubmit={(event) => {
      event.preventDefault();
      const keys = parseBindings(draft);
      if (keys) save(keys);
      else setMessage("Choisis un caractère distinct par raccourci. Les chiffres restent réservés à la saisie.");
    }}>
      <div className="keyboard-bindings">
        {draft.slice(0, 9).map((_, index) => field(String(index + 1), index))}
      </div>
      <div className="keyboard-bindings keyboard-commands">
        {commandShortcuts.map(({ label }, index) => field(label, index + 9, index === 0))}
      </div>
      <div className="buttons">
        <button type="submit">Enregistrer les raccourcis</button>
        <button type="button" onClick={() => { setReassignment(""); save(defaultKeys); }}>Rétablir Mac français</button>
      </div>
      {reassignment && <p className="muted" aria-live="polite">{reassignment}</p>}
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
