import { createCookie } from "react-router";

// The ID grants access only to one anonymous game. It contains no score or answer.
const gameCookie = createCookie("cover-game", {
  httpOnly: true,
  sameSite: "lax",
  secure:
    new URL(process.env.APP_URL || "http://127.0.0.1:3000").protocol ===
    "https:",
  path: "/",
  maxAge: 60 * 60 * 24,
});

export async function readGameId(request: Request): Promise<string | null> {
  const value: unknown = await gameCookie.parse(request.headers.get("Cookie"));
  return typeof value === "string" && /^[a-zA-Z0-9_-]{32,128}$/.test(value)
    ? value
    : null;
}

export function gameCookieHeader(id: string) {
  return gameCookie.serialize(id);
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
