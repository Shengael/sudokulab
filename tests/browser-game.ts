import { expect, type Page } from "@playwright/test";

export async function openPartieMenu(page: Page) {
  const menu = page.locator("details.game-menu");
  await expect(menu).toBeVisible();
  if ((await menu.getAttribute("open")) === null) await menu.locator(":scope > summary").click();
}

export async function openReflection(page: Page) {
  const panel = page.locator("details.game-reflection");
  await expect(panel).toBeVisible();
  if ((await panel.getAttribute("open")) === null) await panel.locator(":scope > summary").click();
}

export async function openNewGame(page: Page) {
  await expect(page.getByText("À jour", { exact: true })).toBeVisible();
  if (await page.getByLabel("Grille de sudoku").isVisible()) await openPartieMenu(page);
  await page.getByRole("button", { name: "Nouvelle partie", exact: true }).click();
  return page.getByRole("dialog", { name: "Nouvelle partie", exact: true });
}

export async function startGame(page: Page, size: 6 | 9, seed: string) {
  await page.goto("/");
  const setup = await openNewGame(page);
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption(String(size));
  await setup.getByLabel("Difficulté").selectOption("easy");
  await setup.getByRole("checkbox", { name: "Remplir les notes au départ" }).uncheck();
  await setup.getByText("Graine", { exact: true }).click();
  await setup.getByLabel("Graine (facultative)").fill(seed);
  const created = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/sessions" && response.request().method() === "POST");
  await setup.getByRole("button", { name: `Jouer en ${size} × ${size}` }).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByText("À jour", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Grille de sudoku").getByRole("button")).toHaveCount(size * size);
}

export async function markStuck(page: Page, text: string) {
  await page.getByRole("button", { name: "Je suis bloqué", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Je suis bloqué", exact: true });
  await panel.getByLabel("Piste ou commentaire").fill(text);
  await panel.getByRole("button", { name: "Enregistrer le blocage", exact: true }).click();
}
