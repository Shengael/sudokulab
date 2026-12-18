import { expect, test } from "@playwright/test";
import { clues, image } from "../image-grid-fixture.ts";
import { readActiveGame } from "../browser-game.ts";

test("colle une capture et joue la grille reconnue après réouverture hors ligne", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("./");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Importer une grille" }).click();
  const dialog = page.getByRole("dialog", { name: "Importer une grille" });
  await page.evaluate(async (base64) => {
    const png = new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: "image/png" });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  }, await image(page, false));
  await dialog.getByRole("textbox", { name: "Coller une capture d’écran" }).press("ControlOrMeta+V");
  await dialog.getByRole("button", { name: "Lire les chiffres" }).click();
  const cells = dialog.getByRole("group", { name: "Grille reconnue" }).getByRole("textbox");
  await expect(cells).toHaveCount(81);
  expect(await cells.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value || "0").join(""))).toBe(clues);
  await cells.first().fill("3");
  await dialog.getByRole("button", { name: "Jouer cette grille" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog).toBeVisible();
  await cells.first().fill("5");
  await dialog.getByRole("button", { name: "Jouer cette grille" }).click();
  await expect(dialog).toBeHidden();
  expect((await readActiveGame(page)).puzzle.initialGrid.flat().join("")).toBe(clues);
});
