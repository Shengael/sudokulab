import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { archiveCommand, verifyArchive } from "../../src/session/archive.ts";
import { addComment, readActiveGame } from "../browser-game.ts";

test("joue hors ligne, retrouve son commentaire et partage la même grille depuis l’historique", async ({ page, context }) => {
  await page.route("**/api/**", (route) => route.abort());
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./");
  await expect(page.getByRole("button", { name: "Nouvelle partie", exact: true })).toBeEnabled();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Nouvelle partie", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Nouvelle partie" });
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption("16");
  await setup.getByRole("combobox", { name: "Difficulté", exact: true }).selectOption("expert");
  await setup.getByRole("button", { name: "Jouer en 16 × 16" }).click();
  const board = page.getByLabel("Grille de sudoku");
  await expect(board.getByRole("button")).toHaveCount(256);
  const tile = board.getByRole("button", { name: /vide/ }).first();
  const address = (await tile.getAttribute("aria-label"))!.split(",")[0];
  await tile.click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await addComment(page, "Je cherche dans le bloc.");
  const original = await readActiveGame(page);

  await page.goto("./?history=1");
  await expect(page.getByRole("heading", { name: "Historique" })).toBeVisible();
  await page.getByRole("button", { name: "Actions de la partie" }).click();
  await page.getByRole("button", { name: "Copier la partie", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(`[${address}] : Je cherche dans le bloc.`);
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain("Effacer");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter le journal", exact: true }).click();
  const archive = JSON.parse(await readFile(await (await download).path(), "utf8"));
  const parsed = archiveCommand.parse({ commandId: crypto.randomUUID(), archive });
  expect(() => verifyArchive(parsed.archive)).not.toThrow();
  expect(parsed.archive.events).toEqual(expect.arrayContaining([
    expect.objectContaining({ data: expect.objectContaining({ action: expect.objectContaining({ type: "SELECT_CELL" }) }) }),
    expect.objectContaining({ data: expect.objectContaining({ action: expect.objectContaining({ type: "ERASE" }), result: { outcome: "unchanged" } }) }),
    expect.objectContaining({ data: expect.objectContaining({ action: { type: "COMMENT", text: "Je cherche dans le bloc." } }) }),
  ]));
  await page.getByRole("button", { name: "Partager la grille", exact: true }).click();
  const link = await page.getByRole("textbox", { name: "Lien de la grille" }).inputValue();
  expect(link).toContain("/sudoku-lab/#g=");
  await page.goto(link);
  await page.getByRole("button", { name: "Jouer cette grille", exact: true }).click();
  await expect(board.getByRole("button")).toHaveCount(256);
  const shared = await readActiveGame(page);
  expect(shared.puzzle.initialGrid).toEqual(original.puzzle.initialGrid);
  expect(shared.sessionId).not.toBe(original.sessionId);
  expect(shared.sequence).toBe(1);

  await page.goto("./?history=1");
  await expect(page.getByRole("button", { name: "Actions de la partie" })).toHaveCount(2);
  await page.getByRole("link", { name: "Apprendre", exact: true }).click();
  await page.getByRole("button", { name: "Écarter un faux Skyscraper", exact: true }).click();
  await page.getByRole("button", { name: "Démarrer la leçon" }).click();
  await page.getByRole("button", { name: "Aucune élimination utile", exact: true }).click();
  await expect(page.getByText("Bonne réponse", { exact: true })).toBeVisible();
});
