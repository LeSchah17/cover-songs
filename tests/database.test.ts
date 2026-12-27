import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  createDatabase,
  importCatalog,
  readJson,
} from "../app/lib/database.server.ts";
import {
  getContent,
  getContentByKey,
  getPair,
  getReelArtworks,
  getSong,
  getStats,
  listFamilies,
  seenKey,
} from "../app/lib/catalog.server.ts";
import { createGame, getGame } from "../app/lib/game.server.ts";
import type { ContentEntry, Song } from "../app/lib/models.ts";

const catalog = readJson("data/catalog.json") as Song[];
const content = readJson("data/content.json") as ContentEntry[];

test("the original collection imports with complete, valid relationships", () => {
  const db = createDatabase(":memory:");
  try {
    assert.deepEqual(getStats(db), { songs: 731, originals: 305, covers: 426 });
    assert.equal(
      db.prepare("SELECT count(*) AS count FROM content").get()!.count,
      63,
    );
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    for (const song of catalog) {
      const pair = getPair({ songId: song.id }, db)!;
      assert.ok(pair.original.isOriginal);
      assert.equal(pair.cover.originalId, pair.original.id);
      if (!song.isOriginal) assert.equal(pair.cover.id, song.id);
    }
    assert.equal(catalog.filter((song) => song.alternateImageUrl).length, 5);
    assert.ok(
      catalog.every(
        (song) =>
          /^#[0-9A-F]{6}$/.test(song.backgroundColor) &&
          /^#[0-9A-F]{6}$/.test(song.accentColor),
      ),
    );
  } finally {
    db.close();
  }
});

test("reopening the database preserves local changes instead of reseeding", () => {
  const directory = mkdtempSync(join(tmpdir(), "cover-songs-"));
  const path = join(directory, "local.sqlite");
  try {
    let db = createDatabase(path);
    db.prepare("UPDATE songs SET info = ? WHERE id = ?").run(
      "Locally edited",
      catalog[0]!.id,
    );
    db.close();
    db = createDatabase(path);
    assert.equal(getSong(catalog[0]!.id, db)!.info, "Locally edited");
    assert.deepEqual(getStats(db), { songs: 731, originals: 305, covers: 426 });
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the song list runs from A to Z and its filters keep whole families", () => {
  const db = createDatabase(":memory:");
  try {
    const all = listFamilies({}, db);
    assert.equal(all.length, 305);
    assert.equal(
      all.reduce((count, { covers }) => count + covers.length, 0),
      426,
    );
    for (const { original, covers } of all) {
      assert.ok(original.isOriginal && covers.length > 0, original.name);
      assert.ok(covers.every((cover) => cover.originalId === original.id));
    }
    const titles = all.map(({ original }) => original.title);
    assert.equal(titles[0], "99 Luftballons");
    assert.deepEqual(
      titles,
      [...titles].sort((a, b) =>
        a.localeCompare(b, "en", {
          sensitivity: "base",
          ignorePunctuation: true,
          numeric: true,
        }),
      ),
    );
    assert.equal(listFamilies({ query: "Da Funk" }, db).length, 1);
    // Found through a cover, shown with the original and every cover.
    const [found] = listFamilies({ query: "Local H" }, db);
    assert.equal(found!.original.artist, "Daft Punk");
    assert.equal(listFamilies({ query: "%' OR 1=1 --" }, db).length, 0);
    assert.equal(listFamilies({ query: "%" }, db).length, 0);
    // Subgenres are found by text as well.
    const bossa = listFamilies({ query: "bossa" }, db);
    assert.ok(
      bossa.some(({ original }) => /Ipanema/.test(original.title)),
    );
    const metal = listFamilies({ query: "metal" }, db);
    assert.ok(metal.length > 0 && metal.length < all.length);
    assert.ok(
      metal.every(({ original, covers }) =>
        [original, ...covers].some((song) =>
          /metal/i.test([song.artist, song.title, song.album, ...song.genres].join()),
        ),
      ),
    );
    const genres = [
      ...new Set(catalog.map((song) => song.genres[0]!)),
    ];
    assert.equal(genres.length, 13);
    // Every song has a main genre and a subgenre, so the search covers them all.
    for (const song of all.flatMap((family) => [
      family.original,
      ...family.covers,
    ])) {
      assert.equal(song.genres.length, 2, song.name);
      assert.ok(genres.includes(song.genres[0]!), song.name);
      assert.ok(!genres.includes(song.genres[1]!), song.name);
    }
  } finally {
    db.close();
  }
});

test("shuffle shows every original once, then those seen longest ago", () => {
  const db = createDatabase(":memory:");
  try {
    const { originals } = getStats(db);
    const seen: string[] = [];
    for (let count = 0; count < originals; count++)
      seen.push(seenKey(getPair({ seen }, db)!.original.id));
    assert.equal(new Set(seen).size, originals);
    const recent = new Set(seen.slice(Math.ceil(originals / 2)));
    for (let count = 0; count < 20; count++)
      assert.ok(!recent.has(seenKey(getPair({ seen }, db)!.original.id)));
  } finally {
    db.close();
  }
});

test("cover links resolve their own pair", () => {
  const db = createDatabase(":memory:");
  try {
    const selectedCover = catalog.find((song) => !song.isOriginal)!;
    assert.equal(
      getPair({ songId: selectedCover.id }, db)!.cover.id,
      selectedCover.id,
    );
    assert.equal(getPair({ songId: "does-not-exist" }, db), null);
  } finally {
    db.close();
  }
});

test("shuffle reels get distinct small artworks", () => {
  const db = createDatabase(":memory:");
  try {
    const artworks = getReelArtworks(19, db);
    assert.equal(new Set(artworks).size, 19);
    assert.ok(artworks.every((url) => !url.includes("ab67616d0000b273")));
  } finally {
    db.close();
  }
});

test("content is ordered plain text and keys remain scoped to their page", () => {
  const db = createDatabase(":memory:");
  try {
    const about = getContent("about", db);
    assert.equal(about.length, 2);
    assert.ok(about.every((entry) => !/<(?:b|br|span)\b/i.test(entry.text)));
    assert.notEqual(
      getContentByKey("copy", "about", db),
      getContentByKey("copy", "startpage", db),
    );
    assert.equal(getContentByKey("missing", "game", db), undefined);
  } finally {
    db.close();
  }
});

test("invalid catalogs cannot partially update persistent data", () => {
  const db = createDatabase(":memory:");
  try {
    for (const url of [
      "javascript:alert(1)",
      "data:image/svg+xml,<svg/>",
      "http://example.com/image.jpg",
      "https://user:password@example.com/image.jpg",
    ]) {
      const invalid = structuredClone(catalog);
      invalid[0]!.imageUrl = url;
      assert.throws(() => importCatalog(db, invalid, content), /HTTPS/);
    }
    const orphan = structuredClone(catalog);
    orphan.find((song) => !song.isOriginal)!.originalId = "missing";
    assert.throws(() => importCatalog(db, orphan, content), /Missing original/);
    assert.deepEqual(getStats(db), { songs: 731, originals: 305, covers: 426 });
    assert.equal(getSong(catalog[0]!.id, db)!.imageUrl, catalog[0]!.imageUrl);
  } finally {
    db.close();
  }
});

test("imports report processed records; only a broken pair ends a running game", () => {
  const db = createDatabase(":memory:");
  try {
    const ticket = createGame(db);
    const game = getGame(ticket, db)!;
    if (game.phase !== "question") throw new Error("Expected question");
    assert.deepEqual(importCatalog(db, catalog, content), {
      songs: 731,
      content: 63,
    });
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === game.song.id)!.info = "Updated metadata";
    importCatalog(db, changed, content);
    assert.ok(getGame(ticket, db), "metadata edits keep the answer stable");
    const [songId, partnerId] = ticket.rounds[0]!;
    const coverId = getSong(songId, db)!.isOriginal ? partnerId : songId;
    const otherOriginal = catalog.find(
      (song) =>
        song.isOriginal &&
        song.id !== songId &&
        song.id !== partnerId,
    )!;
    changed.find((song) => song.id === coverId)!.originalId = otherOriginal.id;
    importCatalog(db, changed, content);
    assert.equal(getGame(ticket, db), null);
  } finally {
    db.close();
  }
});

test("a SQL conflict rolls back song updates", () => {
  const db = createDatabase(":memory:");
  try {
    const song = catalog[0]!;
    const changed = structuredClone(catalog);
    changed[0]!.info = "Must roll back";
    const conflictingContent = [
      { ...content[0]!, id: "new-id-with-existing-section-and-key" },
    ];
    assert.throws(
      () => importCatalog(db, changed, conflictingContent),
      /UNIQUE/,
    );
    assert.equal(getSong(song.id, db)!.info, song.info);
  } finally {
    db.close();
  }
});

test("partial upserts cannot turn the parent of existing covers into another cover", () => {
  const db = createDatabase(":memory:");
  try {
    const originals = catalog.filter((song) => song.isOriginal);
    const changed = {
      ...originals[0]!,
      isOriginal: false,
      originalId: originals[1]!.id,
    };
    assert.throws(
      () => importCatalog(db, [changed, originals[1]!], []),
      /Every cover must reference an original/,
    );
    assert.equal(getSong(originals[0]!.id, db)!.isOriginal, true);
  } finally {
    db.close();
  }
});

test("failed imports restore their savepoint when the caller already owns a transaction", () => {
  const db = createDatabase(":memory:");
  try {
    const song = catalog[0]!;
    const changed = structuredClone(catalog);
    changed[0]!.info = "Must roll back";
    db.exec("BEGIN IMMEDIATE");
    assert.throws(
      () =>
        importCatalog(db, changed, [
          { ...content[0]!, id: "conflicting-content-id" },
        ]),
      /UNIQUE/,
    );
    assert.equal(db.isTransaction, true);
    db.exec("COMMIT");
    assert.equal(getSong(song.id, db)!.info, song.info);
  } finally {
    db.close();
  }
});

test("a game read stays consistent when another connection imports changes between queries", () => {
  const directory = mkdtempSync(join(tmpdir(), "cover-songs-snapshot-"));
  const path = join(directory, "local.sqlite");
  const reader = createDatabase(path);
  const writer = createDatabase(path);
  try {
    const ticket = createGame(reader);
    const before = getGame(ticket, reader)!;
    if (before.phase !== "question") throw new Error("Expected question");
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === before.song.id)!.title =
      "Updated by another connection";
    const prepare = reader.prepare.bind(reader);
    let imported = false;
    reader.prepare = (sql) => {
      const statement = prepare(sql);
      if (sql === "SELECT * FROM songs WHERE id = ?" && !imported) {
        const get = statement.get;
        statement.get = (...parameters: unknown[]) => {
          const result = Reflect.apply(
            get,
            statement,
            parameters,
          ) as ReturnType<typeof statement.get>;
          imported = true;
          importCatalog(writer, changed, []);
          return result;
        };
      }
      return statement;
    };
    assert.deepEqual(getGame(ticket, reader), before);
    assert.equal(imported, true);
    const after = getGame(ticket, reader)!;
    if (after.phase !== "question") throw new Error("Expected question");
    assert.equal(after.song.title, "Updated by another connection");
  } finally {
    reader.close();
    writer.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a version 1 database drops its game tables and keeps the catalogue", () => {
  const directory = mkdtempSync(join(tmpdir(), "cover-songs-migration-"));
  const path = join(directory, "local.sqlite");
  try {
    createDatabase(path).close();
    const legacy = new DatabaseSync(path);
    legacy.exec(`
      CREATE TABLE games (id TEXT PRIMARY KEY);
      CREATE TABLE game_rounds (game_id TEXT REFERENCES games(id));
      PRAGMA user_version = 1;
    `);
    legacy.close();
    const db = createDatabase(path);
    try {
      assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, 2);
      assert.equal(
        db
          .prepare(
            "SELECT count(*) AS count FROM sqlite_master WHERE name IN ('games', 'game_rounds')",
          )
          .get()!.count,
        0,
      );
      assert.deepEqual(getStats(db), { songs: 731, originals: 305, covers: 426 });
    } finally {
      db.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
