import { closeSync, openSync, rmSync } from "node:fs";
import { backup, DatabaseSync } from "node:sqlite";

const [source, destination] = process.argv.slice(2);
if (!source || !destination) {
  throw new Error("Usage: node src/server/sqlite/backup.ts <live.sqlite> <backup.sqlite>");
}
const database = new DatabaseSync(source, { readOnly: true });
try {
  closeSync(openSync(destination, "wx", 0o600));
  try {
    await backup(database, destination);
    const copy = new DatabaseSync(destination, { readOnly: true });
    try {
      const result = copy.prepare("PRAGMA quick_check").get();
      if (result?.quick_check !== "ok") throw new Error("SQLite backup integrity check failed");
    } finally {
      copy.close();
    }
  } catch (error) {
    rmSync(destination, { force: true });
    throw error;
  }
} finally {
  database.close();
}
console.log("Sauvegarde SQLite vérifiée.");
