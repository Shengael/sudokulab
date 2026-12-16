import { expect, test } from "@playwright/test";

test("garde la grille et les indices accessibles hors ligne sur un écran de 320 px", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("./?learning=1");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "X-Wing", exact: true }).click();
  const grid = page.getByLabel("Grille de sudoku", { exact: true });
  await expect(grid.getByRole("button")).toHaveCount(81);
  await page.getByRole("button", { name: "Explication suivante" }).click();
  await page.getByRole("button", { name: "Diagonale montante" }).click();
  await expect(page.getByRole("button", { name: "Diagonale montante" })).toHaveAttribute("aria-pressed", "true");
  await expect(grid).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Explication suivante" })).toBeInViewport({ ratio: 1 });

  await page.getByRole("button", { name: "Retour aux cours" }).click();
  await page.getByRole("button", { name: "Exercices", exact: true }).click();
  await page.getByRole("button", { name: "Commencer l’entraînement mixte" }).click();
  await grid.getByRole("button", { name: /^L3C1,/ }).click();
  const candidate = page.getByRole("button", { name: "Retirer 1", exact: true });
  await expect(candidate).toBeVisible();
  expect(await candidate.evaluate((button) => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await candidate.click();
  const hint = page.getByRole("button", { name: "Afficher un indice" });
  await hint.click();
  await hint.click();
  await expect(page.getByRole("status")).toContainText("Paire cachée");
  await expect(grid).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Vérifier le coup" }).click();
  await expect(page.getByRole("status")).toContainText("Bonne réponse");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(700);
});
