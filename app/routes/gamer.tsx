import { useEffect, useRef, useState } from "react";
import { data, Form, Link, redirect, useNavigation } from "react-router";
import type { Route } from "./+types/gamer";
import { getContentByKey } from "../lib/catalog.server.ts";
import {
  createGame,
  GameError,
  type GameTicket,
  getGame,
  nextRound,
  parseTicket,
  submitGuess,
} from "../lib/game.server.ts";
import {
  assertSameOrigin,
  gameCookieHeader,
  readGameState,
  readSmallForm,
} from "../lib/http.server.ts";
import { Artwork } from "../components/artwork.tsx";
import { PairPlayer } from "../components/pair-player.tsx";
import { SpotifyPlayer } from "../components/spotify-player.tsx";
import { ArrowIcon } from "../components/icons.tsx";

export const meta: Route.MetaFunction = () => [
  { title: "Original or cover? The game · Cover Songs" },
  {
    name: "description",
    content:
      "Seven songs. Two possibilities. Listen and guess whether each recording is an original or a cover.",
  },
];

export async function loader({ request }: Route.LoaderArgs) {
  const ticket = parseTicket(await readGameState(request));
  const game = ticket ? getGame(ticket) : null;
  const resultText =
    game?.phase === "complete"
      ? {
          headline:
            getContentByKey(`result-${game.score}-hl`) ||
            "A good ear for a good song.",
          copy:
            getContentByKey(`result-${game.score}-copy`) ||
            "There is always another version to discover.",
          cta:
            getContentByKey(`result-${game.score}-cta`) || "Try another seven.",
        }
      : null;
  return { game, resultText };
}

export async function action({ request }: Route.ActionArgs) {
  assertSameOrigin(request);
  const form = await readSmallForm(request);
  const intent = form.get("intent");
  const stored = parseTicket(await readGameState(request));
  const ticket = stored && getGame(stored) ? stored : null;
  const save = async (next: GameTicket) =>
    redirect("/gamer", {
      headers: { "Set-Cookie": await gameCookieHeader(next) },
    });
  try {
    if (intent === "start")
      return ticket ? redirect("/gamer") : await save(createGame());
    if (!ticket)
      return data(
        { error: "Your round has expired. Start a new game." },
        { status: 400 },
      );
    if (form.get("gameId") !== ticket.id)
      return data(
        { error: "This game changed in another tab. Reload to continue." },
        { status: 409 },
      );
    if (intent === "restart") return await save(createGame());
    const roundNumber = Number(form.get("round"));
    if (intent === "guess") {
      const guess = form.get("guess");
      if (guess !== "original" && guess !== "cover")
        return data({ error: "Choose Original or Cover." }, { status: 400 });
      return await save(submitGuess(ticket, roundNumber, guess));
    }
    if (intent === "next") return await save(nextRound(ticket, roundNumber));
    return data({ error: "That action is not available." }, { status: 400 });
  } catch (error) {
    if (error instanceof GameError)
      return data({ error: error.message }, { status: error.status });
    throw error;
  }
}

export default function Gamer({
  loaderData: { game, resultText },
  actionData,
}: Route.ComponentProps) {
  const busy = useNavigation().state !== "idle";
  const [listeningTo, setListeningTo] = useState<string | null>(null);
  const step = game ? `${game.id}:${game.roundNumber}:${game.phase}` : "intro";
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) {
      const heading = document.querySelector<HTMLHeadingElement>("#main h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({ preventScroll: true });
    }
    previousStep.current = step;
  }, [step]);
  if (!game)
    return (
      <div className="game-intro">
        <div className="game-intro-copy">
          <span className="eyebrow">The Cover Songs game</span>
          <h1>
            Original
            <br />
            <em>or cover?</em>
          </h1>
          <p>
            You know the song.
            <br />
            But do you know where it started?
          </p>
          <ol className="game-rules">
            <li>
              <span>01</span>Listen to a recording.
            </li>
            <li>
              <span>02</span>Make your call: original or cover.
            </li>
            <li>
              <span>03</span>Discover the story after each guess.
            </li>
          </ol>
          {actionData?.error && (
            <p role="alert" className="form-error">
              {actionData.error}
            </p>
          )}
          <Form method="post">
            <button
              className="button button-lime"
              name="intent"
              value="start"
              disabled={busy}
            >
              {busy ? "Setting the needle…" : "Let’s play"}
              <ArrowIcon />
            </button>
          </Form>
          <span className="intro-note">
            7 songs · No repeated song families · No account needed
          </span>
        </div>
        <div className="game-intro-art" aria-hidden="true">
          <div className="record">
            <div className="record-label">
              ORIGINAL
              <br />
              <i>or</i>
              <br />
              COVER?
            </div>
          </div>
          <span className="record-caption">TRUST YOUR EARS.</span>
        </div>
      </div>
    );

  const complete = game.phase === "complete";
  return (
    <div className={`game-page page-shell ${complete ? "game-complete" : ""}`}>
      <div className="game-topbar">
        <Link to="/gamer" className="eyebrow">
          Original or cover?
        </Link>
        <span>
          {complete
            ? "Round complete"
            : `Song ${game.roundNumber} / ${game.totalRounds}`}
        </span>
        <span className="score-pill">{game.score} correct</span>
      </div>
      <div
        className="game-progress"
        aria-label={`${complete ? 7 : game.roundNumber - (game.phase === "question" ? 1 : 0)} of 7 songs answered`}
      >
        {Array.from({ length: 7 }, (_, index) => (
          <span
            className={
              index <
              (complete
                ? 7
                : game.roundNumber - (game.phase === "question" ? 1 : 0))
                ? "done"
                : ""
            }
            key={index}
          />
        ))}
      </div>
      {actionData?.error && (
        <p role="alert" className="form-error">
          {actionData.error} <Link to="/gamer">Reload the current round</Link>
        </p>
      )}
      {game.phase === "question" && (
        <section
          className="game-question"
          key={`${game.id}:${game.roundNumber}`}
        >
          <div className="question-art">
            <Artwork
              src={game.song.imageUrl}
              alt={`${game.song.album || game.song.title} artwork`}
              eager
            />
            <span className="question-mark" aria-hidden="true">
              ?
            </span>
          </div>
          <div className="question-copy">
            <span className="eyebrow">Listen. Then make your call.</span>
            <h1>{game.song.title}</h1>
            <p className="question-artist">{game.song.artist}</p>
            <SpotifyPlayer
              spotifyId={game.song.spotifyId}
              title={`${game.song.artist} — ${game.song.title}`}
              active={listeningTo === game.song.id}
              onActivate={() => setListeningTo(game.song.id)}
            />
            <h2>Is this the original or a cover?</h2>
            <Form method="post" className="guess-buttons">
              <input type="hidden" name="intent" value="guess" />
              <input type="hidden" name="gameId" value={game.id} />
              <input type="hidden" name="round" value={game.roundNumber} />
              <button
                className="button button-dark"
                name="guess"
                value="original"
                disabled={busy}
              >
                Original <span>↗</span>
              </button>
              <button
                className="button button-outline"
                name="guess"
                value="cover"
                disabled={busy}
              >
                Cover <span>↙</span>
              </button>
            </Form>
            <p className="muted">
              Your answer is revealed after you choose. No timer, take your
              time.
            </p>
          </div>
        </section>
      )}
      {game.phase === "reveal" && (
        <section className="game-reveal" key={`${game.id}:${game.roundNumber}`}>
          <div className="reveal-heading" role="status">
            <div>
              <span
                className={`result-badge ${game.correct ? "correct" : "incorrect"}`}
              >
                {game.correct ? "✓ Good ear!" : "A little surprise."}
              </span>
              <h1>
                That was{" "}
                <em>{game.song.isOriginal ? "the original." : "a cover."}</em>
              </h1>
              <p>
                {game.song.artist} — {game.song.title}
              </p>
            </div>
            <Form method="post">
              <input type="hidden" name="gameId" value={game.id} />
              <input type="hidden" name="round" value={game.roundNumber} />
              <button
                className="button button-dark"
                name="intent"
                value="next"
                disabled={busy}
              >
                {game.roundNumber === 7 ? "See my result" : "Next song"}
                <ArrowIcon />
              </button>
            </Form>
          </div>
          {game.pair && (
            <PairPlayer original={game.pair.original} cover={game.pair.cover} />
          )}
          <div className="reveal-footer">
            <p>Compare the two versions before moving on.</p>
            <Link to={`/?${new URLSearchParams({ song: game.song.id })}`}>
              Explore this song ↗
            </Link>
          </div>
        </section>
      )}
      {game.phase === "complete" && (
        <section className="game-results">
          <div className="result-hero">
            <div className="result-score">
              {game.score}
              <span>/ 7</span>
            </div>
            <div>
              <span className="eyebrow">You’ve got an ear for discovery</span>
              <h1>{resultText?.headline}</h1>
              {resultText?.copy !== resultText?.headline && (
                <p>{resultText?.copy}</p>
              )}
              <Form method="post">
                <input type="hidden" name="gameId" value={game.id} />
                <button
                  className="button button-dark"
                  name="intent"
                  value="restart"
                  disabled={busy}
                >
                  Play another round
                  <ArrowIcon />
                </button>
              </Form>
              <p className="muted">{resultText?.cta}</p>
            </div>
          </div>
          <div className="result-list-heading">
            <h2>Your seven songs.</h2>
            <span>
              {game.score} correct · {7 - game.score} surprises
            </span>
          </div>
          <div className="result-list">
            {game.history.map((entry, index) => (
              <Link
                to={`/?${new URLSearchParams({ song: entry.song.id })}`}
                className="result-track"
                key={entry.song.id}
              >
                <span className="result-index">0{index + 1}</span>
                <Artwork src={entry.song.imageUrl} alt="" />
                <div>
                  <strong>{entry.song.title}</strong>
                  <span>{entry.song.artist}</span>
                </div>
                <span className="result-kind">
                  {entry.song.isOriginal ? "Original" : "Cover"}
                </span>
                <span
                  className={`answer-indicator ${entry.correct ? "correct" : ""}`}
                  aria-label={
                    entry.correct ? "Correct answer" : "Incorrect answer"
                  }
                >
                  {entry.correct ? "✓" : "×"}
                </span>
                <ArrowIcon />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
