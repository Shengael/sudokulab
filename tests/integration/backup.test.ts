import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { openStore } from "../../src/server/sqlite/store.ts";

const script = fileURLToPath(new URL("../../src/server/sqlite/backup.ts", import.meta.url));

it("restaure une copie créée par le programme de sauvegarde et protège une destination existante", () => {
  const directory = mkdtempSync(join(tmpdir(), "sudoku-backup-cli-"));
  const source = join(directory, "game.sqlite");
  const destination = join(directory, "copy.sqlite");
  const store = openStore(source);
  try {
    const { sessionId } = store.create({ commandId: randomUUID(), seed: "backup-cli", size: 6 });
    store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: 0, action: { type: "MARK_STUCK", text: "À relire" } });
    const output = spawnSync(process.execPath, [script, source, destination], { encoding: "utf8" });
    expect(output.status, output.stderr).toBe(0);
    expect(statSync(destination).mode & 0o777).toBe(0o600);
    const duplicate = spawnSync(process.execPath, [script, source, destination], { encoding: "utf8" });
    expect(duplicate.status).not.toBe(0);
    expect(duplicate.stderr).toContain("EEXIST");
    const restored = openStore(destination);
    try {
      expect(restored.activeId()).toBe(sessionId);
      expect(restored.lastBlockage(sessionId)?.event.data).toMatchObject({ action: { text: "À relire" } });
    } finally {
      restored.close();
    }
  } finally {
    store.close();
    rmSync(directory, { force: true, recursive: true });
  }
});
