import { getStats } from "../app/lib/catalog.server.ts";
import { getDatabase } from "../app/lib/database.server.ts";

const database = getDatabase();
try {
  console.log("SQLite is ready:", getStats(database));
} finally {
  database.close();
}
