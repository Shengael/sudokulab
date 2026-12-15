import { expect, test } from "@playwright/test";
import { openPartieMenu } from "../browser-game.ts";

test("ouvre la leçon Skyscraper, demande un indice et enchaîne deux situations", async ({ page }) => {
  await page.goto("./");
  await openPartieMenu(page);
  await page.getByRole("link", { name: "Apprendre", exact: true }).click();
  await page.getByRole("button", { name: "Repérer un Skyscraper", exact: true }).click();
  await expect(page.getByText("Repère deux lignes", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Démarrer la leçon", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Skyscraper · Situation 1", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Indice suivant", exact: true }).click();
  await expect(page.getByText("Observe les deux sommets", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Une élimination est possible", exact: true }).click();
  await expect(page.getByText("Bonne réponse", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Situation suivante", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Skyscraper · Situation 2", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Aucune élimination utile", exact: true }).click();
  await expect(page.getByText("Bonne réponse", { exact: true })).toBeVisible();
});
