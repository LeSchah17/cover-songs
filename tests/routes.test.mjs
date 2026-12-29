import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

// Exercise the production build through its real HTTP handler. No socket,
// browser, Spotify credentials, or outgoing network connection is required.
const origin = "https://cover.test";
const directory = mkdtempSync(join(tmpdir(), "cover-routes-"));
const databasePath = join(directory, "integration.sqlite");
const catalog = JSON.parse(
  readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8"),
);
const songsById = new Map(catalog.map((song) => [song.id, song]));
const environmentNames = [
  "APP_URL",
  "DATABASE_PATH",
  "NODE_ENV",
  "SPOTIFY_CLIENT_ID",
  "SESSION_SECRET",
];
const previousEnvironment = new Map(
  environmentNames.map((name) => [name, process.env[name]]),
);
const previousFetch = globalThis.fetch;
let handler;
let openGameState;

before(async () => {
  process.env.APP_URL = origin;
  process.env.DATABASE_PATH = databasePath;
  process.env.NODE_ENV = "production";
  delete process.env.SPOTIFY_CLIENT_ID;
  process.env.SESSION_SECRET = "integration-test-secret-with-32-characters";
  globalThis.fetch = async () => {
    throw new Error("Integration tests must not contact external services.");
  };
  const { createRequestHandler } = await import("react-router");
  // Loaded after NODE_ENV is set, so React is not loaded in development mode.
  ({ openGameState } = await import("../app/lib/http.server.ts"));
  const build = await import("../server.mjs");
  assert.deepEqual(build.allowedActionOrigins, [new URL(origin).host]);
  handler = createRequestHandler(build, "production");
  const response = await request("/browser");
  assert.equal(
    response.status,
    200,
    "the first HTTP request initializes the local catalogue",
  );
  await response.text();
});

after(() => {
  globalThis.fetch = previousFetch;
  for (const [name, value] of previousEnvironment) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(directory, { recursive: true, force: true });
});

function request(path, { cookie, form, headers = {}, method } = {}) {
  const requestHeaders = new Headers({ Accept: "text/html", ...headers });
  if (cookie) requestHeaders.set("Cookie", cookie);
  const options = {
    method: method || (form ? "POST" : "GET"),
    headers: requestHeaders,
  };
  if (form) {
    if (!requestHeaders.has("Origin")) requestHeaders.set("Origin", origin);
    if (!requestHeaders.has("Sec-Fetch-Site"))
      requestHeaders.set("Sec-Fetch-Site", "same-origin");
    requestHeaders.set("Content-Type", "application/x-www-form-urlencoded");
    options.body = new URLSearchParams(form);
  }
  return handler(new Request(new URL(path, origin), options));
}

function assertRedirect(response, destination) {
  assert.ok(
    [302, 303].includes(response.status),
    `expected a redirect, received ${response.status}`,
  );
  const location = response.headers.get("Location");
  assert.ok(location, "redirect supplies a Location header");
  if (destination) assert.equal(location, destination);
  return location;
}

function assertPrivate(response) {
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.match(
    response.headers.get("Content-Security-Policy"),
    /frame-ancestors 'none'/,
  );
}

function hiddenInput(html, name) {
  const tag = [...html.matchAll(/<input\b[^>]*>/g)].find(([input]) =>
    input.includes(`name="${name}"`),
  )?.[0];
  assert.ok(tag, `the rendered form contains ${name}`);
  const value = tag.match(/\bvalue="([^"]*)"/)?.[1];
  assert.notEqual(value, undefined);
  return value;
}

function songTileIds(html) {
  return [...html.matchAll(/<a\b[^>]*class="song-tile"[^>]*>/g)].map(
    ([tag]) => {
      const id = tag.match(/\bdata-song="([^"]+)"/)?.[1];
      assert.ok(id);
      return id;
    },
  );
}

async function startGame(cookie) {
  const response = await request("/gamer", {
    cookie,
    form: { intent: "start" },
  });
  assertRedirect(response, "/gamer");
  const setCookie = response.headers.get("Set-Cookie");
  assert.ok(setCookie);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /Max-Age=86400/i);
  const gameCookie = setCookie.split(";", 1)[0];
  const page = await request("/gamer", { cookie: gameCookie });
  assert.equal(page.status, 200);
  const html = await page.text();
  const id = hiddenInput(html, "gameId");
  assert.match(id, /^[A-Za-z0-9_-]{43}$/);
  return { id, cookie: gameCookie, html };
}

function cookieFrom(response) {
  const cookie = response.headers.get("Set-Cookie")?.split(";", 1)[0];
  assert.ok(cookie, "the response stores the updated game");
  return cookie;
}

// The game state is encrypted; the tests open it with the server's secret.
function ticketFor(cookie) {
  const value = decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1));
  const ticket = openGameState(
    JSON.parse(Buffer.from(value, "base64").toString("utf8")),
  );
  assert.ok(ticket, "the game cookie opens with the server secret");
  return ticket;
}

function roundsFor(cookie) {
  const { rounds, guesses } = ticketFor(cookie);
  return rounds.map(([songId, pairedSongId], index) => ({
    song_id: songId,
    paired_song_id: pairedSongId,
    is_original: songsById.get(songId).isOriginal ? 1 : 0,
    guess: guesses[index] ?? null,
  }));
}

function scoreFor(cookie) {
  return roundsFor(cookie).filter(
    (round) =>
      round.guess === (round.is_original === 1 ? "original" : "cover"),
  ).length;
}

function assertQuestionDoesNotLeak(html, futureRounds) {
  const serializedData = html.replaceAll('\\"', '"');
  for (const key of ["isOriginal", "originalId", "pairedSongId", "history"]) {
    assert.ok(
      !serializedData.includes(`"${key}"`),
      `question HTML/data must not contain the ${key} field`,
    );
  }
  for (const round of futureRounds) {
    assert.ok(
      !html.includes(round.song_id),
      "future question IDs stay on the server",
    );
    assert.ok(
      !html.includes(round.paired_song_id),
      "future paired song IDs stay on the server",
    );
  }
}

test("home redirects to a stable pair and server-renders it with private security headers", async () => {
  const response = await request("/");
  const canonical = assertRedirect(response);
  assertPrivate(response);
  const params = new URL(canonical, origin).searchParams;
  const original = songsById.get(params.get("song"));
  const cover = songsById.get(params.get("cover"));
  assert.equal(original.isOriginal, true);
  assert.equal(cover.originalId, original.id);
  for (let refresh = 0; refresh < 2; refresh++) {
    const page = await request(canonical);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("Content-Type"), /text\/html/);
    assertPrivate(page);
    const html = await page.text();
    assert.match(html, /class="split-view[ "]/);
    assert.ok(html.includes(original.spotifyId));
    assert.ok(html.includes(cover.spotifyId));
    assert.ok(
      !html.includes("<iframe"),
      "Spotify players are created in the browser, not in the server HTML",
    );
  }
});

test("shuffling through the whole collection repeats no song and keeps its cookie small", async () => {
  let cookie = "";
  const shown = new Set();
  const originals = catalog.filter((song) => song.isOriginal).length;
  for (let count = 0; count < originals; count++) {
    const location = assertRedirect(await request("/", { cookie }));
    shown.add(new URL(location, origin).searchParams.get("song"));
    const page = await request(location, { cookie });
    await page.text();
    const header = page.headers.get("Set-Cookie");
    assert.match(header, /HttpOnly/i);
    cookie = header.split(";")[0];
  }
  assert.equal(shown.size, originals);
  assert.ok(cookie.length < 3500, `${cookie.length} bytes`);
  // A foreign or broken cookie only loses the memory.
  assertRedirect(await request("/", { cookie: "cover-seen=%%%" }));
});

test("legacy exact-name links preserve originals and the selected cover, including artist arrays", async () => {
  const cases = [
    catalog.find((song) => !song.isOriginal && song.name.startsWith("[")),
    catalog.find((song) => song.isOriginal && song.name.startsWith("[")),
    catalog.find((song) => !song.isOriginal && !song.name.startsWith("[")),
  ];
  for (const song of cases) {
    assert.ok(song, "fixture includes the legacy naming case");
    const first = await request(
      `/?${new URLSearchParams({ name: song.name })}`,
    );
    const selected = assertRedirect(first);
    assert.equal(new URL(selected, origin).searchParams.get("song"), song.id);
    const canonical = assertRedirect(await request(selected));
    const params = new URL(canonical, origin).searchParams;
    assert.equal(
      params.get("song"),
      song.isOriginal ? song.id : song.originalId,
    );
    if (!song.isOriginal) assert.equal(params.get("cover"), song.id);
    assert.equal((await request(canonical)).status, 200);
  }
});

test("an invalid cover is redirected to a valid, refreshable canonical pair", async () => {
  const original = catalog.find(
    (song) =>
      song.isOriginal &&
      catalog.filter((cover) => cover.originalId === song.id).length > 1,
  );
  assert.ok(original);
  const response = await request(
    `/?${new URLSearchParams({ song: original.id, cover: "missing", spotify: "cancelled" })}`,
  );
  const canonical = assertRedirect(response);
  const params = new URL(canonical, origin).searchParams;
  assert.equal(params.get("song"), original.id);
  assert.equal(songsById.get(params.get("cover")).originalId, original.id);
  assert.equal(params.get("spotify"), "cancelled");
  assert.equal((await request(canonical)).status, 200);
  assert.equal((await request(canonical)).status, 200);
});

test("the song list renders every original, its search, and an opened song", async () => {
  const familyOf = (id) =>
    catalog.filter((song) => song.id === id || song.originalId === id);
  const all = songTileIds(await (await request("/browser")).text());
  // The rest is added in the browser while scrolling.
  assert.equal(all.length, 24);
  assert.ok(all.every((id) => songsById.get(id).isOriginal));

  // Genres are search terms like artists and titles.
  const byGenre = songTileIds(
    await (await request("/browser?q=reggae")).text(),
  );
  assert.ok(byGenre.length > 0);
  for (const id of byGenre)
    assert.ok(
      familyOf(id).some((song) =>
        /reggae/i.test(
          [song.artist, song.title, song.album, ...song.genres].join(),
        ),
      ),
    );

  const bySearch = songTileIds(
    await (await request("/browser?q=smiths")).text(),
  );
  assert.ok(bySearch.length > 0);
  for (const id of bySearch)
    assert.ok(
      familyOf(id).some((song) =>
        /smiths/i.test(`${song.artist} ${song.title} ${song.album}`),
      ),
    );

  const original = catalog.find(
    (song) => song.isOriginal && familyOf(song.id).length > 3,
  );
  // Every version can be played without leaving the list.
  const opened = await (await request(`/browser?open=${original.id}`)).text();
  const [, crate] = opened.split('class="crate"');
  assert.equal(
    crate.match(/<button[^>]*aria-label="Play /g).length,
    familyOf(original.id).length,
  );
  assert.doesNotMatch(crate.split("</section>")[0], /href="\/\?song=/);
});

test("the 3D view shows the opened song with all versions and the whole band as a miniature", async () => {
  const original = catalog.findLast((song) => song.isOriginal);
  const html = await (
    await request(`/browser?view=3d&open=${original.id}`)
  ).text();
  assert.deepEqual(songTileIds(html), []);
  const [, minis] = html.split('class="band-minis"');
  assert.equal(minis.match(/<img/g).length, 305);
  const versions = catalog.filter(
    (song) => song.id === original.id || song.originalId === original.id,
  );
  assert.equal(html.match(/aria-pressed=/g).length, versions.length);
  const text = await (await request("/browser?view=text&q=smiths")).text();
  assert.match(text, /class="song-tile song-line"/);
  assert.match(text, /name="view" value="text"/);

  const filtered = await request("/browser?view=3d&q=smiths");
  assert.match(await filtered.text(), /class="band"/);
  const empty = await request("/browser?view=3d&q=zzzz-no-such-song");
  assert.match(await empty.text(), /No songs found\./);
});

test("Discover offers the other covers of a song behind the current one", async () => {
  for (const original of catalog.filter((song) => song.isOriginal)) {
    const covers = catalog.filter((song) => song.originalId === original.id);
    if (covers.length === 2) continue;
    const response = await request(
      `/?song=${original.id}&cover=${covers[0].id}`,
    );
    const html = await response.text();
    const links = html.match(/aria-label="Show the cover by /g) ?? [];
    assert.equal(links.length, covers.length - 1, original.name);
  }
});

test("empty searches and missing pages or songs return intentional responses", async () => {
  const empty = await request(
    "/browser?q=zzzz-this-song-does-not-exist-983527",
  );
  assert.equal(empty.status, 200);
  const html = await empty.text();
  assert.match(html, /No songs found\./);
  assert.deepEqual(songTileIds(html), []);
  for (const path of [
    "/not-a-page",
    "/?song=not-a-song",
    "/?name=not-a-name",
  ]) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.match(await response.text(), /A little off track\./);
  }
  const about = await request("/about");
  assert.equal(about.status, 200);
  assert.match(await about.text(), /It started as a playlist\./);
});

test("the game completes seven real POST rounds, persists refreshes, and calculates scores on the server", async (t) => {
  const intro = await request("/gamer");
  assert.equal(intro.status, 200);
  assert.match(await intro.text(), /Let’s play/);
  const game = await startGame();
  const schedule = roundsFor(game.cookie);
  assert.equal(schedule.length, 7);
  let expectedScore = 0;

  for (let round = 1; round <= 7; round++) {
    await t.test(`round ${round}: question, answer, reveal, next`, async () => {
      const planned = schedule[round - 1];
      for (let refresh = 0; refresh < 2; refresh++) {
        const page = await request("/gamer", { cookie: game.cookie });
        assert.equal(page.status, 200);
        assertPrivate(page);
        const html = await page.text();
        assert.equal(hiddenInput(html, "round"), String(round));
        assert.equal(hiddenInput(html, "gameId"), game.id);
        assert.ok(html.includes(songsById.get(planned.song_id).spotifyId));
        assertQuestionDoesNotLeak(html, schedule.slice(round));
      }
      // Client-side navigation receives the same restricted question payload.
      const dataResponse = await request("/gamer.data", {
        cookie: game.cookie,
      });
      assert.equal(dataResponse.status, 200);
      assertPrivate(dataResponse);
      assertQuestionDoesNotLeak(
        await dataResponse.text(),
        schedule.slice(round),
      );

      const correctGuess = planned.is_original === 1 ? "original" : "cover";
      const guess =
        round % 2 === 1
          ? correctGuess
          : correctGuess === "original"
            ? "cover"
            : "original";
      if (guess === correctGuess) expectedScore++;
      const answer = await request("/gamer", {
        cookie: game.cookie,
        form: {
          intent: "guess",
          gameId: game.id,
          round: String(round),
          guess,
          score: "999",
          correct: "true",
        },
      });
      assertRedirect(answer, "/gamer");
      game.cookie = cookieFrom(answer);
      assert.equal(scoreFor(game.cookie), expectedScore);
      const reveal = await request("/gamer", { cookie: game.cookie });
      const revealHtml = await reveal.text();
      assert.match(revealHtml, /That was/);
      assert.ok(revealHtml.includes(songsById.get(planned.song_id).spotifyId));
      assert.ok(
        revealHtml.includes(songsById.get(planned.paired_song_id).spotifyId),
      );
      assert.equal(hiddenInput(revealHtml, "round"), String(round));
      const next = await request("/gamer", {
        cookie: game.cookie,
        form: { intent: "next", gameId: game.id, round: String(round) },
      });
      assertRedirect(next, "/gamer");
      game.cookie = cookieFrom(next);
    });
  }

  assert.equal(expectedScore, 4);
  assert.equal(scoreFor(game.cookie), 4);
  const result = await request("/gamer", { cookie: game.cookie });
  assert.equal(result.status, 200);
  const html = await result.text();
  assert.match(html, /Your seven songs\./);
  assert.match(html, /class="result-score">4/);
  assert.equal([...html.matchAll(/class="result-track"/g)].length, 7);
  const restart = await request("/gamer", {
    cookie: game.cookie,
    form: { intent: "restart", gameId: game.id },
  });
  assertRedirect(restart, "/gamer");
  const nextCookie = restart.headers.get("Set-Cookie")?.split(";", 1)[0];
  assert.ok(nextCookie);
  assert.notEqual(nextCookie, game.cookie);
  const next = await request("/gamer", { cookie: nextCookie });
  const nextHtml = await next.text();
  assert.equal(hiddenInput(nextHtml, "round"), "1");
  assert.notEqual(hiddenInput(nextHtml, "gameId"), game.id);
});

test("duplicate guesses, stale rounds, and forms from a different game cannot change the score", async () => {
  const game = await startGame();
  const correctGuess =
    roundsFor(game.cookie)[0].is_original === 1 ? "original" : "cover";
  const answer = {
    intent: "guess",
    gameId: game.id,
    round: "1",
    guess: correctGuess,
  };
  const post = async (form) => {
    const response = await request("/gamer", { cookie: game.cookie, form });
    assertRedirect(response, "/gamer");
    game.cookie = cookieFrom(response);
  };
  await post(answer);
  await post(answer);
  await post({
    ...answer,
    guess: correctGuess === "original" ? "cover" : "original",
  });
  assert.equal(scoreFor(game.cookie), 1);
  assert.equal(
    roundsFor(game.cookie).filter((round) => round.guess !== null).length,
    1,
  );
  await post({ intent: "next", gameId: game.id, round: "1" });
  const stale = await request("/gamer", { cookie: game.cookie, form: answer });
  assert.equal(stale.status, 409);
  assert.equal(stale.headers.get("Set-Cookie"), null);
  assert.equal(scoreFor(game.cookie), 1);
  assert.equal(roundsFor(game.cookie)[1].guess, null);

  const other = await startGame();
  for (const intent of ["guess", "next", "restart"]) {
    const crossGame = await request("/gamer", {
      cookie: other.cookie,
      form: { intent, gameId: game.id, round: "1", guess: "original" },
    });
    assert.equal(crossGame.status, 409);
    assert.equal(crossGame.headers.get("Set-Cookie"), null);
    assert.match(await crossGame.text(), /This game changed in another tab/);
  }
  assert.equal(scoreFor(other.cookie), 0);
  assert.ok(roundsFor(other.cookie).every((round) => round.guess === null));
});

test("forged, tampered, or foreign game cookies never resume a game", async () => {
  const game = await startGame();
  const [name, value] = game.cookie.split("=");
  for (const cookie of [
    `${name}=${value.slice(0, -4)}AAAA`,
    `${name}=${Buffer.from(JSON.stringify(JSON.stringify(roundsFor(game.cookie)))).toString("base64")}`,
    "cover-game=not-valid",
  ]) {
    const page = await request("/gamer", { cookie });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Let’s play/);
  }
});

test("the HTTP boundary rejects forged origins before starting or changing a game", async (t) => {
  // React Router's own Origin check runs before route middleware and reports 400.
  // Capture only its expected diagnostics; unexpected errors still fail below.
  const diagnostics = [];
  const log = t.mock.method(console, "error", (...values) =>
    diagnostics.push(values),
  );
  for (const [headers, status] of [
    [{ Origin: "https://attacker.example" }, 400],
    [{ Origin: "null" }, 400],
    [{ Origin: origin, "Sec-Fetch-Site": "cross-site" }, 403],
  ]) {
    const response = await request("/gamer", {
      headers,
      form: { intent: "start" },
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Set-Cookie"), null);
    await response.text();
  }
  const directPost = await handler(
    new Request(`${origin}/gamer`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "intent=start",
    }),
  );
  assert.equal(directPost.status, 403, "missing Origin is also rejected");
  assert.equal(directPost.headers.get("Set-Cookie"), null);
  await directPost.text();
  const wrongConfiguredOrigin = await handler(
    new Request("https://internal.example/gamer", {
      method: "POST",
      headers: {
        Origin: "https://internal.example",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "intent=start",
    }),
  );
  assert.equal(
    wrongConfiguredOrigin.status,
    403,
    "the configured public origin wins over a forged request address",
  );
  assert.equal(wrongConfiguredOrigin.headers.get("Set-Cookie"), null);
  await wrongConfiguredOrigin.text();
  log.mock.restore();
  for (const values of diagnostics)
    assert.match(String(values[0]), /origin does not match.*origin.*header/);
});

test("HTTPS forms work through an HTTP upstream while other origins remain rejected", async (t) => {
  const upstream = "http://127.0.0.1:3000/gamer";
  const started = await request(upstream, { form: { intent: "start" } });
  assertRedirect(started, "/gamer");
  assertPrivate(started);
  const setCookie = started.headers.get("Set-Cookie");
  assert.ok(setCookie);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.ok(
    !/;\s*Domain=/i.test(setCookie),
    "the public-origin cookie remains host-only",
  );
  const cookie = setCookie.split(";", 1)[0];
  const page = await request(upstream, { cookie });
  assert.equal(page.status, 200);
  const id = hiddenInput(await page.text(), "gameId");
  const first = roundsFor(cookie)[0];
  const answered = await request(upstream, {
    cookie,
    form: {
      intent: "guess",
      gameId: id,
      round: "1",
      guess: first.is_original === 1 ? "original" : "cover",
    },
  });
  assertRedirect(answered, "/gamer");
  assert.equal(scoreFor(cookieFrom(answered)), 1);

  const diagnostics = [];
  const log = t.mock.method(console, "error", (...values) =>
    diagnostics.push(values),
  );
  for (const [attemptedOrigin, status] of [
    ["http://cover.test", 403],
    ["https://attacker.example", 400],
    ["https://evil.cover.test", 400],
  ]) {
    const response = await request(upstream, {
      headers: { Origin: attemptedOrigin },
      form: { intent: "start" },
    });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Set-Cookie"), null);
    await response.text();
  }
  log.mock.restore();
  for (const values of diagnostics)
    assert.match(String(values[0]), /origin does not match.*origin.*header/);
});

test("disabled Spotify endpoints fail locally without contacting the provider", async () => {
  const callback = await request("/callback?code=not-real&state=not-real");
  assertRedirect(callback, "/?spotify=failed");
  assert.equal(callback.headers.get("Referrer-Policy"), "no-referrer");
  const connect = await request("/spotify/connect", { form: {} });
  assertRedirect(connect, "/?spotify=failed");
  assert.equal(connect.headers.get("Referrer-Policy"), "no-referrer");
});
