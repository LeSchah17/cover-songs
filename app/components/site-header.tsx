import type { CSSProperties } from "react";
import { Form, Link, NavLink, useLocation, useRouteLoaderData } from "react-router";
import type { loader as homeLoader } from "../routes/home.tsx";
import type { SpotifyProfile } from "../lib/spotify.server.ts";
import { readableOn } from "../lib/color.ts";
import { GenreLogo } from "./genre-logo.tsx";

interface Half {
  background: string;
  accent: string;
}

const PAPER: Half = { background: "#f6f5ef", accent: "#4444ed" };
/** Matches the dark surface of All songs in the CSS. */
const SONGS: Half = { background: "#0d0d0d", accent: "#e4ea45" };
const GAME: [Half, Half] = [
  { background: "#4444ed", accent: "#e4ea45" },
  { background: "#3a3acb", accent: "#e4ea45" },
];

/** The navigation shares the page's two halves and takes on their colors. */
export function SiteHeader({
  spotify,
}: {
  spotify: { enabled: boolean; profile: SpotifyProfile | null };
}) {
  const { pathname } = useLocation();
  const pair = useRouteLoaderData<typeof homeLoader>("routes/home")?.pair;
  const [left, right] = pair
    ? [pair.original, pair.cover].map((song) => ({
        background: song.backgroundColor,
        accent: song.accentColor,
      }))
    : pathname === "/gamer"
      ? GAME
      : pathname === "/browser"
        ? [SONGS, SONGS]
        : [PAPER, PAPER];
  return (
    <header
      className="site-header"
      style={
        {
          "--left": left!.background,
          "--left-accent": left!.accent,
          "--left-text": readableOn(left!.background),
          "--right": right!.background,
          "--right-accent": right!.accent,
          "--right-text": readableOn(right!.background),
        } as CSSProperties
      }
    >
      <nav aria-label="Main navigation">
        <div className="header-half header-left">
          <Link to="/" className="brand">
            <span>
              COVER<span>SONGS</span>
            </span>
          </Link>
          <div className="primary-nav">
            <NavLink to="/" end>
              Discover
            </NavLink>
            <NavLink to="/browser">All songs</NavLink>
          </div>
        </div>
        <Link to="/" className="header-logo" aria-label="Cover Songs home">
          <GenreLogo side="left" />
          <GenreLogo side="right" />
        </Link>
        <div className="header-half header-right">
          <div className="primary-nav">
            <NavLink to="/gamer">The game</NavLink>
            <NavLink to="/about">About</NavLink>
          </div>
          {spotify.profile ? (
            <div className="header-extra profile">
              <a href={spotify.profile.url} target="_blank" rel="noreferrer">
                {spotify.profile.displayName} ↗
              </a>
              <Form method="post" action="/spotify/disconnect">
                <button className="text-button" type="submit">
                  Disconnect
                </button>
              </Form>
            </div>
          ) : (
            spotify.enabled && (
              <Form
                method="post"
                action="/spotify/connect"
                className="header-extra"
              >
                <button className="connect-button" type="submit">
                  Connect Spotify ↗
                </button>
              </Form>
            )
          )}
        </div>
      </nav>
    </header>
  );
}
