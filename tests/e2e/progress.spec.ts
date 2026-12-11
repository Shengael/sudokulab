import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { markStuck, startGame, openPartieMenu } from "../browser-game.ts";

test("retrouve le blocage de la partie, le feedback et l’exercice préparé via MCP", async ({ page, baseURL }) => {
  await startGame(page, 6, "suivi");
  await markStuck(page, "Je ne vois pas la cible.");
  await expect(page.getByText("Dernier blocage enregistré", { exact: false })).toBeVisible();
  const tile = page.getByLabel("Grille de sudoku").getByRole("button", { name: /vide/ }).first();
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");

  const client = new Client({ name: "progress-e2e", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), {
      requestInit: { headers: { authorization: "Bearer sudoku-e2e-token-local-only" } },
    }));
    const response = await client.callTool({ name: "get_last_blockages", arguments: { limit: 3 } });
    expect(response.isError).not.toBe(true);
    const content = response.content as { text: string }[];
    const markers = JSON.parse(content[0].text);
    expect(markers[0].comment).toBe("Je ne vois pas la cible.");
    const feedback = await client.callTool({ name: "save_feedback", arguments: {
      id: randomUUID(), sessionId: markers[0].sessionId, text: "Cherche les deux sommets.",
    } });
    expect(feedback.isError).not.toBe(true);
    const exercise = await client.callTool({ name: "create_exercise", arguments: {
      id: randomUUID(), title: "Exercice ciblé par le professeur", seed: "skyscraper-0", useful: true,
    } });
    expect(exercise.isError).not.toBe(true);
  } finally { await client.close(); }

  await openPartieMenu(page);
  await page.getByRole("link", { name: "Progresser", exact: true }).click();
  await expect(page.getByText("Cherche les deux sommets.", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Je ne vois pas la cible.", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Événement du replay" });
  await expect(slider).toHaveValue("2");
  await page.getByRole("button", { name: "Événement suivant" }).click();
  await expect(slider).toHaveValue("3");
  await openPartieMenu(page);
  await page.getByRole("link", { name: "Apprendre", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exercice ciblé par le professeur", exact: true })).toBeVisible();
});

test("importe un export depuis le site et ouvre une archive de replay séparée", async ({ page }) => {
  await startGame(page, 6, "archive-site");
  await markStuck(page, "Contexte de l’archive");
  await expect(page.getByText("Dernier blocage enregistré", { exact: false })).toBeVisible();
  const state = (await (await page.request.get("/api/sessions/active")).json()).state;
  const archive = await page.request.get(`/api/sessions/${state.sessionId}/export`);
  await openPartieMenu(page);
  await page.getByRole("link", { name: "Progresser", exact: true }).click();
  await page.getByLabel("Importer un journal JSON").setInputFiles({
    name: "partie.json", mimeType: "application/json", buffer: await archive.body(),
  });
  await expect(page.getByText("Archive en lecture seule")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Événement du replay" })).toHaveValue("2");
  const latest = (await (await page.request.get("/api/sessions/active")).json()).state;
  expect(latest.sessionId).toBe(state.sessionId);
});
