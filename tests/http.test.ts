import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import {
  assertSameOrigin,
  gameCookieHeader,
  openGameState,
  readGameState,
  readSmallForm,
  sealGameState,
} from "../app/lib/http.server.ts";

const origin = "http://127.0.0.1:3000";
const previousAppUrl = process.env.APP_URL;

beforeEach(() => {
  process.env.APP_URL = origin;
});
after(() => {
  if (previousAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = previousAppUrl;
});

function form(body: string, contentType = "application/x-www-form-urlencoded") {
  return new Request(`${origin}/gamer`, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body,
  });
}

function responseStatus(status: number) {
  return (error: unknown) =>
    error instanceof Response && error.status === status;
}

test("form parser decodes encoded values, including accented names and embedded separators", async () => {
  const parsed = await readSmallForm(
    form(
      "intent=guess&guess=cover&round=2&label=Mot%C3%B6rhead+%26+friends%3Dyes",
    ),
  );
  assert.equal(parsed.get("intent"), "guess");
  assert.equal(parsed.get("guess"), "cover");
  assert.equal(parsed.get("label"), "Motörhead & friends=yes");
});

test("form parser supports charset parameters and requires the exact form media type", async () => {
  assert.equal(
    (
      await readSmallForm(
        form(
          "intent=start",
          "application/x-www-form-urlencoded; charset=UTF-8",
        ),
      )
    ).get("intent"),
    "start",
  );
  for (const type of [
    "text/plain",
    "application/json",
    "multipart/form-data; boundary=test",
    "application/x-www-form-urlencoded-extra",
  ]) {
    await assert.rejects(
      () => readSmallForm(form("intent=start", type)),
      responseStatus(415),
    );
  }
});

test("form parser accepts exactly 4096 bytes and rejects larger bodies", async () => {
  assert.equal(
    (await readSmallForm(form(`q=${"x".repeat(4094)}`))).get("q")?.length,
    4094,
  );
  await assert.rejects(
    () => readSmallForm(form(`q=${"x".repeat(4095)}`)),
    responseStatus(413),
  );
  // The bound counts UTF-8 bytes rather than JavaScript string length.
  await assert.rejects(
    () => readSmallForm(form(`q=${"é".repeat(2048)}`)),
    responseStatus(413),
  );
});

test("form parser bounds unknown-length streams and cancels excessive input", async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`q=${"x".repeat(4095)}`));
    },
    cancel() {
      cancelled = true;
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    duplex: "half",
  };
  const request = new Request(`${origin}/gamer`, init);
  assert.equal(request.headers.get("Content-Length"), null);
  await assert.rejects(() => readSmallForm(request), responseStatus(413));
  assert.equal(cancelled, true);
});

test("form parser handles split UTF-8 sequences and an empty form", async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([113, 61, 195]));
      controller.enqueue(new Uint8Array([169]));
      controller.close();
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    duplex: "half",
  };
  assert.equal(
    (await readSmallForm(new Request(`${origin}/gamer`, init))).get("q"),
    "é",
  );
  assert.equal((await readSmallForm(form(""))).size, 0);
});

test("safe HTTP methods remain available for navigation and callback redirects", () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) {
    assert.doesNotThrow(() =>
      assertSameOrigin(new Request(origin, { method })),
    );
  }
});

test("mutating requests require the configured origin and reject cross-site signals", () => {
  const invalidHeaders: Record<string, string>[] = [
    {},
    { Origin: "null" },
    { Origin: "https://attacker.example" },
    { Origin: origin, "Sec-Fetch-Site": "cross-site" },
  ];
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.doesNotThrow(() =>
      assertSameOrigin(
        new Request(origin, {
          method,
          headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" },
        }),
      ),
    );
    assert.doesNotThrow(() =>
      assertSameOrigin(
        new Request(origin, { method, headers: { Origin: origin } }),
      ),
    );
    for (const headers of invalidHeaders) {
      assert.throws(
        () => assertSameOrigin(new Request(origin, { method, headers })),
        responseStatus(403),
      );
    }
  }
});

test("proxy requests use the configured public origin instead of an internal request address", () => {
  process.env.APP_URL = "https://covers.example";
  assert.doesNotThrow(() =>
    assertSameOrigin(
      new Request("http://internal:3000/gamer", {
        method: "POST",
        headers: { Origin: "https://covers.example" },
      }),
    ),
  );
  assert.throws(
    () =>
      assertSameOrigin(
        new Request("http://internal:3000/gamer", {
          method: "POST",
          headers: { Origin: "http://internal:3000" },
        }),
      ),
    responseStatus(403),
  );
  delete process.env.APP_URL;
  assert.doesNotThrow(() =>
    assertSameOrigin(
      new Request(`${origin}/gamer`, {
        method: "POST",
        headers: { Origin: origin },
      }),
    ),
  );
});

test("the game cookie is private, encrypted, and rejects tampering", async () => {
  const state = { id: "a".repeat(43), rounds: [["song-1", "song-2"]] };
  const serialized = await gameCookieHeader(state);
  assert.match(serialized, /HttpOnly/);
  assert.match(serialized, /SameSite=Lax/);
  assert.match(serialized, /Max-Age=86400/);
  const cookie = serialized.split(";", 1)[0]!;
  assert.ok(!cookie.includes("song-1"));
  assert.ok(
    !Buffer.from(decodeURIComponent(cookie.split("=")[1]!), "base64")
      .toString("utf8")
      .includes("song-1"),
    "the cookie does not reveal upcoming songs",
  );
  const request = new Request(origin, { headers: { Cookie: cookie } });
  assert.deepEqual(await readGameState(request), state);
  assert.equal(await readGameState(new Request(origin)), null);
  assert.equal(
    await readGameState(
      new Request(origin, {
        headers: { Cookie: "cover-game=not-valid-base64" },
      }),
    ),
    null,
  );
  const sealed = sealGameState(state);
  assert.notEqual(sealGameState(state), sealed, "every seal uses a fresh IV");
  const last = sealed.at(-1) === "A" ? "B" : "A";
  for (const invalid of [
    `${sealed.slice(0, -1)}${last}`,
    sealed.slice(0, 20),
    "a".repeat(2049),
    "<script>",
    42,
  ])
    assert.equal(openGameState(invalid), null);
});

test("local HTTP development can play without a secret", () => {
  const previousSecret = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    // APP_URL is read when the module loads; this process uses loopback HTTP.
    assert.equal(typeof sealGameState({}), "string");
  } finally {
    if (previousSecret !== undefined) process.env.SESSION_SECRET = previousSecret;
  }
});
