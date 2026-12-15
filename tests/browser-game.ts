import { expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { GameEvent, GameState } from "../src/session/game.ts";
import type { Difficulty } from "../src/contracts/game.ts";
import type { GameSize } from "../src/sudoku/sizes.ts";

export async function openPartieMenu(page: Page) {
  const menu = page.locator("details.game-menu");
  await expect(menu).toBeVisible();
  if ((await menu.getAttribute("open")) === null) await menu.locator(":scope > summary").click();
}

export async function openNewGame(page: Page) {
  if (await page.getByLabel("Grille de sudoku").isVisible()) await openPartieMenu(page);
  await page.getByRole("button", { name: "Nouvelle partie", exact: true }).click();
  return page.getByRole("dialog", { name: "Nouvelle partie", exact: true });
}

export async function startGame(page: Page, size: GameSize, seed: string, level: Difficulty = "easy") {
  await page.goto("./");
  const setup = await openNewGame(page);
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption(String(size));
  await setup.getByLabel("Difficulté").selectOption(level);
  await setup.getByRole("checkbox", { name: "Remplir les notes au départ" }).uncheck();
  await setup.getByText("Graine", { exact: true }).click();
  await setup.getByLabel("Graine (facultative)").fill(seed);
  await setup.getByRole("button", { name: `Jouer en ${size} × ${size}` }).click();
  await expect(page.getByLabel("Grille de sudoku").getByRole("button")).toHaveCount(size * size);
}

export async function addComment(page: Page, text: string) {
  await page.getByRole("button", { name: "Ajouter un commentaire", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Ajouter un commentaire", exact: true });
  await panel.getByLabel("Commentaire").fill(text);
  await panel.getByRole("button", { name: "Enregistrer le commentaire", exact: true }).click();
  await expect(page.getByText("Enregistrement…", { exact: true })).toHaveCount(0);
}

export async function readActiveGame(page: Page): Promise<GameState> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sudoku-lab.standalone.v1");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<GameState>((resolve, reject) => {
        const scope = db.transaction(["preferences", "games"]);
        const active = scope.objectStore("preferences").get("active");
        active.onsuccess = () => {
          const state = scope.objectStore("games").get(active.result);
          state.onsuccess = () => resolve(state.result as GameState);
        };
        scope.onabort = () => reject(scope.error);
      });
    } finally { db.close(); }
  });
}

export async function exportGame(page: Page) {
  await openPartieMenu(page);
  const completed = page.waitForEvent("download");
  await page.locator(".game-menu").getByRole("button", { name: "Exporter le journal", exact: true }).click();
  const data = await readFile(await (await completed).path(), "utf8");
  return JSON.parse(data) as { events: GameEvent[] };
}
