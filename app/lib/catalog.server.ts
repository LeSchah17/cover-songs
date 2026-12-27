import type { DatabaseSync, SQLInputValue, SQLOutputValue } from "node:sqlite";
import { randomInt } from "node:crypto";
import { getDatabase } from "./database.server.ts";
import type { ContentEntry, Song, SongPair } from "./models.ts";

type Row = Record<string, SQLOutputValue>;

function songFromRow(row: Row): Song {
  return {
    id: String(row.id),
    name: String(row.name),
    artist: String(row.artist),
    title: String(row.title),
    isOriginal: row.is_original === 1,
    originalId: row.original_id === null ? null : String(row.original_id),
    genres: JSON.parse(String(row.genres)) as string[],
    album: String(row.album),
    spotifyId: String(row.spotify_id),
    imageUrl: String(row.image_url),
    alternateImageUrl:
      row.alternate_image_url === null ? null : String(row.alternate_image_url),
    backgroundColor: String(row.background_color),
    accentColor: String(row.accent_color),
    wikipediaUrl: row.wikipedia_url === null ? null : String(row.wikipedia_url),
    youtubeUrl: row.youtube_url === null ? null : String(row.youtube_url),
    info: String(row.info),
    category: String(row.category),
  };
}

export function getStats(db = getDatabase()) {
  const row = db
    .prepare(
      "SELECT COUNT(*) AS songs, COALESCE(SUM(is_original), 0) AS originals FROM songs",
    )
    .get()!;
  const songs = Number(row.songs);
  const originals = Number(row.originals);
  return { songs, originals, covers: songs - originals };
}

/** The main genres. Subgenres are shown with a song but not offered as filters. */
export function getGenres(db = getDatabase()): string[] {
  return db
    .prepare(
      "SELECT DISTINCT json_extract(genres, '$[0]') AS genre FROM songs WHERE json_array_length(genres) > 0 ORDER BY genre COLLATE NOCASE",
    )
    .all()
    .map((row) => String(row.genre));
}

export interface SongFilters {
  kind?: "originals" | "covers";
  query?: string;
  genre?: string;
  page?: number;
  pageSize?: number;
}

export function listSongs(filters: SongFilters = {}, db = getDatabase()) {
  const where: string[] = [];
  const values: SQLInputValue[] = [];
  if (filters.kind) {
    where.push("is_original = ?");
    values.push(filters.kind === "originals" ? 1 : 0);
  }
  if (filters.query?.trim()) {
    where.push(
      "(artist LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR album LIKE ? ESCAPE '\\')",
    );
    const query = `%${filters.query
      .trim()
      .slice(0, 200)
      .replace(/[\\%_]/g, "\\$&")}%`;
    values.push(query, query, query);
  }
  if (filters.genre) {
    where.push("json_extract(genres, '$[0]') = ?");
    values.push(filters.genre);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = Number(
    db.prepare(`SELECT COUNT(*) AS count FROM songs ${clause}`).get(...values)!
      .count,
  );
  const pageSize = Math.max(
    1,
    Math.min(
      100,
      Number.isFinite(filters.pageSize) ? Math.floor(filters.pageSize!) : 24,
    ),
  );
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(
    pageCount,
    Math.max(1, Number.isFinite(filters.page) ? Math.floor(filters.page!) : 1),
  );
  const songs = db
    .prepare(
      `SELECT * FROM songs ${clause}
    ORDER BY artist COLLATE NOCASE, title COLLATE NOCASE, id LIMIT ? OFFSET ?`,
    )
    .all(...values, pageSize, (page - 1) * pageSize)
    .map(songFromRow);
  return { songs, total, page, pageSize, pageCount };
}

export function getSong(id: string, db = getDatabase()): Song | null {
  const row = db.prepare("SELECT * FROM songs WHERE id = ?").get(id);
  return row ? songFromRow(row) : null;
}

export function getSongByName(name: string, db = getDatabase()): Song | null {
  const row = db.prepare("SELECT * FROM songs WHERE name = ?").get(name);
  return row ? songFromRow(row) : null;
}

export function getPair(
  options: {
    songId?: string;
    excludeOriginalId?: string;
    coverId?: string;
  } = {},
  db = getDatabase(),
): SongPair | null {
  const selected = options.songId ? getSong(options.songId, db) : null;
  if (options.songId && !selected) return null;
  let original = selected?.isOriginal
    ? selected
    : selected?.originalId
      ? getSong(selected.originalId, db)
      : null;
  if (!original) {
    const originals = db
      .prepare(
        `SELECT * FROM songs WHERE is_original = 1
      AND EXISTS (SELECT 1 FROM songs cover WHERE cover.original_id = songs.id)
      ORDER BY id`,
      )
      .all()
      .map(songFromRow);
    const candidates =
      originals.length > 1
        ? originals.filter((song) => song.id !== options.excludeOriginalId)
        : originals;
    if (!candidates.length) return null;
    original = candidates[randomInt(candidates.length)]!;
  }
  const covers = db
    .prepare(
      "SELECT * FROM songs WHERE original_id = ? ORDER BY artist COLLATE NOCASE, id",
    )
    .all(original.id)
    .map(songFromRow);
  if (!covers.length) return null;
  const preferred =
    options.coverId ??
    (selected && !selected.isOriginal ? selected.id : undefined);
  const cover =
    covers.find((song) => song.id === preferred) ??
    covers[randomInt(covers.length)]!;
  return { original, cover, covers };
}

/** Small random artworks that pass by while the shuffle reels roll. */
export function getReelArtworks(count = 19, db = getDatabase()): string[] {
  return db
    .prepare(
      "SELECT DISTINCT image_url FROM songs WHERE image_url <> '' ORDER BY RANDOM() LIMIT ?",
    )
    .all(count)
    .map((row) =>
      // Spotify's 300 px version instead of the 640 px one.
      String(row.image_url).replace("ab67616d0000b273", "ab67616d00001e02"),
    );
}

export function getContent(
  section: string,
  db = getDatabase(),
): ContentEntry[] {
  return db
    .prepare("SELECT * FROM content WHERE section = ? ORDER BY position, id")
    .all(section)
    .map((row) => ({
      id: String(row.id),
      section: String(row.section),
      key: String(row.key),
      text: String(row.text),
      position: Number(row.position),
    }));
}

export function getContentByKey(
  key: string,
  section = "game",
  db: DatabaseSync = getDatabase(),
): string | undefined {
  const row = db
    .prepare("SELECT text FROM content WHERE key = ? AND section = ?")
    .get(key, section);
  return row ? String(row.text) : undefined;
}
