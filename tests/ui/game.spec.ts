import { expect, test } from "@playwright/test";
import { openNewGame, startGame, openPartieMenu } from "../browser-game.ts";

test("affiche la grille 9×9, les cibles de saisie et le focus à 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await startGame(page, 9, "vue-etroite");
  const grid = page.getByLabel("Grille de sudoku");
  await expect(grid.getByRole("button")).toHaveCount(81);
  const keys = page.getByLabel("Chiffres", { exact: true }).getByRole("button");
  await expect(keys).toHaveCount(9);
  const targets = await keys.evaluateAll((buttons) => buttons.map((button) => {
    const { width, height, top } = button.getBoundingClientRect();
    return { width, height, top };
  }));
  expect(new Set(targets.map(({ top }) => top)).size).toBe(2);
  expect(targets.every(({ width, height }) => width >= 44 && height >= 44)).toBe(true);
  expect(await page.locator("body").evaluate((body) => body.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(700);
  const first = grid.getByRole("button", { name: /^L1C1,/ });
  const next = grid.getByRole("button", { name: /^L1C2,/ });
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(next).toHaveAttribute("aria-pressed", "true");
  await expect(next).toBeFocused();
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Chiffre", exact: true })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(next).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Demander un indice", exact: true })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Ajouter un commentaire", exact: true })).toBeInViewport();
});

test("rend visibles notes multiples, conflits, gomme et commandes de pause", async ({ page }) => {
  await startGame(page, 6, "interface");
  const board = page.getByLabel("Grille de sudoku");
  await expect(board.getByRole("button")).toHaveCount(36);

  const labels = await board.getByRole("button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label") ?? ""));
  const row = Array.from({ length: 6 }, (_, index) => `L${index + 1}`).find((name) =>
    labels.filter((label) => label.startsWith(`${name}C`) && label.endsWith("vide")).length >= 2 &&
    labels.some((label) => label.startsWith(`${name}C`) && label.endsWith("initial")));
  if (!row) throw new Error("Expected a row with two empty cells and a given");
  const blanks = board.getByRole("button", { name: new RegExp(`^${row}C\\d+, vide`) });
  const position = (await blanks.first().getAttribute("aria-label"))!.split(",")[0];
  const secondPosition = (await blanks.nth(1).getAttribute("aria-label"))!.split(",")[0];
  const first = board.getByRole("button", { name: new RegExp(`^${position},`) });
  const other = board.getByRole("button", { name: new RegExp(`^${secondPosition},`) });

  const settings = page.getByRole("button", { name: "Réglages", exact: true });
  await openPartieMenu(page);
  await settings.click();
  const dialog = page.getByRole("dialog", { name: "Réglages" });
  const multi = page.getByRole("checkbox", { name: "Sélection multiple" });
  await multi.click();
  await expect(multi).toBeChecked();
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await first.click();
  await other.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await expect(page.getByRole("button", { name: "Note", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Chiffre 2", exact: true }).click();
  await expect(first).toHaveAccessibleName(`${position}, vide, notes 2`);
  await expect(other).toHaveAccessibleName(`${secondPosition}, vide, notes 2`);
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(first).toHaveAccessibleName(`${position}, vide`);
  await expect(other).toHaveAccessibleName(`${secondPosition}, vide`);

  const given = board.getByRole("button", { name: new RegExp(`^${row}C\\d+, [1-6] initial`) }).first();
  const digit = (await given.getAttribute("aria-label"))!.match(/, (\d) initial/)![1];
  await openPartieMenu(page);
  await settings.click();
  const conflicts = page.getByRole("checkbox", { name: "Signaler les conflits" });
  await conflicts.click();
  await expect(conflicts).toBeChecked();
  await multi.click();
  await expect(multi).not.toBeChecked();
  await dialog.getByRole("button", { name: "Fermer", exact: true }).click();
  await first.click();
  await page.getByRole("button", { name: "Chiffre", exact: true }).click();
  await page.getByRole("button", { name: `Chiffre ${digit}`, exact: true }).click();
  await expect(first).toHaveAccessibleName(`${position}, ${digit}, conflit`);
  await expect(given).toHaveAccessibleName(/initial, conflit$/);
  await given.click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(page.getByText("Ce chiffre fait partie de la grille initiale.")).toBeVisible();

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByText("Partie en pause")).toBeVisible();
  await expect(page.locator(".board-viewport")).toHaveCSS("filter", /^blur\([1-9]/);
  await first.click();
  await page.getByRole("button", { name: "Effacer", exact: true }).click();
  await expect(page.getByText("Reprends la partie pour modifier la grille.")).toBeVisible();
  await page.getByRole("button", { name: "Reprendre", exact: true }).click();
  await expect(page.getByText("Partie en pause")).toHaveCount(0);
  await expect(page.locator(".board-viewport")).toHaveCSS("filter", "none");
});

test("permet de sélectionner Expert en 4×4", async ({ page }) => {
  await startGame(page, 6, "choix-niveau");
  const setup = await openNewGame(page);
  await setup.getByLabel("Difficulté").selectOption("hard");
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption("4");
  await setup.getByLabel("Difficulté").selectOption("expert");
  await setup.getByRole("button", { name: "Jouer en 4 × 4", exact: true }).click();
  await expect(page.getByRole("region", { name: "Grille 4 × 4" }).getByText("Expert", { exact: true })).toBeVisible();
});

test("ouvre et ferme les fenêtres sans afficher les champs de jeu en permanence", async ({ page }) => {
  await startGame(page, 6, "fenetres");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("dialog[open]").getByLabel("Commentaire")).toHaveCount(0);
  await expect(page.getByLabel("Difficulté")).not.toBeVisible();

  const settings = page.getByRole("button", { name: "Réglages", exact: true });
  await openPartieMenu(page);
  await settings.click();
  await expect(page.getByRole("dialog", { name: "Réglages" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Partie", { exact: true })).toBeFocused();

  await page.getByRole("button", { name: "Ajouter un commentaire", exact: true }).click();
  const comment = page.getByRole("dialog", { name: "Ajouter un commentaire" });
  await comment.getByLabel("Commentaire").fill("Une piste à vérifier.");
  await comment.getByRole("button", { name: "Enregistrer le commentaire" }).click();
  await expect(comment).toHaveCount(0);

  await openPartieMenu(page);
  await page.getByRole("button", { name: "Nouvelle partie", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Nouvelle partie" });
  await setup.getByRole("combobox", { name: "Taille", exact: true }).selectOption("16");
  await expect(setup.getByRole("button", { name: "Jouer en 16 × 16", exact: true })).toBeVisible();
  await setup.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Grille 6 × 6" })).toBeVisible();
});

test("remplit les notes à la prochaine partie depuis les réglages", async ({ page }) => {
  await startGame(page, 6, "notes-reglages");
  await openPartieMenu(page);
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Réglages" });
  const startNotes = settings.getByRole("checkbox", { name: "Remplir les notes au début des nouvelles parties" });
  await startNotes.click();
  await expect(startNotes).toBeChecked();
  await settings.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByText("Partie", { exact: true })).toBeFocused();
  const setup = await openNewGame(page);
  await expect(setup.getByRole("checkbox", { name: "Remplir les notes au départ" })).toBeChecked();
  await setup.getByRole("button", { name: "Jouer en 6 × 6", exact: true }).click();
  const grid = page.getByLabel("Grille de sudoku");
  await expect(grid.getByRole("button", { name: /vide, notes / }).first()).toBeVisible();
});

test("garde les commandes du 16 × 16 à l’écran et permet de grossir la grille", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await startGame(page, 16, "mobile-16");
  const board = page.getByLabel("Grille de sudoku");
  await expect(board.getByRole("button")).toHaveCount(256);
  await expect(page.getByRole("button", { name: "Ajouter un commentaire", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(700);
  await page.getByRole("button", { name: "Afficher 9–G", exact: true }).click();
  const key = page.getByRole("button", { name: "Chiffre G", exact: true });
  await expect(key).toBeInViewport();
  const empty = board.getByRole("button", { name: /vide/ }).first();
  const address = (await empty.getAttribute("aria-label"))!.split(",")[0];
  await empty.click();
  await key.click();
  await expect(board.getByRole("button", { name: `${address}, G`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Agrandir", exact: true }).click();
  const viewport = page.locator(".board-viewport");
  expect(await viewport.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await page.getByRole("button", { name: "Réduire", exact: true }).click();
  expect(await viewport.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("relance la PWA et recharge une grille sauvegardée hors ligne", async ({ page, context }) => {
  await startGame(page, 4, "hors-ligne");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  const board = page.getByLabel("Grille de sudoku");
  const empty = board.getByRole("button", { name: /vide/ }).first();
  const address = (await empty.getAttribute("aria-label"))!.split(",")[0];
  await empty.click();
  await page.getByRole("button", { name: "Chiffre 1", exact: true }).click();
  const played = board.getByRole("button", { name: `${address}, 1`, exact: true });
  await expect(played).toBeVisible();
  await page.reload();
  await expect(played).toBeVisible();
});
