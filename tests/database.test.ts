import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  createDatabase,
  importCatalog,
  readJson,
} from "../app/lib/database.server.ts";
import {
  getContent,
  getContentByKey,
  getGenres,
  getPair,
  getSong,
  getStats,
  listSongs,
} from "../app/lib/catalog.server.ts";
import { createGame, getGame } from "../app/lib/game.server.ts";
import type { ContentEntry, Song } from "../app/lib/models.ts";

const catalog = readJson("data/catalog.json") as Song[];
const content = readJson("data/content.json") as ContentEntry[];

test("the original collection imports with complete, valid relationships", () => {
  const db = createDatabase(":memory:");
  try {
    assert.deepEqual(getStats(db), { songs: 200, originals: 84, covers: 116 });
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
    assert.deepEqual(getStats(db), { songs: 200, originals: 84, covers: 116 });
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("browse filters are parameterized, wildcard-safe, bounded, and page-stable", () => {
  const db = createDatabase(":memory:");
  try {
    assert.equal(listSongs({ kind: "originals" }, db).total, 84);
    assert.equal(listSongs({ kind: "covers" }, db).total, 116);
    assert.equal(listSongs({ query: "Da Funk" }, db).total, 2);
    assert.equal(listSongs({ query: "%' OR 1=1 --" }, db).total, 0);
    assert.equal(listSongs({ query: "%" }, db).total, 0);
    assert.equal(
      listSongs({ genre: "Electro" }, db).songs.every((song) =>
        song.genres.includes("Electro"),
      ),
      true,
    );
    const last = listSongs({ page: 9999, pageSize: 24 }, db);
    assert.equal(last.page, last.pageCount);
    assert.equal(listSongs({ page: -4, pageSize: 0 }, db).page, 1);
    assert.equal(listSongs({ pageSize: Infinity }, db).pageSize, 24);
    assert.ok(getGenres(db).includes("Rock"));
  } finally {
    db.close();
  }
});

test("shuffle avoids the previous original and cover links resolve their own pair", () => {
  const db = createDatabase(":memory:");
  try {
    const previous = getPair({}, db)!;
    const next = getPair({ excludeOriginalId: previous.original.id }, db)!;
    assert.notEqual(next.original.id, previous.original.id);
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
    assert.deepEqual(getStats(db), { songs: 200, originals: 84, covers: 116 });
    assert.equal(getSong(catalog[0]!.id, db)!.imageUrl, catalog[0]!.imageUrl);
  } finally {
    db.close();
  }
});

test("an unchanged import keeps games; a changed track expires affected games", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    const game = getGame(id, db)!;
    assert.equal(game.phase, "question");
    assert.deepEqual(importCatalog(db, catalog, content), {
      songs: 200,
      content: 63,
      expiredGames: 0,
    });
    assert.ok(getGame(id, db));
    if (game.phase !== "question") throw new Error("Expected question");
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === game.song.id)!.info = "Updated metadata";
    assert.equal(importCatalog(db, changed, content).expiredGames, 1);
    assert.equal(getGame(id, db), null);
  } finally {
    db.close();
  }
});

test("a SQL conflict rolls back song updates and game expiration together", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    const game = getGame(id, db)!;
    if (game.phase !== "question") throw new Error("Expected question");
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === game.song.id)!.info = "Must roll back";
    const conflictingContent = [
      { ...content[0]!, id: "new-id-with-existing-section-and-key" },
    ];
    assert.throws(
      () => importCatalog(db, changed, conflictingContent),
      /UNIQUE/,
    );
    assert.equal(getSong(game.song.id, db)!.info, "");
    assert.ok(getGame(id, db));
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
    const id = createGame(db);
    const game = getGame(id, db)!;
    if (game.phase !== "question") throw new Error("Expected question");
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === game.song.id)!.info = "Must roll back";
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
    assert.equal(getSong(game.song.id, db)!.info, "");
    assert.ok(getGame(id, db));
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
    const id = createGame(reader);
    const before = getGame(id, reader)!;
    if (before.phase !== "question") throw new Error("Expected question");
    const changed = structuredClone(catalog);
    changed.find((song) => song.id === before.song.id)!.info =
      "Updated by another connection";
    const prepare = reader.prepare.bind(reader);
    let imported = false;
    reader.prepare = (sql) => {
      const statement = prepare(sql);
      if (sql.startsWith("SELECT current_round") && !imported) {
        const get = statement.get;
        statement.get = (...parameters: unknown[]) => {
          const result = Reflect.apply(
            get,
            statement,
            parameters,
          ) as ReturnType<typeof statement.get>;
          imported = true;
          assert.equal(importCatalog(writer, changed, []).expiredGames, 1);
          return result;
        };
      }
      return statement;
    };
    assert.deepEqual(getGame(id, reader), before);
    assert.equal(imported, true);
    assert.equal(getGame(id, reader), null);
  } finally {
    reader.close();
    writer.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
