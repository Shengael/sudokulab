import { expect, test } from "@playwright/test";
import { startGame, openPartieMenu } from "../browser-game.ts";

test("joue sans Maj, remappe une touche et préserve la saisie des commentaires", async ({ page }) => {
  await startGame(page, 6, "clavier");
  const board = page.getByLabel("Grille de sudoku");
  const first = board.getByRole("button", { name: /vide/ }).first();
  const address = (await first.getAttribute("aria-label"))!.split(",")[0];
  const tile = board.getByRole("button", { name: new RegExp(`^${address},`) });

  await first.click();
  await tile.dispatchEvent("keydown", { key: "&", code: "Digit1" });
  await expect(tile).toHaveAccessibleName(`${address}, 1`);
  await tile.dispatchEvent("keydown", { key: "à", code: "Digit0" });
  await expect(tile).toHaveAccessibleName(`${address}, vide`);

  async function settings() {
    await openPartieMenu(page);
    await page.getByRole("button", { name: "Réglages", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Réglages" });
    await dialog.getByText("Raccourcis clavier", { exact: true }).click();
    return dialog;
  }
  const firstSettings = await settings();
  await firstSettings.getByLabel("Touche pour 1", { exact: true }).fill("x");
  const erase = firstSettings.getByLabel("Touche pour effacer");
  await erase.press("Delete");
  await expect(erase).toHaveValue("Supprimer");
  await firstSettings.getByRole("button", { name: "Enregistrer les raccourcis" }).click();
  await expect(firstSettings.getByText("Raccourcis enregistrés.")).toBeVisible();
  await page.reload();
  const restored = await settings();
  await expect(restored.getByLabel("Touche pour effacer")).toHaveValue("Supprimer");
  await restored.getByRole("button", { name: "Fermer", exact: true }).click();

  await page.getByRole("button", { name: "Ajouter un commentaire", exact: true }).click();
  const notes = page.getByRole("dialog", { name: "Ajouter un commentaire", exact: true });
  const comment = notes.getByLabel("Commentaire");
  await comment.press("x");
  await expect(comment).toHaveValue("x");
  await notes.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(tile).toHaveAccessibleName(`${address}, vide`);
  const resume = page.getByRole("button", { name: "Reprendre", exact: true });
  if (await resume.isVisible()) await resume.click();
  await tile.click();
  await tile.press("x");
  await expect(tile).toHaveAccessibleName(`${address}, 1`);
  await tile.press("Delete");
  await expect(tile).toHaveAccessibleName(`${address}, vide`);
});

test("pilote les modes, l’historique et le chrono au clavier", async ({ page }) => {
  await startGame(page, 6, "clavier-commandes");
  const board = page.getByLabel("Grille de sudoku");
  const blank = board.getByRole("button", { name: /vide/ }).first();
  const address = (await blank.getAttribute("aria-label"))!.split(",")[0];
  const tile = board.getByRole("button", { name: new RegExp(`^${address},`) });

  await tile.click();
  await tile.press("n");
  await expect(page.getByRole("button", { name: "Note", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tile.press("2");
  await expect(tile).toHaveAccessibleName(`${address}, vide, notes 2`);

  await tile.press("s");
  await expect(page.getByRole("button", { name: "Surlignage", exact: true })).toHaveAttribute("aria-pressed", "true");
  await tile.press("2");
  await expect(tile.locator(".noted")).toHaveText("2");

  await tile.press("c");
  await tile.press("3");
  await expect(tile).toHaveAccessibleName(`${address}, 3`);
  await tile.press("z");
  await expect(tile).toHaveAccessibleName(`${address}, vide, notes 2`);
  await tile.press("y");
  await expect(tile).toHaveAccessibleName(`${address}, 3`);

  await tile.press("p");
  await expect(page.getByText("Partie en pause")).toBeVisible();
  await tile.press("p");
  await expect(page.getByText("Partie en pause")).not.toBeVisible();

  await openPartieMenu(page);
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Réglages" });
  await settings.getByText("Raccourcis clavier", { exact: true }).click();
  await settings.getByLabel("Touche pour pause / reprendre", { exact: true }).fill("t");
  await settings.getByRole("button", { name: "Enregistrer les raccourcis" }).click();
  await expect(settings.getByText("Raccourcis enregistrés.")).toBeVisible();
  await settings.getByRole("button", { name: "Fermer", exact: true }).click();
  await page.reload();
  await tile.press("t");
  await expect(page.getByText("Partie en pause")).toBeVisible();
});

test("enregistre A, Z et E même si Z était déjà attribuée à Annuler", async ({ page }) => {
  await startGame(page, 6, "clavier-aze");
  await openPartieMenu(page);
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Réglages" });
  await settings.getByText("Raccourcis clavier", { exact: true }).click();
  await settings.getByLabel("Touche pour mode chiffre", { exact: true }).fill("a");
  await settings.getByLabel("Touche pour mode note", { exact: true }).fill("z");
  await settings.getByLabel("Touche pour mode surlignage", { exact: true }).fill("e");
  await settings.getByRole("button", { name: "Enregistrer les raccourcis" }).click();
  await expect(settings.getByText("Raccourcis enregistrés.")).toBeVisible();
  await expect(settings.getByLabel("Touche pour annuler", { exact: true })).toHaveValue("n");

  await page.reload();
  const board = page.getByLabel("Grille de sudoku");
  const blank = board.getByRole("button", { name: /vide/ }).first();
  const address = (await blank.getAttribute("aria-label"))!.split(",")[0];
  const tile = board.getByRole("button", { name: new RegExp(`^${address},`) });
  await tile.click();
  for (const [key, mode] of [["z", "Note"], ["e", "Surlignage"], ["a", "Chiffre"]]) {
    await tile.press(key);
    await expect(page.getByRole("button", { name: mode, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await tile.press("3");
  await expect(tile).toHaveAccessibleName(`${address}, 3`);
  await tile.press("Control+z");
  await expect(tile).toHaveAccessibleName(`${address}, vide`);
});
