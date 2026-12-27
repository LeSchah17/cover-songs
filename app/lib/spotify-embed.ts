// Browser-only access to Spotify's iFrame API:
// https://developer.spotify.com/documentation/embeds/references/iframe-api

export interface SpotifyController {
  loadUri(uri: string): void;
  /** From the beginning. */
  play(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
  addListener(event: "ready", listener: () => void): void;
  addListener(
    event: "playback_update",
    listener: (event: { data: { isPaused: boolean } }) => void,
  ): void;
  addListener(
    event: "error",
    listener: (event: { data?: { message?: string } }) => void,
  ): void;
}

/** Some songs have no preview and play only for signed-in listeners. */
export function onUnplayable(controller: SpotifyController, react: () => void) {
  controller.addListener("error", ({ data }) => {
    if (data?.message?.includes("unplayable")) react();
  });
}

interface SpotifyIframeApi {
  createController(
    element: HTMLElement,
    options: { uri: string; width: string | number; height: string | number },
    callback: (controller: SpotifyController) => void,
  ): void;
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeApi) => void;
  }
}

let api: Promise<SpotifyIframeApi> | undefined;

export function loadSpotifyApi() {
  api ??= new Promise<SpotifyIframeApi>((resolve, reject) => {
    window.onSpotifyIframeApiReady = resolve;
    const script = document.createElement("script");
    script.src = "https://open.spotify.com/embed/iframe-api/v1";
    script.async = true;
    script.onerror = () => {
      script.remove();
      api = undefined;
      reject(new Error("Spotify player unavailable."));
    };
    document.head.append(script);
  });
  return api;
}
