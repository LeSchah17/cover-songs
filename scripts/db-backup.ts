import { mkdir, open, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { backup, type DatabaseSync } from "node:sqlite";
import { getDatabase } from "../app/lib/database.server.ts";

const [destination, ...extra] = process.argv.slice(2);
if (!destination || extra.length)
  throw new Error("Usage: pnpm db:backup path/to/new-backup.sqlite");
const path = resolve(destination);
await mkdir(dirname(path), { recursive: true });
const reservedFile = await open(path, "wx");
await reservedFile.close();
let database: DatabaseSync | undefined;
try {
  database = getDatabase();
  await backup(database, path);
  console.log(`Database backup saved to ${path}`);
} catch (error) {
  await rm(path, { force: true });
  throw error;
} finally {
  database?.close();
}
