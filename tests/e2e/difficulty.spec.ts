import { expect, test } from "@playwright/test";
import { openNewGame } from "../browser-game.ts";

test("choisit Difficile avant de commencer et retrouve le niveau après rechargement", async ({ page }) => {
  await page.goto("./");
  const setup = await openNewGame(page);
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption("9");
  await setup.getByLabel("Difficulté").selectOption("hard");
  await setup.getByRole("button", { name: "Jouer en 9 × 9", exact: true }).click();
  const board = page.getByRole("region", { name: "Grille 9 × 9" });
  await expect(board.getByText("Difficile", { exact: true })).toBeVisible();
  await page.reload();
  await expect(board.getByText("Difficile", { exact: true })).toBeVisible();
  await expect((await openNewGame(page)).getByLabel("Difficulté")).toHaveValue("hard");
});
