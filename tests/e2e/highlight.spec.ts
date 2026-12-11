import { expect, test } from "@playwright/test";
import { startGame, openPartieMenu } from "../browser-game.ts";

test("repère un chiffre dans les valeurs et les notes, puis joue sans cette aide", async ({ page }) => {
  await startGame(page, 6, "reperage");
  const board = page.getByLabel("Grille de sudoku");
  const given = board.getByRole("button", { name: /initial$/ }).first();
  const digit = Number((await given.getAttribute("aria-label"))!.match(/, (\d) initial$/)![1]);
  const blank = board.getByRole("button", { name: /vide/ }).first();
  const address = (await blank.getAttribute("aria-label"))!.split(",")[0];
  const note = board.getByRole("button", { name: new RegExp(`^${address},`) });
  const settings = page.getByRole("button", { name: "Réglages", exact: true });
  const control = page.getByRole("checkbox", { name: "Repérage des chiffres", exact: true });
  const close = page.getByRole("dialog", { name: "Réglages" }).getByRole("button", { name: "Fermer", exact: true });

  await blank.click();
  await page.getByRole("button", { name: "Note", exact: true }).click();
  await page.getByRole("button", { name: `Chiffre ${digit}`, exact: true }).click();
  await expect(note).toHaveAccessibleName(`${address}, vide, notes ${digit}`);
  await given.click();
  await expect(given).not.toHaveClass(/marked/);

  await openPartieMenu(page);
  await settings.click();
  await expect(control).not.toBeChecked();
  await control.click();
  await expect(control).toBeChecked();
  await close.click();
  await expect(given).toHaveClass(/marked/);
  await expect(note.locator(".noted")).toHaveText(String(digit));
  await note.click();
  await expect(given).toHaveClass(/marked/);
  await page.reload();
  await expect(note.locator(".noted")).toHaveText(String(digit));
  await openPartieMenu(page);
  await settings.click();
  await expect(control).toBeChecked();
  await control.click();
  await expect(control).not.toBeChecked();
  await close.click();
  await expect(board.locator(".marked, .noted")).toHaveCount(0);
  await expect(note).toHaveAccessibleName(`${address}, vide, notes ${digit}`);
});
