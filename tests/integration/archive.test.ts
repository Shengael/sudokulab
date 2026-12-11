import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

it("importe un journal JSON complet sans changer la partie active et rejette un historique incohérent", async () => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    const { sessionId } = store.create({ commandId: randomUUID(), seed: "archive", size: 6 });
    store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: 0, action: { type: "MARK_STUCK", text: "Piste d’origine" } });
    const data = store.exportSession(sessionId);
    const commandId = randomUUID();
    const post = (body: object) => app.inject({ method: "POST", url: "/api/sessions/import", payload: body });
    const saved = await post({ commandId, archive: data });
    expect(saved.statusCode).toBe(201);
    const imported = saved.json().state;
    expect(imported.sessionId).not.toBe(sessionId);
    expect(store.activeId()).toBe(sessionId);
    expect(imported.imported).toBe(true);
    expect(store.lastBlockage(imported.sessionId)?.event.data).toMatchObject({ action: { text: "Piste d’origine" } });
    expect((await post({ commandId, archive: data })).json().state.sessionId).toBe(imported.sessionId);
    const refusal = await app.inject({
      method: "POST", url: `/api/sessions/${imported.sessionId}/actions`,
      payload: { commandId: randomUUID(), expectedEditRevision: 0, action: { type: "PAUSE" } },
    });
    expect(refusal.statusCode).toBe(409);
    expect(store.exportSession(imported.sessionId).events).toHaveLength(data.events.length);
    const invalid = structuredClone(data);
    invalid.events[1].sequence = 8;
    expect((await post({ commandId: randomUUID(), archive: invalid })).statusCode).toBe(400);
  } finally { await app.close(); }
});

it("exporte un intervalle avec son état initial et préserve l’historique d’annulation", async () => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    const created = store.create({ commandId: randomUUID(), seed: "intervalle", size: 6 });
    const sessionId = created.sessionId;
    const index = created.puzzle.initialGrid.flat().indexOf(0);
    store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: 0, action: {
      type: "PLACE_VALUE", digit: 1, cell: { row: Math.floor(index / 6), column: index % 6 },
    } });
    store.act(sessionId, { commandId: randomUUID(), expectedEditRevision: 1, action: { type: "UNDO" } });
    const response = await app.inject(`/api/sessions/${sessionId}/export?from=3&through=3`);
    expect(response.statusCode).toBe(200);
    const archive = response.json();
    expect(archive.initialState.sequence).toBe(2);
    expect(archive.initialState.undo).toHaveLength(1);
    expect(archive.events.map(({ sequence }: { sequence: number }) => sequence)).toEqual([3]);
  } finally { await app.close(); }
});
