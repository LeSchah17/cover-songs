import {
  getDatabase,
  importCatalog,
  readJson,
} from "../app/lib/database.server.ts";

const [catalogPath, contentPath, ...extra] = process.argv.slice(2);
if (extra.length)
  throw new Error("Usage: pnpm db:import [catalog.json] [content.json]");
const songs = readJson(catalogPath ?? "data/catalog.json");
const content = contentPath
  ? readJson(contentPath)
  : catalogPath
    ? []
    : readJson("data/content.json");
const database = getDatabase();
try {
  console.log("Imported catalog:", importCatalog(database, songs, content));
} finally {
  database.close();
}
