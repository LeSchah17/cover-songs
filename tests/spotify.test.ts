import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { createCookieSessionStorage } from "react-router";
import {
  beginAuth,
  completeAuth,
  disconnectSpotify,
  getSpotifyProfile,
} from "../app/lib/spotify.server.ts";

const origin = "http://127.0.0.1:3000";
const secret = "test-only-secret-with-at-least-32-characters";
const previous = { ...process.env };
const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.APP_URL = origin;
  process.env.SPOTIFY_CLIENT_ID = "test-client";
  process.env.SESSION_SECRET = secret;
  process.env.NODE_ENV = "test";
  globalThis.fetch = async () => {
    throw new Error("Unexpected network request in test.");
  };
});

after(() => {
  globalThis.fetch = originalFetch;
  for (const key of [
    "APP_URL",
    "SPOTIFY_CLIENT_ID",
    "SESSION_SECRET",
    "NODE_ENV",
  ]) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

function post(path = "/spotify/connect", headers: Record<string, string> = {}) {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", ...headers },
  });
}

function cookieHeader(response: Response, name: string) {
  const cookie = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${name}=`));
  assert.ok(cookie, `Missing cookie ${name}`);
  return cookie.split(";", 1)[0]!;
}

async function start() {
  const response = await beginAuth(post());
  return {
    response,
    authorization: new URL(response.headers.get("Location")!),
    cookie: cookieHeader(response, "cover-oauth"),
  };
}

function callback(cookie: string, state: string, other = "code=provider-code") {
  return new Request(
    `${origin}/callback?state=${encodeURIComponent(state)}&${other}`,
    { headers: { Cookie: cookie } },
  );
}

test("public app needs no Spotify configuration or session secret", async () => {
  delete process.env.SPOTIFY_CLIENT_ID;
  delete process.env.SESSION_SECRET;
  assert.deepEqual(await getSpotifyProfile(new Request(origin)), {
    profile: null,
    enabled: false,
  });
});

test("enabling profile connection requires a strong signing secret", async () => {
  process.env.SESSION_SECRET = "short";
  await assert.rejects(
    () => getSpotifyProfile(new Request(origin)),
    /SESSION_SECRET/,
  );
});

test("authorization uses fresh PKCE S256 and state, without email or private scopes", async () => {
  const first = await start();
  const second = await start();
  const params = first.authorization.searchParams;
  assert.equal(first.response.status, 303);
  assert.equal(first.authorization.origin, "https://accounts.spotify.com");
  assert.equal(first.authorization.pathname, "/authorize");
  assert.equal(params.get("response_type"), "code");
  assert.equal(params.get("redirect_uri"), `${origin}/callback`);
  assert.equal(params.get("code_challenge_method"), "S256");
  assert.match(params.get("code_challenge")!, /^[\w-]{43}$/);
  assert.match(params.get("state")!, /^[\w-]{43}$/);
  assert.notEqual(
    params.get("state"),
    second.authorization.searchParams.get("state"),
  );
  assert.equal(params.has("scope"), false);
  assert.equal(params.has("code_verifier"), false);
  assert.match(first.response.headers.get("Set-Cookie")!, /HttpOnly/);
  assert.match(first.response.headers.get("Set-Cookie")!, /SameSite=Lax/);
  assert.match(first.response.headers.get("Set-Cookie")!, /Max-Age=600/);
});

test("connect and disconnect reject forged origins and cross-site submissions", async () => {
  const invalidHeaders: Record<string, string>[] = [
    { Origin: "https://attacker.example" },
    { Origin: "" },
    { "Sec-Fetch-Site": "cross-site" },
    { "Sec-Fetch-Site": "same-site" },
  ];
  for (const action of [beginAuth, disconnectSpotify]) {
    for (const headers of invalidHeaders) {
      await assert.rejects(
        () => action(post(undefined, headers)),
        (error: unknown) => error instanceof Response && error.status === 403,
      );
    }
    await assert.rejects(
      () => action(new Request(origin)),
      (error: unknown) => error instanceof Response && error.status === 405,
    );
  }
});

test("callback rejects missing, incorrect, unicode or expired state before contacting Spotify", async () => {
  const started = await start();
  for (const state of ["", "a".repeat(43), "é".repeat(43)]) {
    const response = await completeAuth(callback(started.cookie, state));
    assert.equal(response.headers.get("Location"), "/?spotify=failed");
    assert.match(
      response.headers.get("Set-Cookie")!,
      /Expires=Thu, 01 Jan 1970/,
    );
  }
  const storage = createCookieSessionStorage<{ expiresAt: number }>({
    cookie: { name: "cover-oauth", secrets: [secret] },
  });
  const session = await storage.getSession(started.cookie);
  session.set("expiresAt", Date.now() - 1);
  const expiredCookie = (await storage.commitSession(session)).split(
    ";",
    1,
  )[0]!;
  const response = await completeAuth(
    callback(expiredCookie, started.authorization.searchParams.get("state")!),
  );
  assert.equal(response.headers.get("Location"), "/?spotify=failed");
});

test("provider denial with valid state clears the pending cookie", async () => {
  const started = await start();
  const response = await completeAuth(
    callback(
      started.cookie,
      started.authorization.searchParams.get("state")!,
      "error=access_denied",
    ),
  );
  assert.equal(response.headers.get("Location"), "/?spotify=cancelled");
  assert.match(response.headers.get("Set-Cookie")!, /Expires=Thu, 01 Jan 1970/);
});

test("successful callback keeps only a safe public profile and discards provider tokens", async () => {
  const started = await start();
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls += 1;
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.ok(init?.signal instanceof AbortSignal);
    if (String(input) === "https://accounts.spotify.com/api/token") {
      assert.equal(init?.method, "POST");
      assert.ok(init?.body instanceof URLSearchParams);
      const body = init.body;
      assert.equal(body.get("grant_type"), "authorization_code");
      assert.equal(body.get("redirect_uri"), `${origin}/callback`);
      assert.equal(
        createHash("sha256")
          .update(body.get("code_verifier")!)
          .digest("base64url"),
        started.authorization.searchParams.get("code_challenge"),
      );
      return Response.json({
        access_token: "private-access-token",
        refresh_token: "private-refresh-token",
      });
    }
    assert.equal(String(input), "https://api.spotify.com/v1/me");
    assert.equal(
      new Headers(init?.headers).get("Authorization"),
      "Bearer private-access-token",
    );
    return Response.json({
      display_name: " Music listener ",
      external_urls: { spotify: "https://open.spotify.com/user/listener" },
      images: [{ url: "https://i.scdn.co/image/example" }],
      email: "private@example.com",
    });
  };
  const response = await completeAuth(
    callback(started.cookie, started.authorization.searchParams.get("state")!),
  );
  assert.equal(response.headers.get("Location"), "/?spotify=connected");
  assert.equal(calls, 2);
  const cookie = cookieHeader(response, "cover-spotify");
  const result = await getSpotifyProfile(
    new Request(origin, { headers: { Cookie: cookie } }),
  );
  assert.deepEqual(result, {
    enabled: true,
    profile: {
      displayName: "Music listener",
      url: "https://open.spotify.com/user/listener",
      imageUrl: "https://i.scdn.co/image/example",
    },
  });
  const storage = createCookieSessionStorage({
    cookie: { name: "cover-spotify", secrets: [secret] },
  });
  const data = (await storage.getSession(cookie)).data;
  assert.deepEqual(Object.keys(data).sort(), ["expiresAt", "profile"]);
  assert.doesNotMatch(
    JSON.stringify(data),
    /private-access-token|private-refresh-token|private@example/,
  );
  assert.match(
    response.headers
      .getSetCookie()
      .find((value) => value.startsWith("cover-spotify="))!,
    /Max-Age=86400/,
  );
});

test("unsafe provider links fail, and unsafe optional images are discarded", async () => {
  for (const url of [
    "javascript:alert(1)",
    "https://open.spotify.com.attacker.example/user/test",
    "https://attacker@open.spotify.com/user/test",
  ]) {
    const started = await start();
    globalThis.fetch = async (input) =>
      String(input).endsWith("/api/token")
        ? Response.json({ access_token: "token" })
        : Response.json({
            display_name: "Listener",
            external_urls: { spotify: url },
          });
    const response = await completeAuth(
      callback(
        started.cookie,
        started.authorization.searchParams.get("state")!,
      ),
    );
    assert.equal(response.headers.get("Location"), "/?spotify=failed");
  }
  const started = await start();
  globalThis.fetch = async (input) =>
    String(input).endsWith("/api/token")
      ? Response.json({ access_token: "token" })
      : Response.json({
          external_urls: { spotify: "https://open.spotify.com/user/test" },
          images: [{ url: "https://attacker.example/tracker" }],
        });
  const response = await completeAuth(
    callback(started.cookie, started.authorization.searchParams.get("state")!),
  );
  const result = await getSpotifyProfile(
    new Request(origin, {
      headers: { Cookie: cookieHeader(response, "cover-spotify") },
    }),
  );
  assert.equal(result.profile?.imageUrl, undefined);
});

test("provider failure redirects safely without leaking tokens or leaving OAuth state", async () => {
  const started = await start();
  globalThis.fetch = async () =>
    Response.json({ error: "sensitive-provider-payload" }, { status: 401 });
  const response = await completeAuth(
    callback(started.cookie, started.authorization.searchParams.get("state")!),
  );
  assert.equal(response.headers.get("Location"), "/?spotify=failed");
  assert.match(response.headers.get("Set-Cookie")!, /Expires=Thu, 01 Jan 1970/);
  assert.doesNotMatch(await response.text(), /sensitive/);
});

test("HTTPS cookies are host-only and secure regardless of NODE_ENV", async () => {
  for (const environment of ["test", "production"]) {
    process.env.NODE_ENV = environment;
    process.env.APP_URL = "https://cover.example";
    const request = new Request("https://cover.example/spotify/connect", {
      method: "POST",
      headers: {
        Origin: "https://cover.example",
        "Sec-Fetch-Site": "same-origin",
      },
    });
    const response = await beginAuth(request);
    assert.match(response.headers.get("Set-Cookie")!, /^__Host-cover-oauth=/);
    assert.match(response.headers.get("Set-Cookie")!, /; Secure/);
    assert.doesNotMatch(response.headers.get("Set-Cookie")!, /Domain=/);
    const disconnected = await disconnectSpotify(request);
    assert.equal(disconnected.headers.getSetCookie().length, 2);
    assert.ok(
      disconnected.headers
        .getSetCookie()
        .every(
          (value) =>
            /Expires=Thu, 01 Jan 1970/.test(value) && /; Secure/.test(value),
        ),
    );
  }
});

test("a production build on literal local HTTP can keep pending and profile cookies", async () => {
  process.env.NODE_ENV = "production";
  const started = await start();
  assert.match(started.response.headers.get("Set-Cookie")!, /^cover-oauth=/);
  assert.doesNotMatch(
    started.response.headers.get("Set-Cookie")!,
    /; Secure|__Host-/,
  );
  globalThis.fetch = async (input) =>
    String(input).endsWith("/api/token")
      ? Response.json({ access_token: "token" })
      : Response.json({
          display_name: "Listener",
          external_urls: { spotify: "https://open.spotify.com/user/test" },
        });
  const response = await completeAuth(
    callback(started.cookie, started.authorization.searchParams.get("state")!),
  );
  assert.equal(response.headers.get("Location"), "/?spotify=connected");
  const profileCookie = response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("cover-spotify="));
  assert.ok(profileCookie);
  assert.doesNotMatch(profileCookie, /; Secure|__Host-/);
  assert.match(profileCookie, /HttpOnly/);
  const result = await getSpotifyProfile(
    new Request(origin, {
      headers: { Cookie: cookieHeader(response, "cover-spotify") },
    }),
  );
  assert.equal(result.profile?.displayName, "Listener");
});

test("enabled Spotify rejects insecure remote and localhost-alias origins in every environment", async () => {
  for (const environment of ["test", "production"]) {
    process.env.NODE_ENV = environment;
    for (const url of [
      "http://cover.example",
      "http://localhost:3000",
      "http://127.0.0.1.attacker.example",
      "https://cover.example/subpath",
    ]) {
      process.env.APP_URL = url;
      await assert.rejects(
        () => getSpotifyProfile(new Request(origin)),
        /APP_URL/,
      );
    }
  }
});
