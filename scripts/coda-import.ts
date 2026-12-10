import { getDatabase, importCatalog } from "../app/lib/database.server.ts";
import {
  normalizeCodaContent,
  normalizeCodaSongs,
} from "./lib/normalize-coda.ts";
import { readCodaRows } from "./lib/coda.ts";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in .env before importing.`);
  return value;
}

try {
  const token = required("CODA_API_TOKEN");
  const docId = required("CODA_SONG_DOC_ID");
  const songTable = required("CODA_SONG_SONG_TABLE_ID");
  const textTable = required("CODA_SONG_TEXT_TABLE_ID");
  const [songRows, textRows] = await Promise.all([
    readCodaRows({ token, docId, tableId: songTable }),
    readCodaRows({ token, docId, tableId: textTable }),
  ]);
  // Both complete exports must validate before a transaction can write anything.
  const songs = normalizeCodaSongs(songRows);
  const content = normalizeCodaContent(textRows);
  const db = getDatabase();
  try {
    const result = importCatalog(db, songs, content);
    console.log(
      `Imported ${result.songs} tracks and ${result.content} content entries. Expired ${result.expiredGames} affected games.`,
    );
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "The import failed.");
  process.exitCode = 1;
}
