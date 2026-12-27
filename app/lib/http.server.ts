import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createCookie } from "react-router";

const secure =
  new URL(process.env.APP_URL || "http://127.0.0.1:3000").protocol === "https:";

// The game state travels in this cookie. It is encrypted and authenticated, so
// visitors can neither read upcoming songs or answers nor change their score.
const gameCookie = createCookie("cover-game", {
  httpOnly: true,
  sameSite: "lax",
  secure,
  path: "/",
  maxAge: 60 * 60 * 24,
});
// The originals a visitor has seen, so shuffling does not repeat them.
const seenCookie = createCookie("cover-seen", {
  httpOnly: true,
  sameSite: "lax",
  secure,
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
});
// Keeps the cookie below the browsers' limit of 4 KB.
const MAX_SEEN = 450;
const CONTEXT = Buffer.from("cover-game:v1");
const MAX_SEALED_LENGTH = 2048;
let developmentKey: Buffer | undefined;

function gameKey() {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 32)
    return createHash("sha256").update(CONTEXT).update(secret).digest();
  if (secure)
    throw new Error(
      "Set SESSION_SECRET to at least 32 random characters; it encrypts the game cookie.",
    );
  // Local development without a secret: games last until the server restarts.
  developmentKey ??= randomBytes(32);
  return developmentKey;
}

export function sealGameState(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", gameKey(), iv);
  cipher.setAAD(CONTEXT);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function openGameState(sealed: unknown): unknown {
  if (
    typeof sealed !== "string" ||
    sealed.length > MAX_SEALED_LENGTH ||
    !/^[A-Za-z0-9_-]+$/.test(sealed)
  )
    return null;
  const bytes = Buffer.from(sealed, "base64url");
  if (bytes.length < 29) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      gameKey(),
      bytes.subarray(0, 12),
    );
    decipher.setAAD(CONTEXT);
    decipher.setAuthTag(bytes.subarray(12, 28));
    const text = Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export async function readGameState(request: Request): Promise<unknown> {
  return openGameState(await gameCookie.parse(request.headers.get("Cookie")));
}

export function gameCookieHeader(state: unknown) {
  return gameCookie.serialize(sealGameState(state));
}

/** Keys of the seen originals, oldest first. */
export async function readSeen(request: Request): Promise<string[]> {
  const value: unknown = await seenCookie.parse(request.headers.get("Cookie"));
  return typeof value === "string"
    ? value.split(" ").filter(Boolean).slice(-MAX_SEEN)
    : [];
}

export function seenCookieHeader(keys: string[]) {
  return seenCookie.serialize(keys.slice(-MAX_SEEN).join(" "));
}

export function assertSameOrigin(request: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const expectedOrigin = new URL(process.env.APP_URL || request.url).origin;
  if (
    request.headers.get("Origin") !== expectedOrigin ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  ) {
    throw new Response("Please submit this form from the Cover Songs app.", {
      status: 403,
    });
  }
}

export async function readSmallForm(
  request: Request,
): Promise<URLSearchParams> {
  if (
    request.headers
      .get("Content-Type")
      ?.split(";", 1)[0]
      ?.trim()
      .toLowerCase() !== "application/x-www-form-urlencoded"
  ) {
    throw new Response("This form format is not supported.", { status: 415 });
  }
  // Enforce the limit while reading, including requests without Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return new URLSearchParams();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        throw new Response("This form is too large.", { status: 413 });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new URLSearchParams(new TextDecoder().decode(body));
}
