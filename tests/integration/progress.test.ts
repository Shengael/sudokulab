import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

it("retrouve les derniers blocages, sépare révision et statistiques et expose les exercices à revoir", async () => {
  let now = Date.parse("2026-12-07T10:00:00Z");
  const store = openStore(":memory:", () => now);
  const app = createApp({ store });
  try {
    const ids = [];
    for (let index = 0; index < 4; index++) {
      const { sessionId } = store.create({ commandId: randomUUID(), seed: `journal-${index}`, size: 6 });
      ids.unshift(sessionId);
      now += 1_000;
      store.act(sessionId, {
        commandId: randomUUID(), expectedEditRevision: 0,
        action: { type: "MARK_STUCK", text: `Blocage ${index}` },
      });
    }
    const catalogue = store.learning.catalog();
    const exercise = catalogue.exercises.find(({ id }) => id === "skyscraper-atelier-2")!;
    const started = store.learning.start(exercise.id, { commandId: randomUUID(), mode: "speed" });
    now += 4_000;
    store.learning.answer(started.attemptId, { commandId: randomUUID(), useful: true });

    const response = await app.inject("/api/progress");
    expect(response.statusCode).toBe(200);
    const progress = response.json();
    expect(progress.blockages.map(({ sessionId }: { sessionId: string }) => sessionId)).toEqual(ids.slice(0, 3));
    expect(progress.blockages[0]).toMatchObject({ sequence: 2, comment: "Blocage 3" });
    expect(progress.sessions).toHaveLength(4);
    expect(progress.exerciseStats).toMatchObject({ attempts: 1, correct: 0, averageMs: 4000 });
    expect(progress.review).toMatchObject([{ exerciseId: exercise.id, due: true, streak: 0 }]);
  } finally { await app.close(); }
});

it("espace une bonne réponse sans indice et conserve le feedback associé à sa partie", async () => {
  const store = openStore(":memory:", () => 10_000);
  const app = createApp({ store });
  try {
    const { sessionId } = store.create({ commandId: randomUUID(), seed: "suivi", size: 9 });
    const exercise = store.learning.catalog().exercises.find(({ id }) => id === "skyscraper-atelier-1")!;
    const { attemptId } = store.learning.start(exercise.id, { commandId: randomUUID(), mode: "recognition" });
    store.learning.answer(attemptId, { commandId: randomUUID(), useful: true });
    const feedback = { id: randomUUID(), sessionId, text: "Revoir les cases qui voient les deux sommets." };
    store.learning.saveFeedback(feedback);
    expect((await app.inject("/api/progress")).json()).toMatchObject({
      feedback: [feedback],
      review: [{ exerciseId: exercise.id, due: false, streak: 1, dueAt: 86_410_000 }],
    });
  } finally { await app.close(); }
});
