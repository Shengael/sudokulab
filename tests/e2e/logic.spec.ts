import { expect, test } from "@playwright/test";
import { readActiveGame, startGame } from "../browser-game.ts";

test("révèle l’indice par étapes puis applique et annule une déduction", async ({ page }) => {
  await startGame(page, 6, "indice");
  const part = page.getByRole("region", { name: "Indices logiques" });
  await part.getByRole("button", { name: "Demander un indice" }).click();
  await expect(part.getByText("Niveau 1 sur 6")).toBeVisible();
  await expect(part.getByRole("button", { name: "Appliquer l’indice" })).toHaveCount(0);
  for (let level = 2; level <= 6; level++) {
    await part.getByRole("button", { name: "Indice suivant" }).click();
    await expect(part.getByText(`Niveau ${level} sur 6`)).toBeVisible();
  }
  const game = () => readActiveGame(page);
  const before = await game();
  await part.getByRole("button", { name: "Appliquer l’indice" }).click();
  await expect(part.getByRole("button", { name: "Demander un indice" })).toBeVisible();
  const after = await game();
  expect(after.boardRevision).toBeGreaterThan(before.boardRevision);
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect.poll(async () => (await game()).tiles).toEqual(before.tiles);
  expect((await game()).verifiedEliminations).toEqual(before.verifiedEliminations);
});

test("explique la contradiction à côté de la demande d’indice et efface le diagnostic après correction", async ({ page }) => {
  await startGame(page, 6, "indice-conflit");
  const board = page.getByLabel("Grille de sudoku");
  const first = board.getByRole("button", { name: /vide/ }).first();
  const address = (await first.getAttribute("aria-label"))!.split(",")[0];
  const row = address.split("C")[0];
  const given = board.getByRole("button", { name: new RegExp(`^${row}C\\d+, [1-6] initial`) }).first();
  const digit = (await given.getAttribute("aria-label"))!.match(/, (\d) initial/)![1];
  await first.click();
  await page.getByRole("button", { name: `Chiffre ${digit}`, exact: true }).click();
  const panel = page.getByRole("region", { name: "Indices logiques" });
  await panel.getByRole("button", { name: "Demander un indice" }).click();
  await expect(panel.getByRole("status")).toContainText("Deux chiffres identiques");
  await page.reload();
  await expect(panel.getByRole("status")).toContainText("Deux chiffres identiques");
  const resume = page.getByRole("button", { name: "Reprendre", exact: true });
  if (await resume.isVisible()) await resume.click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(panel.getByRole("status")).toHaveCount(0);
  await panel.getByRole("button", { name: "Demander un indice" }).click();
  await expect(panel.getByText("Niveau 1 sur 6")).toBeVisible();
});
