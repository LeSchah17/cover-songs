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
  parseTicket,
  submitGuess,
} from "../app/lib/game.server.ts";

test("question responses never contain answer fields or future questions", () => {
  const db = createDatabase(":memory:");
  try {
    const ticket = createGame(db);
    const game = getGame(ticket, db)!;
    assert.equal(ticket.id.length, 43);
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
    for (const [songId, partnerId] of ticket.rounds.slice(1)) {
      assert.ok(!serialized.includes(songId));
      assert.ok(!serialized.includes(partnerId));
    }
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
    let ticket = createGame(db);
    const seen = new Set<string>();
    let expectedScore = 0;
    for (let round = 1; round <= 7; round++) {
      const question = getGame(ticket, db)!;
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
      ticket = submitGuess(ticket, round, guess, db);
      const reveal = getGame(ticket, db)!;
      assert.equal(reveal.phase, "reveal");
      assert.equal(reveal.score, expectedScore);
      if (reveal.phase !== "reveal") throw new Error("Expected reveal");
      assert.equal(reveal.history.length, round);
      assert.equal(reveal.pair.cover.originalId, reveal.pair.original.id);
      ticket = nextRound(ticket, round, db);
    }
    const complete = getGame(ticket, db)!;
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
    const answered = submitGuess(createGame(db), 1, "original", db);
    assert.deepEqual(submitGuess(answered, 1, "original", db), answered);
    assert.deepEqual(submitGuess(answered, 1, "cover", db), answered);
    assert.deepEqual(answered.guesses, ["original"]);
  } finally {
    db.close();
  }
});

test("stale tabs, skipped questions, and invalid choices cannot advance the game", () => {
  const db = createDatabase(":memory:");
  try {
    const ticket = createGame(db);
    assert.throws(
      () => nextRound(ticket, 1, db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.throws(
      () => submitGuess(ticket, 1, "anything" as "original", db),
      (error) => error instanceof GameError && error.status === 400,
    );
    assert.throws(
      () => submitGuess(ticket, 2, "original", db),
      (error) => error instanceof GameError && error.status === 409,
    );
    const second = nextRound(submitGuess(ticket, 1, "original", db), 1, db);
    assert.throws(
      () => nextRound(second, 1, db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.throws(
      () => submitGuess(second, 1, "cover", db),
      (error) => error instanceof GameError && error.status === 409,
    );
    assert.equal(getGame(second, db)!.roundNumber, 2);
  } finally {
    db.close();
  }
});

test("expired games and games with changed catalogue pairs cannot be resumed", () => {
  const db = createDatabase(":memory:");
  try {
    const ticket = createGame(db);
    const expired = {
      ...ticket,
      createdAt: Date.now() - GAME_LIFETIME_MS - 1000,
    };
    assert.equal(getGame(expired, db), null);
    assert.throws(
      () => submitGuess(expired, 1, "original", db),
      (error) => error instanceof GameError && error.status === 404,
    );
    assert.equal(getGame({ ...ticket, createdAt: Date.now() + 60_000 }, db), null);
    const [songId, partnerId] = ticket.rounds[0]!;
    const song = getSong(songId, db)!;
    const coverId = song.isOriginal ? partnerId : songId;
    db.prepare("DELETE FROM songs WHERE id = ?").run(coverId);
    assert.equal(getGame(ticket, db), null);
  } finally {
    db.close();
  }
});

test("only structurally valid tickets are accepted", () => {
  const db = createDatabase(":memory:");
  try {
    const ticket = createGame(db);
    assert.deepEqual(parseTicket(JSON.parse(JSON.stringify(ticket))), ticket);
    for (const invalid of [
      null,
      "ticket",
      { ...ticket, id: "short" },
      { ...ticket, rounds: ticket.rounds.slice(1) },
      { ...ticket, rounds: [["<script>", "x"], ...ticket.rounds.slice(1)] },
      { ...ticket, guesses: ["maybe"] },
      { ...ticket, round: 3, guesses: [] },
      { ...ticket, round: 8, guesses: ["cover"] },
      { ...ticket, round: 1.5 },
      { ...ticket, createdAt: "now" },
    ])
      assert.equal(parseTicket(invalid), null);
  } finally {
    db.close();
  }
});

test("a small or empty collection fails cleanly", () => {
  const db = createDatabase(":memory:", { seed: false });
  try {
    assert.throws(
      () => createGame(db),
      (error) => error instanceof GameError && error.status === 503,
    );
  } finally {
    db.close();
  }
});
