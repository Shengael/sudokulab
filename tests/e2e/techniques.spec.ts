import { expect, test } from "@playwright/test";
import { techniqueLessons, lessonDeduction, lessonPuzzle, mixedPositions } from "../../src/learning/techniques.ts";
import { readActiveGame } from "../browser-game.ts";

test("suit hors ligne tous les cours, joue leurs coups et lance les grilles d’entraînement", async ({ page, context }) => {
  await page.goto("./?learning=1");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  for (const lesson of techniqueLessons) {
    await page.goto("./?learning=1");
    await page.getByRole("button", { name: lesson.title, exact: true }).click();
    await expect(page.getByRole("heading", { name: "Exemple guidé" })).toBeVisible();
    for (const situation of lesson.situations) {
      await page.getByRole("button", { name: "Explication suivante" }).click();
      if (situation.technique === "x_wing") {
        await page.getByRole("button", { name: "Diagonale descendante" }).click();
        await expect(page.getByRole("button", { name: "Diagonale descendante" })).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Diagonale montante" }).click();
        await expect(page.getByRole("button", { name: "Diagonale montante" })).toHaveAttribute("aria-pressed", "true");
      }
      await page.getByRole("button", { name: "Explication suivante" }).click();
      await expect(page.getByText(situation.explanation[2], { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Voir la grille après le coup" }).click();
      await expect(page.getByRole("button", { name: "Revoir les candidats barrés" })).toBeVisible();
      await page.getByRole("button", { name: "Continuer", exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: "Un coup à jouer" })).toBeVisible();
    for (const situation of lesson.situations) {
      const expected = lessonDeduction(lessonPuzzle(lesson.size, "test-lesson", situation.exercise), situation.technique);
      const grid = page.getByLabel("Grille de sudoku", { exact: true });
      const verify = page.getByRole("button", { name: "Vérifier le coup" });
      if (situation.technique === "hidden_pair") {
        await expect(page.getByRole("button", { name: "Vérifier les deux cases" })).toBeDisabled();
        const [first, second] = expected.cells.map(({ row, column }) =>
          grid.getByRole("button", { name: new RegExp(`^L${row + 1}C${column + 1},`) }));
        await first.focus();
        await first.press("Enter");
        await first.press("ArrowDown");
        await expect(second).toBeFocused();
        await expect(second).toHaveAttribute("aria-pressed", "false");
        await second.press("Enter");
        await expect(second).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Vérifier les deux cases" }).click();
        await expect(page.getByText(/La paire est repérée/)).toBeVisible();
      }
      await expect(verify).toBeDisabled();
      if (situation.technique === "naked_pair") {
        await grid.getByRole("button", { name: /^L2C3,/ }).click();
        const incorrect = page.getByRole("button", { name: "Retirer 1", exact: true });
        await incorrect.click();
        await verify.click();
        await expect(page.getByRole("status")).toContainText("Vérifie les candidats choisis");
        await incorrect.click();
      }
      for (const { row, column, digit } of expected.eliminations) {
        await grid.getByRole("button", { name: new RegExp(`^L${row + 1}C${column + 1},`) }).click();
        await page.getByRole("button", { name: `Retirer ${digit}`, exact: true }).click();
      }
      await verify.click();
      await expect(page.getByRole("status")).toContainText("Bonne réponse");
      await page.getByRole("button", { name: "Continuer", exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: "Grille d’entraînement" })).toBeVisible();
    await page.getByRole("button", { name: "Jouer la grille d’entraînement" }).click();
    await expect(page.getByRole("heading", { name: `Grille ${lesson.size} × ${lesson.size}`, exact: true })).toBeVisible();
    const game = await readActiveGame(page);
    const puzzle = lessonPuzzle(lesson.size, `cours-${lesson.id}-pratique`, lesson.practice);
    expect(game.puzzle).toEqual(puzzle);
    expect(game.startNotes).toBe(true);
  }
  await page.goto("./?history=1");
  const exercises = techniqueLessons.reduce((total, lesson) => total + lesson.situations.length, 0);
  await expect(page.getByText(`${exercises} exercice(s) réussi(s) sur ${exercises + 1}`, { exact: true })).toBeVisible();
});

test("fait découvrir la technique par indices progressifs et enregistre le coup hors ligne", async ({ page, context }) => {
  await page.goto("./?learning=1");
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Exercices", exact: true }).click();
  await page.getByRole("button", { name: "Commencer l’entraînement mixte" }).click();
  const surface = page.getByRole("article");
  const hint = page.getByRole("button", { name: "Afficher un indice" });
  await expect(surface).not.toContainText(/paire cachée|paire nue|candidats verrouillés|X-Wing/i);
  await hint.click();
  await expect(surface.getByRole("status")).toContainText("Regarde");
  await expect(surface).not.toContainText(/paire cachée|paire nue|candidats verrouillés|X-Wing/i);
  await hint.click();
  await expect(surface.getByRole("status")).toContainText("Paire cachée");
  await hint.click();
  await expect(surface.getByRole("status")).toContainText("Tu peux retirer");
  await expect(hint).toBeDisabled();
  await surface.getByRole("button", { name: /^L3C1,/ }).click();
  await surface.getByRole("button", { name: "Retirer 1", exact: true }).click();
  await surface.getByRole("button", { name: "Vérifier le coup" }).click();
  await expect(surface.getByRole("status")).toContainText("Bonne réponse");
  await surface.getByRole("button", { name: "Situation suivante" }).click();
  await expect(surface.getByRole("heading", { name: "Situation 2 sur 5" })).toBeVisible();
  await expect(surface.getByRole("button", { name: "Afficher un indice" })).toBeEnabled();
  await expect(surface).not.toContainText(/paire cachée|paire nue|candidats verrouillés|X-Wing/i);
  for (const [index, item] of mixedPositions.slice(1).entries()) {
    const puzzle = lessonPuzzle(item.size, "test-mixte", item.digits);
    const { row, column, digit } = lessonDeduction(puzzle, item.technique).eliminations[0];
    await surface.getByRole("button", { name: new RegExp(`^L${row + 1}C${column + 1},`) }).click();
    await surface.getByRole("button", { name: `Retirer ${digit}`, exact: true }).click();
    await surface.getByRole("button", { name: "Vérifier le coup" }).click();
    await expect(surface.getByRole("status")).toContainText("Bonne réponse");
    const last = index === mixedPositions.length - 2;
    await surface.getByRole("button", { name: last ? "Terminer la série" : "Situation suivante" }).click();
  }
  await expect(surface.getByRole("heading", { name: "Série terminée" })).toBeVisible();
  await surface.getByRole("button", { name: "X-Wing", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Exemple guidé" })).toBeVisible();
  await page.goto("./?history=1");
  await expect(page.getByText("5 exercice(s) réussi(s) sur 5", { exact: true })).toBeVisible();
});
