import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { devices, expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { GameEvent, GameView } from "../../src/session/game.ts";
import { solveExact } from "../../src/sudoku/solver.ts";
import { markStuck, startGame, openPartieMenu } from "../browser-game.ts";

test("joue au tactile sur WebKit, reprend sur Chromium et exporte le blocage", async ({ browser, playwright, baseURL }, testInfo) => {
  const webkit = await playwright.webkit.launch();
  try {
    const phone = await webkit.newPage({ ...devices["iPhone 13"], baseURL });
    await startGame(phone, 6, "mobile-fixture");
    const board = phone.getByLabel("Grille de sudoku");
    const empty = board.getByRole("button", { name: /vide/ }).first();
    const address = (await empty.getAttribute("aria-label"))!.split(",")[0];
    const tile = board.getByRole("button", { name: new RegExp(`^${address},`) });

    await empty.tap();
    await phone.getByRole("button", { name: "Note", exact: true }).tap();
    await phone.getByRole("button", { name: "Chiffre 4", exact: true }).tap();
    await expect(tile).toHaveAccessibleName(`${address}, vide, notes 4`);
    await phone.getByRole("button", { name: "Surlignage", exact: true }).tap();
    await phone.getByRole("button", { name: "Chiffre 4", exact: true }).tap();
    await markStuck(phone, "Je cherche dans le bloc.");
    await expect(phone.getByText("Dernier blocage enregistré", { exact: false })).toBeVisible();
    await phone.screenshot({ path: testInfo.outputPath("mobile.png"), fullPage: true });

    const desktop = await browser.newPage({ baseURL });
    await desktop.goto("/");
    await expect(desktop.getByRole("button", { name: `${address}, vide, notes 4` })).toBeVisible();
    await desktop.keyboard.press("Control+z");
    await expect(desktop.getByRole("button", { name: `${address}, vide`, exact: true })).toBeVisible();
    await desktop.getByRole("button", { name: "Rétablir" }).click();
    await expect(desktop.getByRole("button", { name: `${address}, vide, notes 4` })).toBeVisible();
    await desktop.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(desktop.getByText("Partie en pause")).toBeVisible();

    await openPartieMenu(desktop);
    await desktop.getByRole("button", { name: "Exporter", exact: true }).click();
    const [download] = await Promise.all([
      desktop.waitForEvent("download"),
      desktop.getByRole("link", { name: "Exporter le journal JSON" }).click(),
    ]);
    const data = JSON.parse(await readFile((await download.path())!, "utf8")) as { schemaVersion: number; sessionId: string; events: GameEvent[] };
    expect(data.schemaVersion).toBe(1);
    expect(data.events.flatMap((event) => event.type === "ACTION" ? [event.data.action.type] : [])).toEqual([
      "SELECT_CELL", "SET_INPUT_MODE", "TOGGLE_NOTE", "SET_INPUT_MODE", "HIGHLIGHT_DIGIT", "MARK_STUCK", "UNDO", "REDO", "PAUSE",
    ]);
    const client = new Client({ name: "browser-e2e", version: "1.0.0" });
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), {
        requestInit: { headers: { authorization: "Bearer sudoku-e2e-token-local-only" } },
      }));
      const response = await client.callTool({ name: "get_last_blockage", arguments: { sessionId: data.sessionId } });
      expect(response.isError).not.toBe(true);
      const content = response.content as { text: string }[];
      const blockage = JSON.parse(content[0].text);
      expect(blockage.event).toEqual(data.events.find((event) => event.type === "ACTION" && event.data.action.type === "MARK_STUCK"));
      expect(blockage.event.data.action.text).toBe("Je cherche dans le bloc.");
      expect(blockage.state.status).toBe("running");
    } finally {
      await client.close();
    }

    await desktop.screenshot({ path: testInfo.outputPath("desktop.png"), fullPage: true });
    await desktop.close();
  } finally {
    await webkit.close();
  }
});

test("renvoie une action après un rechargement sans la dupliquer après une réponse perdue", async ({ page }) => {
  await startGame(page, 9, "retry");
  const tile = page.getByLabel("Grille de sudoku").getByRole("button", { name: /vide/ }).first();
  await expect(tile).toBeVisible();
  const address = (await tile.getAttribute("aria-label"))!.split(",")[0];

  const active = await page.request.get("/api/sessions/active");
  const { state } = await active.json();
  await page.route("**/actions", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await tile.click();
  await expect(page.getByText("Connexion interrompue")).toBeVisible();
  await page.getByRole("button", { name: "Chiffre 3", exact: true }).click();
  page.once("dialog", async (dialog) => { await dialog.accept(); });
  await page.reload();
  await expect(page.getByRole("button", { name: `${address}, 3` })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("À jour", { exact: true })).toBeVisible();
  const events = await page.request.get(`/api/sessions/${state.sessionId}/events`);
  expect((await events.json()).events.map((event: GameEvent) => event.type === "ACTION" ? event.data.action.type : event.type))
    .toEqual(["SESSION_STARTED", "SELECT_CELL", "PLACE_VALUE"]);
});

test("termine une partie par le site et conserve la fin après rechargement", async ({ page }) => {
  await startGame(page, 6, "fin-de-partie");
  const board = page.getByLabel("Grille de sudoku");
  await expect(board.getByRole("button")).toHaveCount(36);
  const { state } = (await (await page.request.get("/api/sessions/active")).json()) as { state: GameView };
  const solved = solveExact(state.puzzle, state.puzzle.initialGrid);
  if (solved.kind !== "searched" || !solved.solution) throw new Error("Missing puzzle solution");
  for (const [row, values] of solved.solution.entries()) {
    for (const [column, digit] of values.entries()) {
      if (state.puzzle.initialGrid[row][column]) continue;
      const name = `L${row + 1}C${column + 1}`;
      const tile = board.getByRole("button", { name: new RegExp(`^${name},`) });
      await tile.click();
      await page.keyboard.press(String(digit));
      await expect(tile).toHaveAccessibleName(`${name}, ${digit}`);
    }
  }
  await expect(page.getByText("Grille terminée")).toBeVisible();
  const clock = await page.getByLabel("Temps de jeu").textContent();
  await page.reload();
  await expect(page.getByText("Grille terminée")).toBeVisible();
  await expect(page.getByLabel("Temps de jeu")).toHaveText(clock!);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("Partie en pause")).toBeVisible();
  await page.getByRole("button", { name: "Rétablir" }).click();
  await expect(page.getByText("Grille terminée")).toBeVisible();
});

test("refuse l’écriture périmée d’un second onglet et laisse les deux tentatives dans le journal", async ({ page, context }) => {
  await startGame(page, 6, "concurrence");
  const board = page.getByLabel("Grille de sudoku");
  const tile = board.getByRole("button", { name: /vide/ }).first();
  const address = (await tile.getAttribute("aria-label"))!.split(",")[0];
  await tile.click();
  await expect(tile).toHaveAttribute("aria-pressed", "true");
  const second = await context.newPage();
  await second.route("**/api/live", (route) => route.abort());
  await second.goto("/");
  const sameCell = second.getByRole("button", { name: new RegExp(`^${address},`) });
  await expect(sameCell).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Chiffre 1", exact: true }).click();
  await expect(board.getByRole("button", { name: `${address}, 1` })).toBeVisible();
  await second.getByRole("button", { name: "Chiffre 2", exact: true }).click();
  await expect(second.getByText("La partie a changé sur un autre appareil. L’état a été rechargé.")).toBeVisible();
  await expect(sameCell).toHaveAccessibleName(`${address}, 1`);
  const { state } = (await (await page.request.get("/api/sessions/active")).json()) as { state: GameView };
  const response = await page.request.get(`/api/sessions/${state.sessionId}/events`);
  const { events } = (await response.json()) as { events: GameEvent[] };
  expect(events.at(-2)?.data).toMatchObject({ action: { type: "PLACE_VALUE", digit: 1 }, result: { outcome: "applied" } });
  expect(events.at(-1)?.data).toMatchObject({ action: { type: "PLACE_VALUE", digit: 2 }, result: { outcome: "rejected", reason: "stale_state" } });
});
