import {
  Form,
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
  useNavigation,
} from "react-router";
import type { Route } from "./+types/root";
import { getSpotifyProfile } from "./lib/spotify.server.ts";
import { assertSameOrigin } from "./lib/http.server.ts";
import { BrandMark } from "./components/icons.tsx";
import stylesHref from "./styles/app.css?url";

export const links: Route.LinksFunction = () => [
  { rel: "stylesheet", href: stylesHref },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
];

export const middleware: Route.MiddlewareFunction[] = [
  async ({ request }, next) => {
    assertSameOrigin(request);
    const response = await next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Content-Type-Options", "nosniff");
    if (!response.headers.has("Referrer-Policy"))
      response.headers.set(
        "Referrer-Policy",
        "strict-origin-when-cross-origin",
      );
    response.headers.set("X-Frame-Options", "DENY");
    response.headers.set(
      "Content-Security-Policy",
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    );
    return response;
  },
];

export async function loader({ request }: Route.LoaderArgs) {
  return { spotify: await getSpotifyProfile(request) };
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#4444ed" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const { spotify } = loaderData;
  const navigation = useNavigation();
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <Link to="/" className="brand" aria-label="Cover Songs home">
          <BrandMark />
          <span>
            COVER<span>SONGS</span>
          </span>
        </Link>
        <nav className="primary-nav" aria-label="Main navigation">
          <NavLink to="/" end>
            Discover
          </NavLink>
          <NavLink to="/browser">Explore</NavLink>
          <NavLink to="/gamer">The game</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="header-extra">
          {spotify.profile ? (
            <div className="profile">
              <a href={spotify.profile.url} target="_blank" rel="noreferrer">
                {spotify.profile.displayName} ↗
              </a>
              <Form method="post" action="/spotify/disconnect">
                <button className="text-button" type="submit">
                  Disconnect
                </button>
              </Form>
            </div>
          ) : spotify.enabled ? (
            <Form method="post" action="/spotify/connect">
              <button className="connect-button" type="submit">
                Connect Spotify ↗
              </button>
            </Form>
          ) : (
            <a
              className="studio-credit"
              href="https://17grad.com"
              target="_blank"
              rel="noreferrer"
            >
              A 17°STUDIO EXPERIMENT ↗
            </a>
          )}
        </div>
      </header>
      {navigation.state !== "idle" && (
        <div className="navigation-progress" role="status">
          <span className="sr-only">Loading…</span>
        </div>
      )}
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <Link to="/about">Music, reimagined.</Link>
        <span>Originals. Covers. Your call.</span>
        <a href="https://17grad.com" target="_blank" rel="noreferrer">
          Made by 17°STUDIO ↗
        </a>
      </footer>
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const forbidden = isRouteErrorResponse(error) && error.status === 403;
  return (
    <main className="error-page">
      <Link to="/" className="brand">
        <BrandMark /> Cover Songs
      </Link>
      <span className="eyebrow">
        {notFound ? "404 / Not found" : "Let’s try again"}
      </span>
      <h1>
        {notFound
          ? "A little off track."
          : forbidden
            ? "This request couldn’t be verified."
            : "Something interrupted the music."}
      </h1>
      <p>
        {notFound
          ? "That page or song is not in the collection."
          : forbidden
            ? "Open the app at its configured address and submit the form again."
            : "Please reload the page. If this continues, check the server log."}
      </p>
      <a className="button button-dark" href="/">
        Back to Discover
      </a>
    </main>
  );
}
