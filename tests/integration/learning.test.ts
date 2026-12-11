import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

it("vérifie des exercices utiles et sans cible, journalise l’indice et enregistre la réponse", async () => {
  const app = createApp({ store: openStore(":memory:") });
  try {
    const catalog = await app.inject("/api/learning");
    expect(catalog.statusCode).toBe(200);
    const { exercises, lessons } = catalog.json();
    expect(exercises.length).toBeGreaterThanOrEqual(5);
    expect(lessons[0].exerciseIds.length).toBeGreaterThanOrEqual(5);
    expect(exercises.every((exercise: object) => !("eliminations" in exercise) && !("useful" in exercise))).toBe(true);
    const posts = [];
    for (const exercise of exercises) {
      const started = (await app.inject({
        method: "POST", url: `/api/learning/exercises/${exercise.id}/attempts`,
        payload: { commandId: randomUUID(), mode: "recognition" },
      })).json();
      const path = `/api/learning/attempts/${started.attemptId}`;
      const hint = await app.inject({ method: "POST", url: `${path}/hint`, payload: { commandId: randomUUID() } });
      expect(hint.json()).toMatchObject({ level: 1 });
      expect(hint.json()).not.toHaveProperty("eliminations");
      const commandId = randomUUID();
      const answer = { method: "POST" as const, url: `${path}/answer`, payload: { commandId, useful: true } };
      const first = (await app.inject(answer)).json();
      expect((await app.inject(answer)).json()).toEqual(first);
      expect(first.correct).toBe(first.eliminations.length > 0);
      posts.push(first.correct);
    }
    expect(new Set(posts)).toEqual(new Set([true, false]));
  } finally { await app.close(); }
});

it("propose deux géométries pour 8×8 et des grilles uniques pour 4×4 et 8×8", async () => {
  const store = openStore(":memory:");
  const app = createApp({ store });
  try {
    for (const puzzle of [{ size: 4, blockRows: 2, blockColumns: 2 }, { size: 8, blockRows: 2, blockColumns: 4 },
      { size: 8, blockRows: 4, blockColumns: 2 }]) {
      const result = await app.inject({
        method: "POST", url: "/api/sessions",
        payload: { commandId: randomUUID(), size: puzzle.size, blockRows: puzzle.blockRows, seed: "sizes" },
      });
      expect(result.statusCode).toBe(201);
      expect(result.json().state.puzzle).toMatchObject(puzzle);
    }
  } finally { await app.close(); }
});

it("essaie un défi logique avec une graine reproductible et restitue un parcours au-delà des singles", () => {
  const store = openStore(":memory:");
  try {
    const first = store.create({ commandId: randomUUID(), seed: "sample-14", size: 9, profile: "logic_challenge" });
    const grade = store.logic(first.sessionId).difficulty;
    expect(grade.solved).toBe(true);
    expect(Object.keys(grade.techniques).some((technique) => !technique.endsWith("_single"))).toBe(true);
    const second = store.create({ commandId: randomUUID(), seed: "sample-14", size: 9, profile: "logic_challenge" });
    expect(second.puzzle).toEqual(first.puzzle);
  } finally { store.close(); }
});
