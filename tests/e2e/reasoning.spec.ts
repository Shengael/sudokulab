import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { startGame, openPartieMenu, openReflection } from "../browser-game.ts";
import type { GameView } from "../../src/session/game.ts";

test("dessine un raisonnement, rejoue l’abandon et reçoit une annotation MCP en direct", async ({ page, context, baseURL }) => {
  await startGame(page, 6, "v02");
  const board = page.getByLabel("Grille de sudoku");
  await openReflection(page);
  await page.getByRole("button", { name: "Ajouter une réflexion" }).click();
  await expect(page.getByText("Brouillon", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Commentaire de l’hypothèse")).not.toBeVisible();
  await board.getByRole("button", { name: /^L1C1,/ }).click();
  await page.getByRole("button", { name: "Candidat 1", exact: true }).click();
  await board.getByRole("button", { name: /^L1C2,/ }).click();
  await page.getByRole("button", { name: "Candidat 2", exact: true }).click();
  await expect(page.getByLabel("Couche joueur")).toBeVisible();
  const draftButton = page.getByRole("button", { name: "Hypothèse 1", exact: true });
  await draftButton.click();
  await expect(page.getByRole("button", { name: "Candidat 1", exact: true })).toHaveCount(0);
  await draftButton.click();
  await page.getByRole("button", { name: "Abandonner" }).click();
  await expect(page.getByText("Abandonnée", { exact: true })).toBeVisible();
  const { state } = (await (await page.request.get("/api/sessions/active")).json()) as { state: GameView };
  const draft = state.hypotheses[0];
  expect(draft.chain.candidates).toEqual([{ row: 0, column: 0, digit: 1 }, { row: 0, column: 1, digit: 2 }]);
  expect(draft.chain.links).toHaveLength(1);
  const partner = await context.newPage();
  await partner.goto("/");
  await expect(partner.getByRole("button", { name: /^L1C1,/ })).toBeVisible();

  const client = new Client({ name: "reasoning-e2e", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), {
      requestInit: { headers: { authorization: "Bearer sudoku-e2e-token-local-only" } },
    }));
    const result = await client.callTool({ name: "set_annotations", arguments: {
      sessionId: state.sessionId, commandId: randomUUID(), annotationId: randomUUID(),
      expectedBoardRevision: state.boardRevision, chain: { cells: [{ row: 1, column: 1 }] }, comment: "Regarde ce bloc.",
    } });
    expect(result.isError).not.toBe(true);
    await expect(partner.getByText("Regarde ce bloc.")).toBeVisible();
    await expect(partner.getByLabel("Couche professeur")).toBeVisible();
    await expect(page.getByText("Regarde ce bloc.")).toBeVisible();
  } finally {
    await client.close();
  }
  await openPartieMenu(page);
  await page.getByRole("button", { name: "Rejouer", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Événement du replay" })).toBeVisible();
  await page.getByRole("button", { name: "Événement précédent" }).click();
  await page.getByRole("button", { name: "Événement précédent" }).click();
  await expect(page.getByText("Brouillon", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Retour à la partie" }).click();
  await expect(page.getByText("Abandonnée", { exact: true })).toBeVisible();
});

test("une copie d’un événement reste indépendante de la partie active", async ({ page }) => {
  await startGame(page, 6, "copie");
  const { state } = (await (await page.request.get("/api/sessions/active")).json()) as { state: GameView };
  await openPartieMenu(page);
  await page.getByRole("button", { name: "Rejouer", exact: true }).click();
  await page.getByRole("button", { name: "Créer une copie de cet état" }).click();
  await expect(page.getByText("Copie de travail", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Grille de sudoku").getByRole("button")).toHaveCount(36);
  const first = page.getByLabel("Grille de sudoku").getByRole("button", { name: /vide/ }).first();
  const id = (await first.getAttribute("aria-label"))!.split(",")[0];
  await first.click();
  await page.getByRole("button", { name: "Chiffre 1", exact: true }).click();
  await expect(page.getByRole("button", { name: `${id}, 1` })).toBeVisible();
  const active = (await (await page.request.get("/api/sessions/active")).json()).state;
  expect(active.sessionId).toBe(state.sessionId);
  expect(active.boardRevision).toBe(state.boardRevision);
});
