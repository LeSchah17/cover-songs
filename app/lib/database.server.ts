import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { ContentEntry, Song } from "./models.ts";

const SCHEMA_VERSION = 1;
let database: DatabaseSync | undefined;

export const songColumns = [
  "id",
  "name",
  "artist",
  "title",
  "is_original",
  "original_id",
  "genres",
  "album",
  "spotify_id",
  "image_url",
  "alternate_image_url",
  "background_color",
  "accent_color",
  "wikipedia_url",
  "youtube_url",
  "info",
  "category",
] as const;

export function createDatabase(path: string, options: { seed?: boolean } = {}) {
  if (path !== ":memory:")
    mkdirSync(dirname(resolve(path)), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;",
    );
    db.exec("BEGIN IMMEDIATE");
    const version = Number(
      db.prepare("PRAGMA user_version").get()?.user_version,
    );
    if (version > SCHEMA_VERSION)
      throw new Error("The database was created by a newer app version.");
    if (version === 0) {
      db.exec(`
        CREATE TABLE songs (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          artist TEXT NOT NULL,
          title TEXT NOT NULL,
          is_original INTEGER NOT NULL CHECK (is_original IN (0, 1)),
          original_id TEXT REFERENCES songs(id) DEFERRABLE INITIALLY DEFERRED,
          genres TEXT NOT NULL CHECK (json_valid(genres)),
          album TEXT NOT NULL,
          spotify_id TEXT NOT NULL,
          image_url TEXT NOT NULL,
          alternate_image_url TEXT,
          background_color TEXT NOT NULL,
          accent_color TEXT NOT NULL,
          wikipedia_url TEXT,
          youtube_url TEXT,
          info TEXT NOT NULL,
          category TEXT NOT NULL,
          CHECK ((is_original = 1 AND original_id IS NULL) OR
                 (is_original = 0 AND original_id IS NOT NULL AND original_id <> id))
        ) STRICT;
        CREATE INDEX songs_original_idx ON songs(original_id);
        CREATE INDEX songs_kind_artist_idx ON songs(is_original, artist, title);
        CREATE TABLE content (
          id TEXT PRIMARY KEY,
          section TEXT NOT NULL,
          key TEXT NOT NULL,
          text TEXT NOT NULL,
          position INTEGER NOT NULL,
          UNIQUE (section, key)
        ) STRICT;
        CREATE TABLE games (
          id TEXT PRIMARY KEY,
          current_round INTEGER NOT NULL DEFAULT 1 CHECK (current_round BETWEEN 1 AND 8),
          created_at INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX games_created_idx ON games(created_at);
        CREATE TABLE game_rounds (
          game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
          round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 7),
          song_id TEXT NOT NULL REFERENCES songs(id),
          paired_song_id TEXT NOT NULL REFERENCES songs(id),
          is_original INTEGER NOT NULL CHECK (is_original IN (0, 1)),
          guess TEXT CHECK (guess IN ('original', 'cover')),
          PRIMARY KEY (game_id, round_number)
        ) STRICT;
        CREATE INDEX game_rounds_song_idx ON game_rounds(song_id);
        CREATE INDEX game_rounds_paired_song_idx ON game_rounds(paired_song_id);
        PRAGMA user_version = 1;
      `);
      if (options.seed !== false) {
        importCatalog(
          db,
          readJson("data/catalog.json"),
          readJson("data/content.json"),
        );
      }
    }
    db.exec("COMMIT");
    return db;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
    throw error;
  }
}

export function getDatabase() {
  database ??= createDatabase(
    resolve(process.env.DATABASE_PATH || "data/cover-songs.sqlite"),
  );
  return database;
}

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(resolve(path), "utf8"));
}

function requireString(
  value: unknown,
  field: string,
  allowEmpty = false,
): asserts value is string {
  if (
    typeof value !== "string" ||
    (!allowEmpty && !value.trim()) ||
    value.length > 100_000
  ) {
    throw new Error(
      `Invalid ${field}: expected ${allowEmpty ? "a" : "a nonempty"} string.`,
    );
  }
}

function requireHttps(value: unknown, field: string, nullable = false) {
  if (value === null && nullable) return;
  requireString(value, field);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid ${field}: expected an HTTPS URL.`);
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(
      `Invalid ${field}: expected an HTTPS URL without credentials.`,
    );
  }
}

function validateSongs(value: unknown): asserts value is Song[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100_000) {
    throw new Error("Catalog must be an array of 1–100,000 songs.");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object")
      throw new Error("Each song must be an object.");
    for (const key of ["id", "name", "artist", "title"] as const)
      requireString(item[key], key);
    for (const key of ["album", "info", "category"] as const)
      requireString(item[key], key, true);
    if (ids.has(item.id) || names.has(item.name))
      throw new Error(`Duplicate song: ${item.name}.`);
    ids.add(item.id);
    names.add(item.name);
    if (typeof item.isOriginal !== "boolean")
      throw new Error(`Invalid kind for ${item.name}.`);
    if (
      item.isOriginal
        ? item.originalId !== null
        : typeof item.originalId !== "string"
    ) {
      throw new Error(`Invalid original reference for ${item.name}.`);
    }
    if (
      !Array.isArray(item.genres) ||
      item.genres.some(
        (genre: unknown) => typeof genre !== "string" || !genre.trim(),
      )
    ) {
      throw new Error(`Invalid genres for ${item.name}.`);
    }
    if (
      typeof item.spotifyId !== "string" ||
      !/^[a-zA-Z0-9]{22}$/.test(item.spotifyId)
    ) {
      throw new Error(`Invalid Spotify track ID for ${item.name}.`);
    }
    for (const key of ["backgroundColor", "accentColor"]) {
      if (typeof item[key] !== "string" || !/^#[\da-f]{6}$/i.test(item[key])) {
        throw new Error(`Invalid ${key} for ${item.name}.`);
      }
    }
    requireHttps(item.imageUrl, "imageUrl");
    for (const key of ["alternateImageUrl", "wikipediaUrl", "youtubeUrl"])
      requireHttps(item[key], key, true);
  }
  const originals = new Set(
    value.filter((song) => song.isOriginal).map((song) => song.id),
  );
  for (const song of value) {
    if (!song.isOriginal && !originals.has(song.originalId)) {
      throw new Error(
        `Missing original for ${song.name}. Include its original in the import.`,
      );
    }
  }
}

function validateContent(value: unknown): asserts value is ContentEntry[] {
  if (!Array.isArray(value) || value.length > 100_000)
    throw new Error("Content must be an array.");
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object")
      throw new Error("Each content entry must be an object.");
    for (const key of ["id", "section", "key"] as const)
      requireString(item[key], key);
    requireString(item.text, "text", true);
    if (!Number.isSafeInteger(item.position))
      throw new Error("Content position must be an integer.");
    const key = JSON.stringify([item.section, item.key]);
    if (ids.has(item.id) || keys.has(key))
      throw new Error(`Duplicate content entry: ${item.section}/${item.key}.`);
    ids.add(item.id);
    keys.add(key);
  }
}

function songValues(song: Song) {
  return [
    song.id,
    song.name,
    song.artist,
    song.title,
    Number(song.isOriginal),
    song.originalId,
    JSON.stringify(song.genres),
    song.album,
    song.spotifyId,
    song.imageUrl,
    song.alternateImageUrl,
    song.backgroundColor,
    song.accentColor,
    song.wikipediaUrl,
    song.youtubeUrl,
    song.info,
    song.category,
  ];
}

export function importCatalog(
  db: DatabaseSync,
  songs: unknown,
  content: unknown,
) {
  validateSongs(songs);
  validateContent(content);
  const upsertSong = db.prepare(`INSERT INTO songs (${songColumns.join(",")})
    VALUES (${songColumns.map(() => "?").join(",")}) ON CONFLICT(id) DO UPDATE SET
    ${songColumns
      .slice(1)
      .map((column) => `${column}=excluded.${column}`)
      .join(",")}`);
  const findSong = db.prepare(
    `SELECT ${songColumns.join(",")} FROM songs WHERE id = ?`,
  );
  const expireGames = db.prepare(
    "DELETE FROM games WHERE id IN (SELECT game_id FROM game_rounds WHERE song_id = ? OR paired_song_id = ?)",
  );
  const upsertContent =
    db.prepare(`INSERT INTO content (id, section, key, text, position)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET
    section=excluded.section, key=excluded.key, text=excluded.text, position=excluded.position`);
  let expiredGames = 0;
  const ownsTransaction = !db.isTransaction;
  db.exec(ownsTransaction ? "BEGIN IMMEDIATE" : "SAVEPOINT catalog_import");
  try {
    for (const song of [...songs].sort(
      (a, b) => Number(b.isOriginal) - Number(a.isOriginal),
    )) {
      const previous = findSong.get(song.id);
      const values = songValues(song);
      if (
        previous &&
        JSON.stringify(Object.values(previous)) !== JSON.stringify(values)
      ) {
        expiredGames += Number(expireGames.run(song.id, song.id).changes);
      }
      upsertSong.run(...values);
    }
    for (const entry of content)
      upsertContent.run(
        entry.id,
        entry.section,
        entry.key,
        entry.text,
        entry.position,
      );
    const invalidReference = db
      .prepare(
        `SELECT id FROM songs cover WHERE cover.is_original = 0
      AND NOT EXISTS (SELECT 1 FROM songs original WHERE original.id = cover.original_id AND original.is_original = 1)
      LIMIT 1`,
      )
      .get();
    if (invalidReference)
      throw new Error(
        "Every cover must reference an original song, including unchanged catalog entries.",
      );
    db.exec(ownsTransaction ? "COMMIT" : "RELEASE catalog_import");
  } catch (error) {
    db.exec(
      ownsTransaction
        ? "ROLLBACK"
        : "ROLLBACK TO catalog_import; RELEASE catalog_import",
    );
    throw error;
  }
  return { songs: songs.length, content: content.length, expiredGames };
}
