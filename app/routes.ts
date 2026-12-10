import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("browser", "routes/browser.tsx"),
  route("gamer", "routes/gamer.tsx"),
  route("about", "routes/about.tsx"),
  route("spotify/connect", "routes/spotify-connect.ts"),
  route("spotify/disconnect", "routes/spotify-disconnect.ts"),
  route("callback", "routes/spotify-callback.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
