import { expect, test } from "@playwright/test";
import { findPracticePosition } from "../../src/learning/blockage-training.ts";
import { findDeductions } from "../../src/sudoku/logic.ts";
import { startGame, openPartieMenu, exportGame, readActiveGame } from "../browser-game.ts";

test("lit le journal, retrouve la grille et reprend à un message sans effacer l’historique", async ({ page }) => {
  await startGame(page, 6, "journal-web");
  const tile = page.getByLabel("Grille de sudoku").getByRole("button", { name: /vide/ }).first();
  const address = (await tile.getAttribute("aria-label"))!.split(",")[0];
  const target = page.getByRole("button", { name: new RegExp(`^${address},`) });
  await target.click();
  await target.press("n");
  await target.press("6");
  await expect(target).toHaveAccessibleName(`${address}, vide, notes 6`);
  await page.getByRole("button", { name: "Ajouter un commentaire", exact: true }).click();
  const comment = page.getByRole("dialog", { name: "Ajouter un commentaire" });
  await comment.getByLabel("Commentaire").fill("Je garde le 6.");
  await comment.getByRole("button", { name: "Enregistrer le commentaire" }).click();
  await target.press("c");
  await target.press("4");
  await expect(target).toHaveAccessibleName(`${address}, 4`);

  await page.getByRole("button", { name: "Journal", exact: true }).click();
  const journal = page.getByRole("dialog", { name: "Journal" });
  const note = journal.getByRole("article").filter({ hasText: `6 ajouté en note en ${address}` });
  await expect(note.getByRole("img", { name: "Aperçu de la grille" })).toBeVisible();
  await expect(journal.getByText("Je garde le 6.", { exact: true })).toBeVisible();
  await note.getByRole("button", { name: "Reprendre ici" }).click();
  await expect(target).toHaveAccessibleName(`${address}, vide, notes 6`);

  const { events } = await exportGame(page);
  expect(events.at(-1)).toMatchObject({ type: "ACTION", data: { action: { type: "RESTORE_STATE" } } });
  expect(events.some((event) => event.type === "ACTION" && event.data.action.type === "PLACE_VALUE")).toBe(true);
});

test("lit et met en pause la partie sans modifier la grille en cours", async ({ page }) => {
  await startGame(page, 6, "journal-video");
  const empty = page.getByLabel("Grille de sudoku").getByRole("button", { name: /vide/ }).first();
  const address = (await empty.getAttribute("aria-label"))!.split(",")[0];
  await empty.click();
  await page.keyboard.press("2");
  await expect(page.getByRole("button", { name: `${address}, 2` })).toBeVisible();
  await openPartieMenu(page);
  await page.getByRole("button", { name: "Rejouer", exact: true }).click();
  const replay = page.getByRole("region", { name: "Replay", exact: true });
  const slider = replay.getByRole("slider", { name: "Événement du replay" });
  const end = await slider.getAttribute("max");
  await replay.getByRole("combobox", { name: "Vitesse de lecture" }).selectOption("0.5");
  await replay.getByRole("button", { name: "Lire le replay" }).click();
  await expect(slider).not.toHaveValue(end!);
  await replay.getByRole("button", { name: "Pause du replay" }).click();
  await replay.getByRole("button", { name: "Retour à la partie" }).click();
  await expect(page.getByRole("button", { name: `${address}, 2` })).toBeVisible();
});

test("s’entraîne sur un blocage passé puis sur une autre grille sans modifier la partie", async ({ page }) => {
  await startGame(page, 6, "journal-training");
  const board = page.getByLabel("Grille de sudoku");
  const tile = board.getByRole("button", { name: /vide/ }).first();
  const address = (await tile.getAttribute("aria-label"))!.split(",")[0];
  await page.getByRole("button", { name: "Je suis bloqué", exact: true }).click();
  await tile.click();
  await page.keyboard.press("2");
  await expect(board.getByRole("button", { name: new RegExp(`^${address}, 2`) })).toBeVisible();
  const current = await readActiveGame(page);
  await page.context().setOffline(true);

  await page.getByRole("button", { name: "Journal", exact: true }).click();
  const journal = page.getByRole("dialog", { name: "Journal" });
  await journal.getByRole("button", { name: "S’entraîner depuis ce blocage" }).click();
  await expect(journal.getByRole("button", { name: `${address}, vide` })).toBeVisible();
  await journal.getByRole("button", { name: "Demander un indice" }).click();
  await expect(journal.getByText("Niveau 1 sur 6")).toBeVisible();
  for (let level = 2; level <= 6; level++) {
    await journal.getByRole("button", { name: "Indice suivant" }).click();
    await expect(journal.getByText(`Niveau ${level} sur 6`)).toBeVisible();
  }
  await journal.getByRole("button", { name: "Appliquer l’indice" }).click();
  await journal.getByRole("button", { name: "Essayer une autre grille" }).click();
  await expect(journal.getByRole("heading", { name: "Même technique, autre grille" })).toBeVisible();
  await expect(journal.getByText("Niveau 6 sur 6")).toHaveCount(0);
  const { puzzle } = current;
  const first = findDeductions(puzzle, puzzle.initialGrid).find(({ technique }) => technique === "naked_single");
  expect(first).toBeDefined();
  const practice = findPracticePosition("naked_single", puzzle.initialGrid);
  const { row, column, digit } = practice!.deduction.placements[0];
  await journal.getByRole("button", { name: new RegExp(`^L${row + 1}C${column + 1}, vide`) }).click();
  await journal.getByRole("combobox", { name: "Chiffre", exact: true }).selectOption(digit === 1 ? "2" : "1");
  await journal.getByRole("button", { name: "Vérifier le coup" }).click();
  await expect(journal.getByText("Cherche un coup qui utilise la technique travaillée.")).toBeVisible();
  await journal.getByRole("combobox", { name: "Chiffre", exact: true }).selectOption(String(digit));
  await journal.getByRole("button", { name: "Vérifier le coup" }).click();
  await expect(journal.getByText("Coup validé.")).toBeVisible();
  await journal.getByRole("button", { name: "Fermer" }).click();
  expect(await readActiveGame(page)).toEqual(current);
});
