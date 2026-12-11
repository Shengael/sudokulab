import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

it("journalise la progression des indices et annule une déduction appliquée", async () => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    const { sessionId } = store.create({ commandId: randomUUID(), seed: "indice", size: 6 });
    const path = `/api/sessions/${sessionId}`;
    const command = async (action: unknown) => app.inject({
      method: "POST", url: `${path}/actions`,
      payload: { commandId: randomUUID(), expectedEditRevision: store.board(sessionId).editRevision, action },
    });
    const first = await command({ type: "REQUEST_HINT" });
    expect(first.statusCode).toBe(200);
    expect(first.json().state.hint).toMatchObject({ level: 1 });
    expect(first.json().state.hint.details).not.toHaveProperty("placements");
    for (let level = 2; level <= 6; level++) {
      const result = await command({ type: "REQUEST_HINT" });
      expect(result.json().state.hint.level).toBe(level);
    }
    const before = store.board(sessionId);
    expect(before.hint?.details).toHaveProperty("eliminations");
    const applied = await command({ type: "APPLY_HINT" });
    expect(applied.json().state.boardRevision).toBeGreaterThan(before.boardRevision);
    expect(applied.json().state.hint).toBeNull();
    const undo = await command({ type: "UNDO" });
    expect(undo.json().state.tiles).toEqual(before.tiles);
    expect(undo.json().state.verifiedEliminations).toEqual(before.verifiedEliminations);
    expect((await app.inject(`${path}/logic`)).json().difficulty).toHaveProperty("techniques");
  } finally {
    await app.close();
  }
});
