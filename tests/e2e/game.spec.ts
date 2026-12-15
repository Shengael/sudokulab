import { expect, test } from "@playwright/test";
import { solveExact } from "../../src/sudoku/solver.ts";
import { addComment, exportGame, readActiveGame, startGame } from "../browser-game.ts";

test("termine une partie et propose directement de jouer une autre grille", async ({ page }) => {
  await startGame(page, 4, "fin-de-partie");
  const { puzzle } = await readActiveGame(page);
  const solved = solveExact(puzzle, puzzle.initialGrid);
  if (solved.kind !== "searched" || !solved.solution) throw new Error("Missing puzzle solution");
  const board = page.getByLabel("Grille de sudoku");
  const blanks = puzzle.initialGrid.flatMap((line, row) => line.flatMap((given, column) => given ? [] : [{ row, column }]));
  for (const [index, { row, column }] of blanks.entries()) {
    const digit = solved.solution[row][column];
    const label = `L${row + 1}C${column + 1}`;
    const tile = board.getByRole("button", { name: new RegExp(`^${label},`) });
    await tile.click();
    await page.keyboard.press(String(digit));
    if (index < blanks.length - 1) await expect(tile).toHaveAccessibleName(`${label}, ${digit}`);
  }
  await expect(page.getByRole("heading", { name: "Grille terminée" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Grille terminée" })).toBeVisible();
  await page.getByRole("button", { name: "Nouvelle partie", exact: true }).click();
  await page.getByRole("button", { name: "Jouer en 4 × 4", exact: true }).click();
  await expect(board).toBeVisible();
});

test("arrête le temps actif quand la page passe en arrière-plan", async ({ page }) => {
  const started = Date.UTC(2026, 0, 1, 12);
  await page.clock.setFixedTime(started);
  await startGame(page, 6, "temps-actif");
  await page.clock.setFixedTime(started + 4200);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByText("Partie en pause")).toBeVisible();
  await page.clock.setFixedTime(started + 30_000);
  await addComment(page, "Je reprendrai ce bloc.");
  const { events } = await exportGame(page);
  expect(events.at(-2)).toMatchObject({ type: "ACTION", source: "system", elapsedMs: 4200, data: { action: { type: "PAUSE" } } });
  expect(events.at(-1)).toMatchObject({ type: "ACTION", source: "player", elapsedMs: 4200, data: { action: { type: "COMMENT" } } });
});
