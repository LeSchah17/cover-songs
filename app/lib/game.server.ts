import { randomBytes, randomInt } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getDatabase } from "./database.server.ts";
import { getPair, getSong } from "./catalog.server.ts";
import type {
  GameAnswer,
  GameState,
  Guess,
  QuestionSong,
  Song,
} from "./models.ts";

export const TOTAL_ROUNDS = 7;
export const GAME_LIFETIME_MS = 24 * 60 * 60 * 1000;

export class GameError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GameError";
    this.status = status;
  }
}

function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function createGame(db = getDatabase()): string {
  return transaction(db, () => {
    const now = Date.now();
    db.prepare(
      "DELETE FROM games WHERE id IN (SELECT id FROM games WHERE created_at < ? LIMIT 1000)",
    ).run(now - GAME_LIFETIME_MS);
    const families = db
      .prepare(
        `SELECT id FROM songs WHERE is_original = 1
      AND EXISTS (SELECT 1 FROM songs cover WHERE cover.original_id = songs.id)`,
      )
      .all()
      .map((row) => String(row.id));
    if (families.length < TOTAL_ROUNDS)
      throw new GameError(
        "The game needs at least seven original and cover pairs.",
        503,
      );
    for (let index = families.length - 1; index > 0; index--) {
      const other = randomInt(index + 1);
      [families[index], families[other]] = [families[other]!, families[index]!];
    }
    const id = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO games (id, created_at) VALUES (?, ?)").run(id, now);
    const insert = db.prepare(`INSERT INTO game_rounds
      (game_id, round_number, song_id, paired_song_id, is_original) VALUES (?, ?, ?, ?, ?)`);
    for (const [index, family] of families.slice(0, TOTAL_ROUNDS).entries()) {
      const pair = getPair({ songId: family }, db)!;
      const isOriginal = randomInt(2) === 1;
      insert.run(
        id,
        index + 1,
        isOriginal ? pair.original.id : pair.cover.id,
        isOriginal ? pair.cover.id : pair.original.id,
        Number(isOriginal),
      );
    }
    return id;
  });
}

function questionSong(song: Song): QuestionSong {
  const {
    id,
    name,
    artist,
    title,
    spotifyId,
    imageUrl,
    backgroundColor,
    accentColor,
    genres,
    album,
  } = song;
  return {
    id,
    name,
    artist,
    title,
    spotifyId,
    imageUrl,
    backgroundColor,
    accentColor,
    genres,
    album,
  };
}

export function getGame(id: string, db = getDatabase()): GameState | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  if (db.isTransaction) return readGame(id, db);
  db.exec("BEGIN");
  try {
    const game = readGame(id, db);
    db.exec("COMMIT");
    return game;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function readGame(id: string, db: DatabaseSync): GameState | null {
  const game = db
    .prepare("SELECT current_round FROM games WHERE id = ? AND created_at >= ?")
    .get(id, Date.now() - GAME_LIFETIME_MS);
  if (!game) return null;
  const rounds = db
    .prepare(
      "SELECT * FROM game_rounds WHERE game_id = ? ORDER BY round_number",
    )
    .all(id);
  const history: GameAnswer[] = rounds
    .filter((row) => row.guess !== null)
    .map((row) => ({
      song: getSong(String(row.song_id), db)!,
      guess: String(row.guess) as Guess,
      correct: row.guess === (row.is_original === 1 ? "original" : "cover"),
    }));
  const roundNumber = Number(game.current_round);
  const base = {
    id,
    totalRounds: TOTAL_ROUNDS,
    roundNumber: Math.min(roundNumber, TOTAL_ROUNDS),
    score: history.filter((answer) => answer.correct).length,
  } as const;
  if (roundNumber > TOTAL_ROUNDS)
    return { ...base, phase: "complete", history };
  const round = rounds[roundNumber - 1]!;
  const song = getSong(String(round.song_id), db)!;
  if (round.guess === null)
    return { ...base, phase: "question", song: questionSong(song) };
  const pair = getPair(
    {
      songId: song.id,
      coverId: song.isOriginal ? String(round.paired_song_id) : song.id,
    },
    db,
  )!;
  return {
    ...base,
    phase: "reveal",
    song,
    guess: String(round.guess) as Guess,
    correct: round.guess === (round.is_original === 1 ? "original" : "cover"),
    pair,
    history,
  };
}

function requireCurrentRound(
  id: string,
  roundNumber: number,
  db: DatabaseSync,
) {
  if (
    !Number.isInteger(roundNumber) ||
    roundNumber < 1 ||
    roundNumber > TOTAL_ROUNDS
  ) {
    throw new GameError("Invalid round number.", 400);
  }
  const game = getGame(id, db);
  if (!game)
    throw new GameError("This game has expired. Start a new round.", 404);
  if (game.phase === "complete" || game.roundNumber !== roundNumber) {
    throw new GameError(
      "This game has moved on. Refresh to see the current song.",
      409,
    );
  }
  return game;
}

export function submitGuess(
  id: string,
  roundNumber: number,
  guess: Guess,
  db = getDatabase(),
): GameState {
  if (guess !== "original" && guess !== "cover")
    throw new GameError("Choose original or cover.", 400);
  return transaction(db, () => {
    requireCurrentRound(id, roundNumber, db);
    db.prepare(
      "UPDATE game_rounds SET guess = ? WHERE game_id = ? AND round_number = ? AND guess IS NULL",
    ).run(guess, id, roundNumber);
    return getGame(id, db)!;
  });
}

export function nextRound(
  id: string,
  roundNumber: number,
  db = getDatabase(),
): GameState {
  return transaction(db, () => {
    const game = requireCurrentRound(id, roundNumber, db);
    if (game.phase !== "reveal")
      throw new GameError("Choose an answer before continuing.", 409);
    db.prepare(
      "UPDATE games SET current_round = current_round + 1 WHERE id = ?",
    ).run(id);
    return getGame(id, db)!;
  });
}
