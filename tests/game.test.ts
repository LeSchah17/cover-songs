import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "../app/lib/database.server.ts";
import { getSong } from "../app/lib/catalog.server.ts";
import {
  createGame,
  GameError,
  GAME_LIFETIME_MS,
  getGame,
  nextRound,
  submitGuess,
} from "../app/lib/game.server.ts";

test("question responses never contain answer fields or future questions", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    const game = getGame(id, db)!;
    assert.equal(id.length, 43);
    assert.equal(game.phase, "question");
    const serialized = JSON.stringify(game);
    for (const field of [
      "isOriginal",
      "originalId",
      "history",
      "correct",
      "pair",
    ])
      assert.ok(!serialized.includes(`\"${field}\"`));
    assert.equal(game.roundNumber, 1);
    assert.equal(game.totalRounds, 7);
    assert.equal(game.score, 0);
  } finally {
    db.close();
  }
});

test("seven unique families produce seven answers, a stable score, and a completed game", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    const seen = new Set<string>();
    let expectedScore = 0;
    for (let round = 1; round <= 7; round++) {
      const question = getGame(id, db)!;
      if (question.phase !== "question") throw new Error("Expected question");
      const song = getSong(question.song.id, db)!;
      const family = song.originalId ?? song.id;
      assert.ok(!seen.has(family));
      seen.add(family);
      const correctGuess = song.isOriginal ? "original" : "cover";
      const guess =
        round % 2 === 1
          ? correctGuess
          : correctGuess === "cover"
            ? "original"
            : "cover";
      if (guess === correctGuess) expectedScore++;
      const reveal = submitGuess(id, round, guess, db);
      assert.equal(reveal.phase, "reveal");
      assert.equal(reveal.score, expectedScore);
      assert.deepEqual(getGame(id, db), reveal);
      if (reveal.phase !== "reveal") throw new Error("Expected reveal");
      assert.equal(reveal.history.length, round);
      assert.equal(reveal.pair.cover.originalId, reveal.pair.original.id);
      nextRound(id, round, db);
    }
    const complete = getGame(id, db)!;
    assert.equal(complete.phase, "complete");
    assert.equal(complete.score, 4);
    assert.equal(complete.roundNumber, 7);
    if (complete.phase !== "complete") throw new Error("Expected complete");
    assert.equal(complete.history.length, 7);
  } finally {
    db.close();
  }
});

test("duplicate and conflicting answer posts cannot inflate or change the score", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    const first = submitGuess(id, 1, "original", db);
    assert.deepEqual(submitGuess(id, 1, "original", db), first);
    assert.deepEqual(submitGuess(id, 1, "cover", db), first);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) AS count FROM game_rounds WHERE game_id = ? AND guess IS NOT NULL",
        )
        .get(id)!.count,
      1,
    );
  } finally {
    db.close();
  }
});

test("stale tabs, skipped questions, and invalid choices cannot advance the game", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    assert.throws(
      () => nextRound(id, 1, db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.throws(
      () => submitGuess(id, 1, "anything" as "original", db),
      (error) => error instanceof GameError && error.status === 400,
    );
    assert.throws(
      () => submitGuess(id, 2, "original", db),
      (error) => error instanceof GameError && error.status === 409,
    );
    submitGuess(id, 1, "original", db);
    nextRound(id, 1, db);
    assert.throws(
      () => nextRound(id, 1, db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.throws(
      () => submitGuess(id, 1, "cover", db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.equal(getGame(id, db)!.roundNumber, 2);
  } finally {
    db.close();
  }
});

test("expired and unknown game IDs cannot be resumed or mutated", () => {
  const db = createDatabase(":memory:");
  try {
    const id = createGame(db);
    db.prepare("UPDATE games SET created_at = ? WHERE id = ?").run(
      Date.now() - GAME_LIFETIME_MS - 1000,
      id,
    );
    assert.equal(getGame(id, db), null);
    assert.equal(getGame("invalid", db), null);
    assert.throws(
      () => submitGuess(id, 1, "original", db),
      (error) => error instanceof GameError && error.status === 404,
    );
    createGame(db);
    assert.equal(
      db.prepare("SELECT id FROM games WHERE id = ?").get(id),
      undefined,
    );
  } finally {
    db.close();
  }
});

test("a small or empty collection fails cleanly without a partial game", () => {
  const db = createDatabase(":memory:", { seed: false });
  try {
    assert.throws(
      () => createGame(db),
      (error) => error instanceof GameError && error.status === 503,
    );
    assert.equal(
      db.prepare("SELECT count(*) AS count FROM games").get()!.count,
      0,
    );
  } finally {
    db.close();
  }
});
