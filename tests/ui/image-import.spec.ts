import { expect, test } from "@playwright/test";
import { clues, corners, image } from "../image-grid-fixture.ts";

test("corrige les coins d’une photo inclinée et lit les chiffres", async ({ page, context }) => {
  await page.goto("./");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Importer une grille" }).click();
  const dialog = page.getByRole("dialog", { name: "Importer une grille" });
  await dialog.getByLabel("Choisir une image").setInputFiles({
    name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(await image(page, true), "base64"),
  });
  const preview = dialog.getByRole("img", { name: "Image à recadrer" });
  await expect.poll(() => preview.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(550);
  const bounds = (await preview.boundingBox())!;
  await dialog.getByRole("button", { name: "Replacer les coins" }).click();
  for (const [x, y] of [corners[0], corners[1], corners[2], [corners[0][0], corners[2][1]]]) {
    const affineX = x - 0.085 * y + 35;
    const affineY = 0.075 * x + 0.96 * y - 10;
    const scale = 1 / (1 + 0.00025 * affineY);
    await preview.click({ position: {
      x: (275 + (affineX - 275) * scale) / 550 * bounds.width,
      y: affineY * scale / 520 * bounds.height,
    } });
  }
  await dialog.getByRole("button", { name: "Lire les chiffres" }).click();
  const cells = dialog.getByRole("group", { name: "Grille reconnue" }).getByRole("textbox");
  await expect(cells).toHaveCount(81);
  expect(await cells.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value || "0").join(""))).toBe(clues);
});
