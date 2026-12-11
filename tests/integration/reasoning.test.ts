import { randomUUID } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

const store = openStore(":memory:");
const app = createApp({ store });
afterEach(() => app.close());

it("rejoue une hypothèse abandonnée, garde la couche professeur séparée et rejette une révision obsolète", async () => {
  const started = store.create({ commandId: randomUUID(), seed: "hypothèse", size: 6 });
  const sessionId = started.sessionId;
  const hypothesisId = randomUUID();
  const annotationId = randomUUID();
  const first = { row: 0, column: 0, digit: 1 };
  const last = { row: 0, column: 1, digit: 2 };
  const chain = { candidates: [first, last], links: [{ from: first, to: last, strength: "strong" as const }] };
  const command = async (action: unknown) => app.inject({
    method: "POST", url: `/api/sessions/${sessionId}/actions`,
    payload: { commandId: randomUUID(), expectedEditRevision: store.board(sessionId).editRevision, action },
  });
  const saved = await command({
    type: "SAVE_HYPOTHESIS", hypothesisId, expectedBoardRevision: 0, chain, comment: "Topologie à vérifier",
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.json().state.hypotheses).toMatchObject([{ id: hypothesisId, status: "draft", referenceSequence: 1, chain }]);
  const abandoned = await command({ type: "ABANDON_HYPOTHESIS", hypothesisId, comment: "Topologie à vérifier avant abandon" });
  expect(abandoned.json().state.hypotheses[0]).toMatchObject({ status: "abandoned", comment: "Topologie à vérifier avant abandon" });

  const overlay = store.setAnnotation(sessionId, {
    commandId: randomUUID(), annotationId, expectedBoardRevision: 0, chain, comment: "Observe la ligne.",
  });
  expect(overlay.event.source).toBe("agent");
  expect(overlay.state.hypotheses[0].status).toBe("abandoned");
  expect(overlay.state.annotations).toMatchObject([{ id: annotationId, boardRevision: 0, chain }]);
  expect(store.board(sessionId, 2).hypotheses[0].status).toBe("draft");
  expect(store.board(sessionId, 3).annotations).toEqual([]);

  const entry = started.puzzle.initialGrid.flat().indexOf(0);
  await command({ type: "PLACE_VALUE", cell: { row: Math.floor(entry / 6), column: entry % 6 }, digit: 1 });
  const expired = store.setAnnotation(sessionId, {
    commandId: randomUUID(), annotationId, expectedBoardRevision: 0, chain,
  });
  expect(expired.event.data).toMatchObject({ result: { outcome: "rejected", reason: "stale_state" } });
  expect(expired.state.annotations[0].boardRevision).toBe(0);
  expect(expired.state.boardRevision).toBe(1);

  const markdown = await app.inject(`/api/sessions/${sessionId}/export.md?at=4`);
  expect(markdown.statusCode).toBe(200);
  expect(markdown.body).toContain("Topologie à vérifier");
  expect(markdown.body).toContain("Observe la ligne.");
});
