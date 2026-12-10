import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createCookieSessionStorage, redirect } from "react-router";

export interface SpotifyProfile {
  displayName: string;
  url: string;
  imageUrl?: string;
}

type OAuthSession = { state: string; verifier: string; expiresAt: number };
type ProfileSession = { profile: SpotifyProfile; expiresAt: number };

const OAUTH_TTL = 10 * 60;
const PROFILE_TTL = 24 * 60 * 60;
const PROFILE_HOSTS = ["open.spotify.com"];
const IMAGE_HOSTS = ["i.scdn.co", "profile-images.scdn.co"];

function appUrl() {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:3000");
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "APP_URL must be an HTTPS origin, or an HTTP loopback IP for local development.",
    );
  }
  return url;
}

function configuration() {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  if (!clientId) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "Set SESSION_SECRET to at least 32 random characters when enabling Spotify.",
    );
  }
  return { clientId, secret, redirectUri: new URL("/callback", appUrl()).href };
}

function sessions(secret: string) {
  // A built app can run on local HTTP; only the validated public origin decides transport security.
  const secure = appUrl().protocol === "https:";
  const prefix = secure ? "__Host-" : "";
  const cookie = {
    httpOnly: true,
    path: "/",
    sameSite: "lax" as const,
    secure,
    secrets: [secret],
  };
  return {
    oauth: createCookieSessionStorage<OAuthSession>({
      cookie: { ...cookie, name: `${prefix}cover-oauth`, maxAge: OAUTH_TTL },
    }),
    profile: createCookieSessionStorage<ProfileSession>({
      cookie: {
        ...cookie,
        name: `${prefix}cover-spotify`,
        maxAge: PROFILE_TTL,
      },
    }),
  };
}

function requireSameOriginPost(request: Request) {
  if (request.method !== "POST") {
    throw new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "POST" },
    });
  }
  const site = request.headers.get("Sec-Fetch-Site");
  if (
    request.headers.get("Origin") !== appUrl().origin ||
    (site !== null && site !== "same-origin")
  ) {
    throw new Response("This request must come from this application.", {
      status: 403,
    });
  }
}

function safeUrl(value: unknown, hosts: string[]) {
  if (typeof value !== "string" || value.length > 800) return undefined;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      hosts.includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port
    ) {
      return url.href;
    }
  } catch {
    /* The optional provider URL is not usable. */
  }
  return undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseProfile(value: unknown): SpotifyProfile | null {
  if (!isObject(value) || !isObject(value.external_urls)) return null;
  const url = safeUrl(value.external_urls.spotify, PROFILE_HOSTS);
  if (!url) return null;
  const firstImage = Array.isArray(value.images)
    ? value.images.find(isObject)
    : undefined;
  const imageUrl = safeUrl(firstImage?.url, IMAGE_HOSTS);
  const displayName =
    typeof value.display_name === "string" && value.display_name.trim()
      ? value.display_name.trim().slice(0, 80)
      : "Spotify listener";
  return { displayName, url, ...(imageUrl ? { imageUrl } : {}) };
}

function validState(actual: string | null, expected: unknown) {
  if (
    !actual ||
    typeof expected !== "string" ||
    !/^[\w-]{43}$/.test(actual) ||
    !/^[\w-]{43}$/.test(expected)
  )
    return false;
  return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function callbackRedirect(
  status: "connected" | "cancelled" | "failed",
  cookies: string[] = [],
) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return redirect(`/?spotify=${status}`, { status: 303, headers });
}

/** Public profile only. No provider access or refresh token is stored in a cookie. */
export async function getSpotifyProfile(
  request: Request,
): Promise<{ profile: SpotifyProfile | null; enabled: boolean }> {
  const config = configuration();
  if (!config) return { profile: null, enabled: false };
  const { profile: storage } = sessions(config.secret);
  const session = await storage.getSession(request.headers.get("Cookie"));
  const stored = session.get("profile");
  const expiresAt = session.get("expiresAt");
  if (!stored || !expiresAt || expiresAt <= Date.now())
    return { profile: null, enabled: true };
  // A signed cookie is still validated before its URLs are used in markup.
  const profile = parseProfile({
    display_name: stored.displayName,
    external_urls: { spotify: stored.url },
    images: stored.imageUrl ? [{ url: stored.imageUrl }] : [],
  });
  return { profile, enabled: true };
}

export async function beginAuth(request: Request) {
  requireSameOriginPost(request);
  const config = configuration();
  if (!config) return callbackRedirect("failed");
  const { oauth } = sessions(config.secret);
  const session = await oauth.getSession();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  session.set("state", state);
  session.set("verifier", verifier);
  session.set("expiresAt", Date.now() + OAUTH_TTL * 1000);
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return redirect(url.href, {
    status: 303,
    headers: {
      "Set-Cookie": await oauth.commitSession(session),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function completeAuth(request: Request) {
  const config = configuration();
  if (!config) return callbackRedirect("failed");
  const { oauth, profile } = sessions(config.secret);
  const session = await oauth.getSession(request.headers.get("Cookie"));
  const clearPending = await oauth.destroySession(session);
  const query = new URL(request.url).searchParams;
  const expiresAt = session.get("expiresAt");
  const verifier = session.get("verifier");
  if (
    !validState(query.get("state"), session.get("state")) ||
    typeof expiresAt !== "number" ||
    expiresAt <= Date.now() ||
    typeof verifier !== "string" ||
    !/^[\w-]{43}$/.test(verifier)
  ) {
    return callbackRedirect("failed", [clearPending]);
  }
  if (query.has("error")) {
    return callbackRedirect(
      query.get("error") === "access_denied" ? "cancelled" : "failed",
      [clearPending],
    );
  }
  const code = query.get("code");
  if (!code || code.length > 4096)
    return callbackRedirect("failed", [clearPending]);

  try {
    const tokenResponse = await fetch(
      "https://accounts.spotify.com/api/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          client_id: config.clientId,
          redirect_uri: config.redirectUri,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
        cache: "no-store",
      },
    );
    if (!tokenResponse.ok) throw new Error("Spotify authorization failed.");
    const token: unknown = await tokenResponse.json();
    if (
      !isObject(token) ||
      typeof token.access_token !== "string" ||
      !token.access_token ||
      token.access_token.length > 16_384
    ) {
      throw new Error("Spotify returned an invalid token response.");
    }
    const response = await fetch("https://api.spotify.com/v1/me", {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Spotify profile request failed.");
    const publicProfile = parseProfile(await response.json());
    if (!publicProfile) throw new Error("Spotify returned an invalid profile.");
    const connected = await profile.getSession();
    connected.set("profile", publicProfile);
    connected.set("expiresAt", Date.now() + PROFILE_TTL * 1000);
    return callbackRedirect("connected", [
      clearPending,
      await profile.commitSession(connected),
    ]);
  } catch {
    // Never include authorization codes, tokens, provider payloads or private data in errors.
    return callbackRedirect("failed", [clearPending]);
  }
}

export async function disconnectSpotify(request: Request) {
  requireSameOriginPost(request);
  const config = configuration();
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (config) {
    const { oauth, profile } = sessions(config.secret);
    headers.append(
      "Set-Cookie",
      await oauth.destroySession(await oauth.getSession()),
    );
    headers.append(
      "Set-Cookie",
      await profile.destroySession(await profile.getSession()),
    );
  }
  return redirect("/", { status: 303, headers });
}
