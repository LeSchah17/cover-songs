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

/**
 * The complete state of one anonymous game. It lives in an encrypted cookie,
 * so any server instance can continue the game without shared storage.
 */
export interface GameTicket {
  id: string;
  createdAt: number;
  /** Seven [played song, comparison partner] pairs from different families. */
  rounds: [string, string][];
  /** The first answer for each played round, in order. */
  guesses: Guess[];
  /** 1–7 while playing, 8 once the game is complete. */
  round: number;
}

export class GameError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GameError";
    this.status = status;
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SONG_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function createGame(db = getDatabase()): GameTicket {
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
  const rounds = families.slice(0, TOTAL_ROUNDS).map((family) => {
    const { original, cover } = getPair({ songId: family }, db)!;
    return randomInt(2) === 1
      ? ([original.id, cover.id] as [string, string])
      : ([cover.id, original.id] as [string, string]);
  });
  return {
    id: randomBytes(32).toString("base64url"),
    createdAt: Date.now(),
    rounds,
    guesses: [],
    round: 1,
  };
}

/** Accepts only a structurally valid ticket; anything else is treated as no game. */
export function parseTicket(value: unknown): GameTicket | null {
  if (!value || typeof value !== "object") return null;
  const { id, createdAt, rounds, guesses, round } = value as Record<
    string,
    unknown
  >;
  if (
    typeof id !== "string" ||
    !ID_PATTERN.test(id) ||
    typeof createdAt !== "number" ||
    !Number.isSafeInteger(createdAt) ||
    !Array.isArray(rounds) ||
    rounds.length !== TOTAL_ROUNDS ||
    !rounds.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every(
          (songId) =>
            typeof songId === "string" && SONG_ID_PATTERN.test(songId),
        ),
    ) ||
    !Array.isArray(guesses) ||
    !guesses.every((guess) => guess === "original" || guess === "cover") ||
    typeof round !== "number" ||
    !Number.isInteger(round) ||
    round < 1 ||
    round > TOTAL_ROUNDS + 1 ||
    (round > TOTAL_ROUNDS
      ? guesses.length !== TOTAL_ROUNDS
      : guesses.length !== round - 1 && guesses.length !== round)
  )
    return null;
  return {
    id,
    createdAt,
    rounds: rounds as [string, string][],
    guesses: guesses as Guess[],
    round,
  };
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

const answerFor = (song: Song): Guess =>
  song.isOriginal ? "original" : "cover";

export function getGame(
  ticket: GameTicket,
  db = getDatabase(),
): GameState | null {
  const age = Date.now() - ticket.createdAt;
  if (age < 0 || age >= GAME_LIFETIME_MS) return null;
  // One snapshot, so a concurrent catalogue import cannot split this read.
  if (db.isTransaction) return readGame(ticket, db);
  db.exec("BEGIN");
  try {
    const game = readGame(ticket, db);
    db.exec("COMMIT");
    return game;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function readGame(ticket: GameTicket, db: DatabaseSync): GameState | null {
  const rounds: { song: Song; partner: Song }[] = [];
  for (const [songId, partnerId] of ticket.rounds) {
    const song = getSong(songId, db);
    const partner = getSong(partnerId, db);
    if (!song || !partner) return null;
    // A catalogue change that breaks a pair ends the game instead of changing its answers.
    const [original, cover] = song.isOriginal
      ? [song, partner]
      : [partner, song];
    if (!original.isOriginal || cover.originalId !== original.id) return null;
    rounds.push({ song, partner });
  }
  const history: GameAnswer[] = ticket.guesses.map((guess, index) => {
    const song = rounds[index]!.song;
    return { song, guess, correct: guess === answerFor(song) };
  });
  const base = {
    id: ticket.id,
    totalRounds: TOTAL_ROUNDS,
    roundNumber: Math.min(ticket.round, TOTAL_ROUNDS),
    score: history.filter((answer) => answer.correct).length,
  } as const;
  if (ticket.round > TOTAL_ROUNDS)
    return { ...base, phase: "complete", history };
  const { song, partner } = rounds[ticket.round - 1]!;
  const guess = ticket.guesses[ticket.round - 1];
  if (!guess) return { ...base, phase: "question", song: questionSong(song) };
  const pair = getPair(
    { songId: song.id, coverId: song.isOriginal ? partner.id : song.id },
    db,
  );
  if (!pair) return null;
  return {
    ...base,
    phase: "reveal",
    song,
    guess,
    correct: guess === answerFor(song),
    pair,
    history,
  };
}

function requireCurrentRound(
  ticket: GameTicket,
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
  const game = getGame(ticket, db);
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

/** Records the first answer for the current round; repeated posts change nothing. */
export function submitGuess(
  ticket: GameTicket,
  roundNumber: number,
  guess: Guess,
  db = getDatabase(),
): GameTicket {
  if (guess !== "original" && guess !== "cover")
    throw new GameError("Choose original or cover.", 400);
  const game = requireCurrentRound(ticket, roundNumber, db);
  if (game.phase === "reveal") return ticket;
  return { ...ticket, guesses: [...ticket.guesses, guess] };
}

export function nextRound(
  ticket: GameTicket,
  roundNumber: number,
  db = getDatabase(),
): GameTicket {
  const game = requireCurrentRound(ticket, roundNumber, db);
  if (game.phase !== "reveal")
    throw new GameError("Choose an answer before continuing.", 409);
  return { ...ticket, round: ticket.round + 1 };
}
