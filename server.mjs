export * from "./build/server/index.js";

// The proxy may forward HTTPS traffic over HTTP. Keep the host allowlist at
// runtime; root middleware still checks the exact configured public origin.
export const allowedActionOrigins = [
  new URL(process.env.APP_URL || "http://127.0.0.1:3000").host,
];
