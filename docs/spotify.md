# Spotify

The app uses public Spotify embeds for listening. The optional **Connect Spotify** button shows the visitor's public profile name and a link to their Spotify profile. It does not control playback, change playlists or grant access to private account information.

## Run without a Spotify developer account

Leave `SPOTIFY_CLIENT_ID` empty. Discover, All songs and the game work without it. The app reads its catalog, relationships and text from SQLite; game state lives in an encrypted cookie. A public HTTPS deployment still needs `SESSION_SECRET` for that cookie.

Music plays from Spotify, and album artwork is loaded from the original external image URLs. SQLite does not contain audio or downloaded artwork, so those parts require an internet connection. Opening one player in a comparison unmounts the other player and stops its playback.

Spotify decides the playback experience available to the listener. Full songs are not guaranteed: embeds can provide previews or fail to play because of browser or encrypted-media support. The player retains Spotify's `encrypted-media` permission and provides a link to Spotify as a fallback. When Spotify reports that a song has no preview, Discover and All songs say so in place of the player. See [Spotify's embed troubleshooting](https://developer.spotify.com/documentation/embeds/tutorials/troubleshooting) and [embed sizing and playback guidance](https://developer.spotify.com/documentation/embeds/tutorials/creating-an-embed).

## Enable the optional profile connection

1. Create or use an application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). Configure its Web API access and any test-user access required by your Spotify app's access mode.
2. Register the exact redirect URL for this installation:
   - Local: `http://127.0.0.1:3000/callback`
   - Hosted example: `https://covers.example.com/callback`

3. Copy the project `.env.example` to `.env`, if you have not already done so, and set:

   ```dotenv
   APP_URL=http://127.0.0.1:3000
   SPOTIFY_CLIENT_ID=your-spotify-client-id
   SESSION_SECRET=replace-with-a-random-secret-of-at-least-32-characters
   ```

4. Generate a random signing secret locally and paste the result into `SESSION_SECRET`:

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

5. Restart the app. Open it using exactly the address in `APP_URL`, then select **Connect Spotify**. Accepting the request returns to Discover with your public profile name in the header. Cancelling returns to the app without interrupting public listening.

No Spotify client secret is required. This implementation uses [Authorization Code with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow), and it does not request email or private-profile scopes. Spotify's authorization documentation permits omitting scopes when requesting only public information.

## Addresses and cookies

`APP_URL` is the public origin, with no path, query or fragment. Its scheme, host and port must match the address visitors use. The callback path is always `/callback`; there is no separate callback environment variable.

HTTP is accepted only for the explicit loopback addresses `127.0.0.1` and `[::1]`. A local example using IPv6 is `http://[::1]:3000/callback`. `localhost` aliases and HTTP remote hosts are rejected. Use HTTPS for hosted deployments. These restrictions follow [Spotify's redirect URI requirements](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri).

Cookie security follows the validated `APP_URL` scheme. HTTPS uses `Secure` cookies with the `__Host-` prefix; local HTTP uses ordinary host-only cookies so a production build also works at `http://127.0.0.1:3000`. Both modes use `HttpOnly`, `SameSite=Lax` and `Path=/`. A reverse proxy must preserve the public address configuration; keep `APP_URL` set to the external HTTPS origin.

The pending authorization cookie lasts ten minutes and holds a random state value and PKCE verifier. The callback validates both the signed session and the returned state before contacting Spotify. Provider requests have ten-second timeouts and do not follow redirects.

After connection, the app stores only a public display name, a validated Spotify profile link and an optional Spotify-hosted avatar URL in a signed cookie lasting one day. Access and refresh tokens are used only for the initial server-side profile request, then discarded. No provider token goes into a browser URL, browser storage, SQLite or the profile cookie. Signed cookies are not encrypted; the persisted fields are deliberately limited to public profile information.

**Disconnect** clears this app's profile and pending cookies. It does not sign the visitor out of Spotify or revoke their Spotify account's app authorization. To revoke that authorization, use Spotify's account settings. Changing `SESSION_SECRET` invalidates existing profile and pending cookies.

## Troubleshooting and verification

If Spotify reports an invalid redirect, compare the registered callback URL with `APP_URL` plus `/callback`, including its scheme, port and path. If this app rejects the form origin, reopen the exact `APP_URL` address. After changing an origin or signing secret, start a new connection rather than reusing an old callback URL.

The automated tests cover PKCE parameters, state rejection and expiry, origin checks, profile URL validation, provider failure, token exclusion, disconnection, HTTPS cookies and a production build's local HTTP cookies. They use mocked provider responses and make no live Spotify requests:

```sh
node --experimental-strip-types --test tests/spotify.test.ts
```

A real developer client ID, registered callback and authorized account are still needed to verify the complete consent flow against Spotify. Embedded audio also needs a manual check in the browsers and accounts you intend to support. Automated local checks do not verify Spotify availability, account permissions or full-track playback.
